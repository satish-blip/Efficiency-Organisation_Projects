/** Fits text into boxes. SVG has no wrapping, and measuring here keeps the screen and the exports alike. */
let ctx: CanvasRenderingContext2D | null | undefined;
let family = 'system-ui, sans-serif';
let mono = 'Menlo, Consolas, monospace';
let generation = 0;
const widths = new Map<string, number>();

/** Which fonts to measure with. Returns true when that changed, so what was measured before is stale. */
export function setMeasureFonts(sans: string, monospace: string): boolean {
  if (sans === family && monospace === mono) return false;
  family = sans;
  mono = monospace;
  generation++;
  widths.clear();
  return true;
}
export const measureFonts = () => ({ family, mono });
export const fontGeneration = () => generation;

export interface Font {
  size: number;
  weight?: number;
  mono?: boolean;
}

export function textWidth(text: string, f: Font): number {
  if (!text) return 0;
  const key = `${f.size}|${f.weight ?? 400}|${f.mono ? 1 : 0}|${text}`;
  const hit = widths.get(key);
  if (hit !== undefined) return hit;
  if (ctx === undefined) ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  let w: number;
  if (ctx) {
    ctx.font = `${f.weight ?? 400} ${f.size}px ${f.mono ? mono : family}`;
    w = ctx.measureText(text).width;
  } else w = text.length * f.size * (f.mono ? 0.6 : 0.54);
  if (widths.size > 20_000) widths.clear();
  widths.set(key, w);
  return w;
}

export function clip(text: string, max: number, f: Font): string {
  if (textWidth(text, f) <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(`${text.slice(0, mid)}…`, f) <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

export function wrap(text: string, max: number, f: Font, maxLines: number): string[] {
  const out: string[] = [];
  const paragraphs = text.trim().split(/\n+/);
  for (const [pi, para] of paragraphs.entries()) {
    let line = '';
    const words = para.split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      let word = words[i];
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, f) <= max) {
        line = next;
        continue;
      }
      if (line) {
        out.push(line);
        line = '';
        if (out.length === maxLines) return end(out, max, f);
      }
      // One word wider than the box: break it.
      while (textWidth(word, f) > max && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && textWidth(word.slice(0, cut), f) > max) cut--;
        out.push(word.slice(0, cut));
        word = word.slice(cut);
        if (out.length === maxLines) return end(out, max, f);
      }
      line = word;
    }
    if (line) out.push(line);
    if (out.length >= maxLines) return out.length > maxLines || pi < paragraphs.length - 1 ? end(out.slice(0, maxLines), max, f) : out;
  }
  return out;
}

function end(lines: string[], max: number, f: Font): string[] {
  const last = lines[lines.length - 1];
  lines[lines.length - 1] = textWidth(`${last}…`, f) <= max ? `${last}…` : clip(`${last}…`, max, f);
  return lines;
}
