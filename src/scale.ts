/** Display size for the whole dashboard, remembered per device. */
export const SCALES = [0.5, 0.6, 0.75, 0.85, 1, 1.1, 1.25] as const;
/** Used on any device that hasn't picked a size. */
export const DEFAULT_SCALE = 0.75;
// v2: the default changed from 100% to 75%, so start everyone fresh at the new default.
const KEY = 'cpm.scale.v2';

export function loadScale(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return (SCALES as readonly number[]).includes(v) ? v : DEFAULT_SCALE;
  } catch {
    return DEFAULT_SCALE;
  }
}

/** Zoom the page like the browser's own zoom (layout reflows, text stays sharp). */
export function applyScale(scale: number) {
  document.documentElement.style.setProperty('zoom', scale === 1 ? '' : String(scale));
}

export function saveScale(scale: number) {
  applyScale(scale);
  try {
    if (scale === DEFAULT_SCALE) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(scale));
  } catch {
    /* storage unavailable: still applies for this visit */
  }
}
