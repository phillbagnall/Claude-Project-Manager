import { useCallback, useEffect, useRef, useState } from 'react';
import { DEMO_FILES, DEMO_REGISTRY } from './demo';
import type { ColorName } from './colors';
import { GitHubError, getFile, putFile } from './github';
import { cleanGroup, parseRegistry, projectPath, withEntry, withFields, type EntryPatch, type RegistryEntry } from './registry';
export { projectPath, type RegistryEntry };
import { addNote as addNoteToText, deleteNote, noteHeadLine, parseNoteHead, parseStatus, replaceNote, setName, setPhasePriority, setStep, today, type ParsedStatus, type Step } from './status';


export interface Settings {
  token: string;
  dataRepo: string;
  registryPath: string;
  demo: boolean;
}

export interface Project {
  entry: RegistryEntry;
  loading: boolean;
  raw?: string;
  sha?: string;
  status?: ParsedStatus;
  error?: string;
  /** Ticks shown locally but not yet committed: step text -> done. */
  pending?: Record<string, boolean>;
  /** Most recent write-back error, shown until the next successful write. */
  saveError?: string;
  saving?: boolean;
}

const SETTINGS_KEY = 'cpm.settings.v1';
const DEFAULT_SETTINGS: Settings = { token: '', dataRepo: '', registryPath: 'projects.json', demo: false };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

