import { isColor, type ColorName } from './colors';

export interface RegistryEntry {
  /** Unique slug. */
  id: string;
  /** owner/name */
  repo: string;
  /** Path to the status file inside the repo. Default PROJECT_STATUS.md */
  path?: string;
  /** Branch to read/write. Default: the repo's default branch. */
  branch?: string;
  /** Optional display name (overridden by the file's frontmatter name). */
  name?: string;
  /** Tile colour, set from the project page. */
  color?: ColorName;
  /** Pinned to the top of the dashboard. */
  pinned?: boolean;
  /** Group name, for the dashboard's grouped view. */
  group?: string;
}

/** Dashboard-only settings kept on a projects.json entry (null removes one). */
export interface EntryPatch {
  color?: ColorName | null;
  pinned?: boolean | null;
  group?: string | null;
}

/** Tidy a group name: one line, trimmed, at most 40 characters. */
export const cleanGroup = (g: unknown) => (typeof g === 'string' ? g.replace(/\s+/g, ' ').trim().slice(0, 40) : '');

export const projectPath = (e: { path?: string }) => e.path ?? 'PROJECT_STATUS.md';

function rawList(text: string): { json: unknown; list: unknown[] } {
  const json = JSON.parse(text);
  const list: unknown = Array.isArray(json) ? json : (json as { projects?: unknown })?.projects;
  if (!Array.isArray(list)) throw new Error('projects.json must be an array or { "projects": [...] }');
  return { json, list };
}

/** Ids for each raw entry (null for invalid ones), assigned the same way everywhere. */
function idsFor(list: unknown[]): (string | null)[] {
  const seen = new Set<string>();
  return list.map((e) => {
    const r = e as Partial<RegistryEntry> | null;
    if (!r || typeof r.repo !== 'string') return null;
    let id = r.id || `${r.repo}/${projectPath(r)}`;
    while (seen.has(id)) id += '_';
    seen.add(id);
    return id;
  });
}

export function parseRegistry(text: string): RegistryEntry[] {
  const { list } = rawList(text);
  const ids = idsFor(list);
  const out: RegistryEntry[] = [];
  list.forEach((e, i) => {
    const id = ids[i];
    if (!id) return;
    const r = e as RegistryEntry;
    out.push({ ...r, id, color: isColor(r.color) ? r.color : undefined, pinned: r.pinned === true || undefined, group: cleanGroup(r.group) || undefined });
  });
  return out;
}

/** Return projects.json text with a new entry appended. Throws if its id is already used. */
export function withEntry(text: string, entry: Omit<RegistryEntry, 'color'>): string {
  const { json, list } = rawList(text);
  if (idsFor(list).includes(entry.id)) throw new Error(`"${entry.id}" is already in projects.json.`);
  const newList = [...list, entry];
  const out = Array.isArray(json) ? newList : { ...(json as object), projects: newList };
  return JSON.stringify(out, null, 2) + '\n';
}

/**
 * Return projects.json text with one entry's colour set (or removed when null),
 * keeping every other entry and the file's shape. Throws if the entry is missing.
 */
export function withColor(text: string, id: string, color: ColorName | null): string {
  return withFields(text, id, { color });
}

/**
 * Return projects.json text with one entry's dashboard settings changed (colour,
 * pinned), keeping every other entry and the file's shape. Falsy/null values remove
 * the field. Throws if the entry is missing.
 */
export function withFields(text: string, id: string, patch: EntryPatch): string {
  const { json, list } = rawList(text);
  const idx = idsFor(list).indexOf(id);
  if (idx === -1) throw new Error(`"${id}" isn't in projects.json any more.`);
  const entry = { ...(list[idx] as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v) entry[k] = v;
    else delete entry[k];
  }
  const newList = list.map((e, i) => (i === idx ? entry : e));
  const out = Array.isArray(json) ? newList : { ...(json as object), projects: newList };
  return JSON.stringify(out, null, 2) + '\n';
}
