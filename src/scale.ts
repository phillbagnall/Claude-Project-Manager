/** Display size for the whole dashboard, remembered per device (e.g. 75% on a desktop, 100% on a phone). */
export const SCALES = [0.75, 0.85, 1, 1.1, 1.25] as const;
const KEY = 'cpm.scale.v1';

export function loadScale(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return (SCALES as readonly number[]).includes(v) ? v : 1;
  } catch {
    return 1;
  }
}

/** Zoom the page like the browser's own zoom (layout reflows, text stays sharp). */
export function applyScale(scale: number) {
  document.documentElement.style.setProperty('zoom', scale === 1 ? '' : String(scale));
}

export function saveScale(scale: number) {
  applyScale(scale);
  try {
    if (scale === 1) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(scale));
  } catch {
    /* storage unavailable: still applies for this visit */
  }
}