/** Parse server text with any pending (uncommitted) ticks applied on top. */
function derive(raw: string, pending: Record<string, boolean> | undefined): ParsedStatus {
  let text = raw;
  for (const [t, d] of Object.entries(pending ?? {})) text = setStep(text, t, d) ?? text;
  return parseStatus(text);
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useProjects(settings: Settings) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [registryError, setRegistryError] = useState<string>();
  const [authError, setAuthError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const queues = useRef(new Map<string, Promise<unknown>>());
  const latest = useRef<Project[]>([]);
  latest.current = projects;

  const patch = useCallback((id: string, p: Partial<Project>) => {
    setProjects((ps) => ps.map((x) => (x.entry.id === id ? { ...x, ...p } : x)));
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setRegistryError(undefined);
    setAuthError(false);
    try {
      if (settings.demo) {
        setProjects(
          DEMO_REGISTRY.map((entry) => {
            const raw = DEMO_FILES[entry.id];
            return { entry, loading: false, raw, sha: 'demo', status: parseStatus(raw) };
          }),
        );
        return;
      }
      if (!settings.token || !settings.dataRepo) return;
      let registry: RegistryEntry[];
      try {
        const reg = await getFile(settings.token, settings.dataRepo, settings.registryPath);
        registry = parseRegistry(reg.text);
      } catch (e) {
        if (e instanceof GitHubError && e.isAuth) setAuthError(true);
        setRegistryError(`Couldn't load ${settings.dataRepo}/${settings.registryPath}: ${errMsg(e)}`);
        setProjects([]);
        return;
      }
      setProjects((prev) =>
        registry.map((entry) => {
          const old = prev.find((p) => p.entry.id === entry.id);
          return { ...(old ?? {}), entry, loading: true };
        }),
      );
      await Promise.all(
        registry.map(async (entry) => {
          try {
            const f = await getFile(settings.token, entry.repo, projectPath(entry), entry.branch);
            patch(entry.id, { loading: false, raw: f.text, sha: f.sha, pending: {}, status: parseStatus(f.text), error: undefined });
          } catch (e) {
            if (e instanceof GitHubError && e.isAuth) setAuthError(true);
            patch(entry.id, { loading: false, error: errMsg(e) });
          }
        }),
      );
    } finally {
      setRefreshing(false);
    }
  }, [settings, patch]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /**
   * Tick/untick a step. The tick shows immediately (as a pending override on top of
   * the last-known server text), then is committed. Writes are serialised per file;
   * on a sha conflict the file is re-fetched and the tick re-applied once.
   */
  const toggleStep = useCallback(
    (id: string, step: Step, done: boolean) => {
      const cur = latest.current.find((p) => p.entry.id === id);
      if (!cur?.raw) return;
      if (settings.demo) {
        const next = setStep(cur.raw, step.text, done, step.line);
        if (next !== null) patch(id, { raw: next, status: parseStatus(next) });
        return;
      }
      const pending = { ...(cur.pending ?? {}), [step.text]: done };
      patch(id, { pending, status: derive(cur.raw, pending), saveError: undefined });

      const settle = (text: string, value: boolean, p: Partial<Project>) => {
        setProjects((ps) =>
          ps.map((x) => {
            if (x.entry.id !== id) return x;
            const merged = { ...x, ...p };
            const pend = { ...(merged.pending ?? {}) };
            if (pend[text] === value) delete pend[text];
            return { ...merged, pending: pend, saving: false, status: derive(merged.raw!, pend) };
          }),
        );
      };

      const run = async () => {
        const p = latest.current.find((x) => x.entry.id === id);
        if (!p?.raw || !p.sha) return;
        const { entry } = p;
        const file = projectPath(entry);
        const message = `dashboard: ${done ? 'complete' : 'reopen'} "${step.text.slice(0, 60)}"`;
        patch(id, { saving: true });
        try {
          let next = setStep(p.raw, step.text, done);
          let sha: string;
          if (next === p.raw) return settle(step.text, done, {});
          if (next === null) throw new Error(`"${step.text}" is no longer in the file.`);
          try {
            sha = await putFile(settings.token, entry.repo, file, next, p.sha, message, entry.branch);
          } catch (e) {
            if (!(e instanceof GitHubError && e.isConflict)) throw e;
            const fresh = await getFile(settings.token, entry.repo, file, entry.branch);
            next = setStep(fresh.text, step.text, done);
            if (next === null) {
              settle(step.text, done, { raw: fresh.text, sha: fresh.sha, saveError: `"${step.text}" was changed or removed elsewhere — reloaded latest.` });
              return;
            }
            sha = next === fresh.text ? fresh.sha : await putFile(settings.token, entry.repo, file, next, fresh.sha, message, entry.branch);
          }
          settle(step.text, done, { raw: next, sha });
        } catch (e) {
          if (e instanceof GitHubError && e.isAuth) setAuthError(true);
          settle(step.text, done, { saveError: `Couldn't save: ${errMsg(e)}` });
        }
      };
      const prev = queues.current.get(id) ?? Promise.resolve();
      queues.current.set(id, prev.then(run, run));
    },
    [settings, patch],
  );

  /**
   * Apply a text transform to a project's file and commit it, queued behind other
   * writes to the same file; on a sha conflict, re-fetch and re-apply once.
   * Resolves when saved; rejects with a readable error.
   */
  const editFile = useCallback(
    (id: string, transform: (text: string) => string, message: string): Promise<void> => {
      if (settings.demo) {
        const cur = latest.current.find((p) => p.entry.id === id);
        if (cur?.raw) {
          const next = transform(cur.raw);
          patch(id, { raw: next, status: derive(next, cur.pending) });
        }
        return Promise.resolve();
      }
      const run = async () => {
        const p = latest.current.find((x) => x.entry.id === id);
        if (!p?.raw || !p.sha) throw new Error('Project not loaded yet.');
        const { entry } = p;
        const file = projectPath(entry);
        patch(id, { saving: true });
        try {
          let next = transform(p.raw);
          let sha: string;
          try {
            sha = await putFile(settings.token, entry.repo, file, next, p.sha, message, entry.branch);
          } catch (e) {
            if (!(e instanceof GitHubError && e.isConflict)) throw e;
            const fresh = await getFile(settings.token, entry.repo, file, entry.branch);
            next = transform(fresh.text);
            sha = await putFile(settings.token, entry.repo, file, next, fresh.sha, message, entry.branch);
          }
          setProjects((ps) =>
            ps.map((x) =>
              x.entry.id === id ? { ...x, raw: next, sha, saving: false, saveError: undefined, status: derive(next, x.pending) } : x,
            ),
          );
        } catch (e) {
          if (e instanceof GitHubError && e.isAuth) setAuthError(true);
          patch(id, { saving: false });
          throw new Error(`Couldn't save: ${errMsg(e)}`);
        }
      };
      const prev = queues.current.get(id) ?? Promise.resolve();
      const job = prev.then(run, run);
      queues.current.set(id, job.catch(() => undefined));
      return job;
    },
    [settings, patch],
  );

  const addNote = useCallback(
    (id: string, note: string) =>
      editFile(id, (text) => addNoteToText(text, note, today()), `dashboard: note "${note.split('\n')[0].trim().slice(0, 50)}"`),
    [editFile],
  );

  /** Change a project's dashboard settings in projects.json (shown at once, undone on failure; retried once on a conflict). */
  const setEntry = useCallback(
    async (id: string, patch: EntryPatch, message: string, what: string): Promise<void> => {
      const before = latest.current.find((p) => p.entry.id === id)?.entry;
      if (!before) return;
      const local: Partial<RegistryEntry> = {};
      if (patch.color !== undefined) local.color = patch.color ?? undefined;
      if (patch.pinned !== undefined) local.pinned = patch.pinned || undefined;
      if (patch.group !== undefined) local.group = patch.group || undefined;
      const apply = (e: Partial<RegistryEntry>) =>
        setProjects((ps) => ps.map((x) => (x.entry.id === id ? { ...x, entry: { ...x.entry, ...e } } : x)));
      apply(local);
      if (settings.demo) return;
      try {
        const write = async () => {
          const reg = await getFile(settings.token, settings.dataRepo, settings.registryPath);
          const next = withFields(reg.text, id, patch);
          if (next !== reg.text) await putFile(settings.token, settings.dataRepo, settings.registryPath, next, reg.sha, message);
        };
        try {
          await write();
        } catch (e) {
          if (!(e instanceof GitHubError && e.isConflict)) throw e;
          await write();
        }
      } catch (e) {
        if (e instanceof GitHubError && e.isAuth) setAuthError(true);
        apply({ color: before.color, pinned: before.pinned, group: before.group });
        throw new Error(`Couldn't save the ${what}: ${errMsg(e)}`);
      }
    },
    [settings],
  );

  const setColor = useCallback(
    (id: string, color: ColorName | null) =>
      setEntry(id, { color }, `dashboard: ${color ? `colour ${color}` : 'clear colour'} for ${id}`, 'colour'),
    [setEntry],
  );

  const setPinned = useCallback(
    (id: string, pinned: boolean) => setEntry(id, { pinned }, `dashboard: ${pinned ? 'pin' : 'unpin'} ${id}`, 'pin'),
    [setEntry],
  );

  const setGroup = useCallback(
    (id: string, group: string | null) => {
      const g = cleanGroup(group) || null;
      return setEntry(id, { group: g }, g ? `dashboard: add ${id} to group "${g}"` : `dashboard: remove ${id} from its group`, 'group');
    },
    [setEntry],
  );

  const setPhaseOrPriority = useCallback(
    (id: string, change: { phase?: string; priority?: string }) =>
      editFile(
        id,
        (t) => setPhasePriority(t, change, today()),
        `dashboard: ${[change.phase && `phase ${change.phase}`, change.priority && `priority ${change.priority}`].filter(Boolean).join(', ')}`,
      ),
    [editFile],
  );

  const rename = useCallback(
    (id: string, name: string) => editFile(id, (text) => setName(text, name), `dashboard: rename to "${name.trim().slice(0, 60)}"`),
    [editFile],
  );

  const editNote = useCallback(
    (id: string, index: number, text: string) =>
      editFile(
        id,
        (t) => {
          const next = replaceNote(t, index, text);
          if (next === null) throw new Error("That note has changed or isn't yours to edit. Refresh and try again.");
          return next;
        },
        `dashboard: edit note "${text.split('\n')[0].trim().slice(0, 50)}"`,
      ),
    [editFile],
  );

  const removeNote = useCallback(
    (id: string, index: number) => {
      const raw = latest.current.find((p) => p.entry.id === id)?.raw;
      const head = raw ? noteHeadLine(raw, index) ?? undefined : undefined;
      const title = head ? parseNoteHead(head.replace(/^[-*+]\s+/, '')).title : 'note';
      return editFile(
        id,
        (t) => {
          const next = deleteNote(t, index, head);
          if (next === null) throw new Error("That note has changed or isn't yours to delete. Refresh and try again.");
          return next;
        },
        `dashboard: delete note "${title.slice(0, 50)}"`,
      );
    },
    [editFile],
  );

  /**
   * Create a project whose status file lives in the data repo (projects/<id>.md) and
   * register it in projects.json. Picks a free id from `baseId`. Resolves to the id.
   */
  const createProject = useCallback(
    async (baseId: string, make: (id: string, path: string) => string): Promise<string> => {
      const taken = new Set(latest.current.map((p) => p.entry.id));
      const add = (entry: RegistryEntry, raw: string, sha: string) =>
        setProjects((ps) => [...ps, { entry, loading: false, raw, sha, pending: {}, status: parseStatus(raw) }]);
      let n = 1;
      const nextId = () => (n === 1 ? baseId : `${baseId}-${n}`);
      if (settings.demo) {
        while (taken.has(nextId())) n++;
        const id = nextId();
        const path = `projects/${id}.md`;
        add({ id, repo: 'demo/project-tracker-data', path }, make(id, path), 'demo');
        return id;
      }
      try {
        // Find an id that's free in the registry and as a file name.
        let id: string, path: string;
        for (;;) {
          id = nextId();
          path = `projects/${id}.md`;
          n++;
          if (taken.has(id)) continue;
          try {
            await getFile(settings.token, settings.dataRepo, path);
          } catch (e) {
            if (e instanceof GitHubError && e.status === 404) break;
            throw e;
          }
        }
        const text = make(id, path);
        const sha = await putFile(settings.token, settings.dataRepo, path, text, undefined, `dashboard: new project ${id} (from an idea)`);
        const entry: RegistryEntry = { id, repo: settings.dataRepo, path };
        const register = async () => {
          const reg = await getFile(settings.token, settings.dataRepo, settings.registryPath);
          await putFile(settings.token, settings.dataRepo, settings.registryPath, withEntry(reg.text, entry), reg.sha, `dashboard: add ${id} to projects.json`);
        };
        try {
          await register();
        } catch (e) {
          if (!(e instanceof GitHubError && e.isConflict)) throw e;
          await register();
        }
        add(entry, text, sha);
        return id;
      } catch (e) {
        if (e instanceof GitHubError && e.isAuth) setAuthError(true);
        throw new Error(`Couldn't create the project: ${errMsg(e)}`);
      }
    },
    [settings],
  );

  return { projects, registryError, authError, refreshing, refresh, toggleStep, addNote, setColor, rename, editNote, deleteNote: removeNote, createProject, setPinned, setPhaseOrPriority, setGroup };
}
