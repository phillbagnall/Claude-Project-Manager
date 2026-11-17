import { useState } from 'react';
import { PHASES, PRIORITIES } from '../status';

type Change = { phase?: string; priority?: string };

/** Phase and priority shown as badges you can tap to change (native dropdowns, good on phones). */
export function MetaPickers({ phase, priority, onChange }: { phase?: string; priority?: string; onChange: (c: Change) => Promise<void> }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const save = async (c: Change) => {
    setBusy(true);
    setMsg(undefined);
    try {
      await onChange(c);
      setMsg({ ok: true, text: 'Saved ✓' });
      setTimeout(() => setMsg(undefined), 2000);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const phaseKnown = PHASES.some((p) => p.toLowerCase() === phase?.toLowerCase());
  const prio = priority?.toLowerCase();
  const prioKnown = PRIORITIES.some((p) => p === prio);
  return (
    <>
      <label className={`badge phase picker phase-${(phase ?? 'none').toLowerCase()}`} title="Change phase">
        <select
          value={phaseKnown ? PHASES.find((p) => p.toLowerCase() === phase!.toLowerCase()) : ''}
          disabled={busy}
          aria-label="Phase"
          onChange={(e) => save({ phase: e.target.value })}
        >
          {!phaseKnown && <option value="" disabled>{phase || 'Set phase'}</option>}
          {PHASES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <Caret />
      </label>
      <label className={`prio picker prio-${prio ?? 'none'}`} title="Change priority">
        <select value={prioKnown ? prio : ''} disabled={busy} aria-label="Priority" onChange={(e) => save({ priority: e.target.value })}>
          {!prioKnown && <option value="" disabled>{priority || 'Set priority'}</option>}
          {PRIORITIES.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
        </select>
        <Caret />
      </label>
      {msg && <span className={`small ${msg.ok ? 'muted' : 'error'}`}>{msg.text}</span>}
    </>
  );
}

function Caret() {
  return <svg className="caret" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" /></svg>;
}

/** Pin toggle: outline when not pinned, filled when pinned. */
export function PinButton({ pinned, onToggle, label }: { pinned: boolean; onToggle: () => Promise<void> | void; label: string }) {
  const [error, setError] = useState<string>();
  return (
    <>
      <button
        type="button"
        className={`icon pin-btn${pinned ? ' pinned' : ''}`}
        aria-pressed={pinned}
        aria-label={pinned ? `Unpin ${label}` : `Pin ${label} to the top`}
        title={error ?? (pinned ? 'Unpin' : 'Pin to the top')}
        onClick={async () => {
          setError(undefined);
          try {
            await onToggle();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6zM12 15v6" /></svg>
      </button>
      {error && <span className="error small">{error}</span>}
    </>
  );
}
