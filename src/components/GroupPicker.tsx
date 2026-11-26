import { useState } from 'react';

/**
 * "Add to group" on a project page: pick an existing group or type a new one.
 * Shows the current group with Change / Remove once it's in one.
 */
export function GroupPicker({ group, groups, onChange }: { group?: string; groups: string[]; onChange: (g: string | null) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();

  const save = async (g: string | null) => {
    setBusy(true);
    setMsg(undefined);
    try {
      await onChange(g);
      setOpen(false);
      setName('');
      setMsg({ ok: true, text: 'Saved ✓' });
      setTimeout(() => setMsg(undefined), 2000);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const others = groups.filter((g) => g !== group);
  return (
    <div className="group-picker">
      {!open ? (
        <div className="row group-row">
          <span className="muted small">Group</span>
          {group ? (
            <>
              <span className="group-tag">{group}</span>
              <button type="button" className="link small" onClick={() => setOpen(true)}>Change</button>
              <button type="button" className="link small danger" disabled={busy} onClick={() => save(null)}>Remove</button>
            </>
          ) : (
            <button type="button" className="chip" onClick={() => setOpen(true)}>+ Add to group</button>
          )}
          {msg && <span className={`small ${msg.ok ? 'muted' : 'error'}`}>{msg.text}</span>}
        </div>
      ) : (
        <form
          className="group-edit"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) save(name);
          }}
        >
          {others.length > 0 && (
            <div className="row" role="group" aria-label="Existing groups">
              {others.map((g) => (
                <button key={g} type="button" className="chip" disabled={busy} onClick={() => save(g)}>{g}</button>
              ))}
            </div>
          )}
          <div className="row">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={others.length ? 'or a new group…' : 'New group name'} aria-label="New group name" maxLength={40} autoFocus />
            <button type="submit" className="primary" disabled={!name.trim() || busy}>{busy ? 'Saving…' : 'Add'}</button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
          </div>
          {msg && !msg.ok && <p className="error small">{msg.text}</p>}
        </form>
      )}
    </div>
  );
}
