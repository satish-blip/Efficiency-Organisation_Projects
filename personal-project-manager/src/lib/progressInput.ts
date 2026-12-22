export interface ParsedProgress {
  progress: number;
  current: number | null;
  target: number | null;
}

const FRACTION_RE = /^\s*(\d+(?:\.\d+)?)\s*(?:\/|\bof\b|\bout\s+of\b)\s*(\d+(?:\.\d+)?)\s*$/i;
const PERCENT_RE = /^\s*(\d+(?:\.\d+)?)\s*%?\s*$/;

/**
 * Parse a manual progress string entered as a fraction (`20/100`, `45 / 320`, `3 of 12`)
 * or as a percentage/number (`65`, `65%`). Returns `null` when invalid or incomplete.
 */
export function parseProgressInput(raw: string): ParsedProgress | null {
  const s = raw.trim();
  if (!s) return null;

  const fm = FRACTION_RE.exec(s);
  if (fm) {
    const current = Number(fm[1]);
    const target = Number(fm[2]);
    if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0 || current < 0) {
      return null;
    }
    const progress = Math.max(0, Math.min(100, Math.round((current / target) * 100)));
    return { progress, current, target };
  }

  const pm = PERCENT_RE.exec(s);
  if (pm) {
    const num = Number(pm[1]);
    if (!Number.isFinite(num) || num < 0) return null;
    const progress = Math.max(0, Math.min(100, Math.round(num)));
    return { progress, current: null, target: null };
  }

  return null;
}

export function formatProgressFraction(current?: number | null, target?: number | null): string | null {
  if (current == null || target == null || !Number.isFinite(current) || !Number.isFinite(target) || target <= 0) {
    return null;
  }
  return `${current}/${target}`;
}

export function formatProgressInputValue(progress: number, current?: number | null, target?: number | null): string {
  const frac = formatProgressFraction(current, target);
  if (frac) return frac;
  return `${Math.max(0, Math.min(100, Math.round(progress)))}%`;
}
