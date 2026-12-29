/** The shareable card: up to four careers in one picture, drawn on a canvas so that it can be copied or saved. */
import { FMT_KEYS, FMT_NAMES, matchesOf, type Fmt } from '../core/data.ts';
import type { Config } from '../core/config.ts';
import { career, type Career } from '../core/career.ts';
import { enough, verdict, type Metric } from '../core/compare.ts';
import { levelYears, type Levels } from '../core/levels.ts';
import { FAB, FOURS } from '../core/fours.ts';
import { D, find, levelsFor, once, slugOf, type Kind } from './store.ts';
import { better, parOf } from './charts.tsx';
import { code, digits, int, num, stat, surname } from './words.ts';
import { artOf, creditOf } from './art.ts';

export type Show = 'bat' | 'bowl' | 'both';
/** `part` numbers a picture that is one slide of a set. */
export interface Spec { ids: number[]; fmts: Fmt[]; show: Show; cfg: Config; dark: boolean; part?: [number, number] }
export const W = 1080, H = 1350;

/** `u` is the distance from par as a share of it, up being better. */
interface Figure { m: Metric; raw: number; lev: number; u: number; par: number; lead: boolean; ok: boolean }
interface Year { y: number; u: number; thin: boolean }
interface Cell { c: Career | null; pid: number; head: string; figs: Figure[]; vol: string; volUnit: string; count: string; note: string; years: Year[]; gap: string; level: number }
interface Row { kind: Kind; fmt: Fmt; label: string; cells: Cell[]; tight: boolean }
export interface Model { rows: Row[]; levels: number[]; one: boolean; gone: string[] }

const HEAD: Record<Kind, Metric[]> = { bat: ['avg', 'sr'], bowl: ['avg', 'econ'] };
const TAG: Record<Kind, Record<Metric, string>> = { bat: { avg: 'average', sr: 'strike rate', econ: '' }, bowl: { avg: 'average', econ: 'economy', sr: 'strike rate' } };
const SHORT: Record<Metric, string> = { avg: 'avg', sr: 's/r', econ: 'econ' };
/** A bar half this far from par is half as tall at least, so that a gap of a per cent or two never looks like a landslide. */
const LEAST: Record<Metric, number> = { avg: 0.25, sr: 0.12, econ: 0.12 };

const levelsOf = (cfg: Config, fmt: Fmt): Levels => { const c = { ...cfg, fmt, sameLength: false }, ys = levelYears(levelsFor(c)); if (!ys.includes(c.level)) c.level = ys.reduce((b, y) => (Math.abs(y - c.level) < Math.abs(b - c.level) ? y : b)); return levelsFor(c); };
const range = ([a, b]: [number, number]) => (a === b ? `${a}` : `${a}–${b}`);
/** Calendar years inside a career with no match in the format, in words. */
function blank(c: Career, fmt: Fmt): string {
  const on = new Set(matchesOf(D, c.pid, fmt).map((m) => D.mYear[m])), runs: [number, number][] = [];
  for (let y = c.span[0]; y <= c.span[1]; y++) if (!on.has(y)) { const z = runs.at(-1); if (z && z[1] === y - 1) z[1] = y; else runs.push([y, y]); }
  const many = runs.reduce((t, [a, b]) => t + b - a + 1, 0);
  return !runs.length ? '' : runs.length === 1 ? `none in ${range(runs[0])}` : `${many} years without`;
}

/** Everything the card says, worked out once and shared by the picture and its text version. */
export function model({ ids, fmts, show, cfg }: Spec): Model {
  return once(`card${JSON.stringify(cfg)}${ids}|${fmts}|${show}`, () => {
    const kinds: Kind[] = show === 'both' ? ['bat', 'bowl'] : [show], one = ids.length === 1, rows: Row[] = [], levels = new Set<number>(), gone: string[] = [];
    const make = (kind: Kind, fmt: Fmt): { cells: Cell[]; tight: boolean } | null => {
      const L = levelsOf(cfg, fmt), cs = ids.map((p) => career(D, L, p, kind)), here = cs.filter((c) => c !== null);
      if (!here.length) { gone.push(`${FMT_NAMES[fmt]} ${kind === 'bat' ? 'batting' : 'bowling'}`); return null; }
      levels.add(L.cfg.level);
      const type = L.cfg.byType && kind === 'bowl' ? D.players[here[0].pid].type : 0, able = (m: Metric) => here.filter((c) => enough(c, m));
      const best = Object.fromEntries(HEAD[kind].map((m) => {
        const ok = able(m); if (ok.length < 2) return [m, -1];
        const top = ok.reduce((a, b) => ((kind === 'bat' ? stat(b, m, 'lev') > stat(a, m, 'lev') : stat(b, m, 'lev') < stat(a, m, 'lev')) ? b : a));
        return [m, ok.every((c) => { if (c === top) return true; const v = verdict(top, c, L, m); return v.ahead === 'a' && (v.call === 'lean' || v.call === 'clear'); }) ? top.pid : -1];
      }));
      const cells = cs.map((c, i): Cell => {
        const pid = ids[i], head = FMT_NAMES[fmt], level = L.cfg.level;
        if (!c) return { c, pid, head, figs: [], vol: '', volUnit: '', count: '', note: `no ${FMT_NAMES[fmt]}${kind === 'bat' ? ' batting' : ' bowling'}`, years: [], gap: '', level };
        const made = c.kind === 'bat' ? c.raw.runs : c.raw.wkts, thin = !enough(c, 'avg');
        const figs = thin ? [] : HEAD[kind].map((m): Figure => { const lev = stat(c, m, 'lev'), par = parOf(L, kind, m, level, type); return { m, raw: stat(c, m, 'raw'), lev, par, ok: enough(c, m) && Number.isFinite(lev), lead: best[m] === pid, u: better(kind, lev, par) }; });
        const parL = parOf(L, kind, 'avg', level, type);
        const years = c.kind === 'bat' ? c.years.map((y): Year => ({ y: y.year, thin: y.outs < 4, u: better(kind, y.lRuns / y.outs, parL) })) : c.years.map((y): Year => ({ y: y.year, thin: y.wkts < 5, u: better(kind, y.lRuns / y.lWkts, parL) }));
        const unit = kind === 'bat' ? 'run' : ids.length > 2 ? 'wkt' : 'wicket';
        return { c, pid, head, figs, vol: int(made), volUnit: `${unit}${made === 1 ? '' : 's'}`, count: `${int(c.raw.matches)} ${FMT_NAMES[fmt]}${c.raw.matches === 1 ? '' : 's'}`, note: thin ? 'too few for a fair average' : '', years, gap: blank(c, fmt), level };
      });
      return { cells, tight: HEAD[kind].some((m) => able(m).length > 1) && HEAD[kind].every((m) => best[m] < 0) };
    };
    if (one) for (const k of kinds) {
      const cells = fmts.flatMap((f) => make(k, f)?.cells ?? []);
      if (cells.length) rows.push({ kind: k, fmt: fmts[0], label: k === 'bat' ? 'Batting' : 'Bowling', cells, tight: false });
    } else for (const f of fmts) for (const k of kinds) { const x = make(k, f); if (x) rows.push({ kind: k, fmt: f, label: `${FMT_NAMES[f]} ${k === 'bat' ? 'batting' : 'bowling'}`, ...x }); }
    return { rows, one, gone, levels: [...levels] };
  });
}
/** The first and last year a player took the field in the formats on the card. */
const spanOf = (m: Model, pid: number): string => { const s = m.rows.flatMap((r) => r.cells).flatMap((x) => (x.pid === pid && x.c ? [x.c.span] : [])); return s.length ? range([Math.min(...s.map((x) => x[0])), Math.max(...s.map((x) => x[1]))]) : ''; };
/** One slide for each format, for those who post a set. */
export const slides = (s: Spec): Spec[] => { const f = s.fmts.filter((x) => model({ ...s, fmts: [x] }).rows.length); return f.length > 1 ? f.map((x, i) => ({ ...s, fmts: [x], part: [i + 1, f.length] })) : []; };

/** The name of a ready-made four, where the players on the card are one. */
export function presetName(ids: number[], show: Show): string {
  if (ids.length !== 4) return '';
  const is = (n: string[]) => n.every((x) => ids.includes(find(x)?.id));
  if (show !== 'bowl' && is(FAB)) return 'The Fab Four';
  const four = FOURS.find((f) => (show !== 'bowl' && is(f.bat)) || (show !== 'bat' && is(f.bowl)));
  return four ? `${is(four.bat) ? 'Batters' : 'Bowlers'} of the ${four.from}s` : '';
}
export const titleOf = (ids: number[], show: Show) => presetName(ids, show) || (ids.length === 1 ? D.players[ids[0]].name : ids.map(surname).join(' v '));
const list = (x: string[]) => (x.length < 2 ? x[0] ?? '' : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`);
export const subOf = (s: Spec, m: Model) => `${list(s.fmts.filter((f) => m.one || m.rows.some((r) => r.fmt === f)).map((f) => FMT_NAMES[f]))} ${s.show === 'both' ? 'batting and bowling' : s.show === 'bat' ? 'batting' : 'bowling'}${s.part ? `, ${s.part[0]} of ${s.part[1]}` : ''}`;
export const fileName = (s: Spec) => `level-pitch-${s.ids.map((i) => slugOf(i).replace(/-\d{4}$/, '')).join('-v-')}-${s.fmts.map((f) => FMT_KEYS[f]).join('-')}-${s.show}${s.part ? `-${s.part.join('-of-')}` : ''}.png`;

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const blend = (a: RGB, b: RGB, t: number): RGB => a.map((x, i) => Math.round(x + (b[i] - x) * t)) as RGB;
const css = (c: RGB, a = 1) => `rgba(${c.join()},${a})`;
interface Look { bg: [string, string, string]; ink: RGB; dim: RGB; panel: string; edge: string; par: string; players: RGB[]; glow: number; dark: boolean }
const NIGHT: Look = { dark: true, bg: ['#120d22', '#231a3d', '#0f0b1b'], ink: hex('#f6f2ec'), dim: hex('#bdb6cf'), panel: 'rgba(255,255,255,.045)', edge: 'rgba(255,255,255,.11)', par: 'rgba(240,233,255,.55)', players: ['#67e8f9', '#ffb26b', '#ff86bd', '#a5ec9d'].map(hex), glow: 0.34 };
const DAY: Look = { dark: false, bg: ['#fbf6ee', '#f1e9dc', '#f7f1e7'], ink: hex('#2a2335'), dim: hex('#5b5367'), panel: 'rgba(255,255,255,.72)', edge: 'rgba(42,35,53,.12)', par: 'rgba(75,63,102,.6)', players: ['#0b6b80', '#a8420c', '#a3206a', '#2c6a2b'].map(hex), glow: 0.17 };
export const lookOf = (dark: boolean) => (dark ? NIGHT : DAY);
export const playerColour = (dark: boolean, i: number) => css(lookOf(dark).players[i]);

const BIG = '"Space Grotesk"', MONO = '"IBM Plex Mono"', SERIF = 'Newsreader', SANS = '"Hanken Grotesk"';
let fonts: Promise<unknown> | null = null;
const ready = () => (fonts ??= Promise.all([`500 40px ${BIG}`, `600 40px ${BIG}`, `400 18px ${MONO}`, `italic 400 28px ${SERIF}`, `400 20px ${SANS}`, `600 20px ${SANS}`].map((f) => document.fonts.load(f))).catch(() => 0));

const picture = (src: string) => new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
/** The drawings hold five flat tones. Each is enlarged on its own, so the edges stay clean at any size, then painted in the player's colour. */
interface Bust { art: HTMLCanvasElement; top: number; foot: number; wide: number; mid: number }
async function bust(pid: number, look: Look, c: RGB, T: number): Promise<Bust | null> {
  const src = artOf(pid), img = src ? await picture(src) : null;
  if (!img) return null;
  const n = img.width, a = document.createElement('canvas'); a.width = a.height = n;
  const g = a.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, n, n).data, tone = (i: number) => (px[i * 4 + 3] < 128 ? 0 : px[i * 4] < 50 ? 1 : px[i * 4] < 140 ? 2 : px[i * 4] < 200 ? 3 : 4);
  const paint: RGB[] = look.dark ? [[0, 0, 0], hex('#150f22'), blend(c, hex('#1d1533'), 0.66), blend(c, hex('#1d1533'), 0.24), blend(c, [255, 255, 255], 0.66)] : [[0, 0, 0], hex('#2a2335'), blend(c, hex('#2a2335'), 0.12), blend(c, [255, 255, 255], 0.48), blend(c, [255, 255, 255], 0.86)];
  const mass = new Float32Array(T * T * 5), big = document.createElement('canvas'); big.width = big.height = T;
  const b = big.getContext('2d', { willReadFrequently: true })!; b.imageSmoothingEnabled = true; b.imageSmoothingQuality = 'high';
  const mask = g.createImageData(n, n);
  for (let t = 0; t < 5; t++) {
    for (let i = 0; i < n * n; i++) mask.data[i * 4 + 3] = tone(i) === t ? 255 : 0;
    g.clearRect(0, 0, n, n); g.putImageData(mask, 0, 0); b.clearRect(0, 0, T, T); b.drawImage(a, 0, 0, T, T);
    const q = b.getImageData(0, 0, T, T).data;
    for (let i = 0; i < T * T; i++) mass[i * 5 + t] = (q[i * 4 + 3] / 255) ** 4;
  }
  const out = b.createImageData(T, T);
  for (let i = 0; i < T * T; i++) {
    let s = 0, r = 0, gg = 0, bb = 0; for (let t = 0; t < 5; t++) s += mass[i * 5 + t];
    let on = 0; for (let t = 1; t < 5; t++) { const w = mass[i * 5 + t]; on += w; r += w * paint[t][0]; gg += w * paint[t][1]; bb += w * paint[t][2]; }
    if (on) { out.data[i * 4] = r / on; out.data[i * 4 + 1] = gg / on; out.data[i * 4 + 2] = bb / on; out.data[i * 4 + 3] = (255 * on) / s; }
  }
  b.putImageData(out, 0, 0);
  // where the figure sits inside its square, as shares of it, so that every head can stand on the same ground at the same size
  let y0 = n, y9 = 0, x0 = n, x9 = 0, sx = 0, sn = 0;
  for (let i = 0; i < n * n; i++) if (tone(i)) { const y = (i / n) | 0, x = i % n; if (y < y0) y0 = y; if (y > y9) y9 = y; if (x < x0) x0 = x; if (x > x9) x9 = x; }
  for (let y = y0; y < y0 + (y9 - y0) * 0.5; y++) for (let x = 0; x < n; x++) if (tone(y * n + x)) { sx += x; sn++; }
  return { art: big, top: y0 / n, foot: (y9 + 1) / n, wide: (x9 - x0 + 1) / n, mid: sn ? sx / sn / n : 0.5 };
}
const kept = new Map<string, Promise<Bust | null>>();
const bustOf = (pid: number, dark: boolean, i: number, T: number) => { const k = `${pid}|${dark}|${i}|${T}`; if (!kept.has(k)) { if (kept.size > 24) kept.delete(kept.keys().next().value!); kept.set(k, bust(pid, lookOf(dark), lookOf(dark).players[i], T)); } return kept.get(k)!; };

/** Draws the card. `scale` is 1 on screen and 2 for the saved picture. */
export async function paint(canvas: HTMLCanvasElement, spec: Spec, scale: number, stillWanted: () => boolean = () => true): Promise<boolean> {
  const look = lookOf(spec.dark), m = model(spec), N = spec.ids.length, T = 640;
  const [faces] = await Promise.all([Promise.all(spec.ids.map((p, i) => bustOf(p, spec.dark, i, T))), ready()]);
  if (!stillWanted()) return false;
  canvas.width = W * scale; canvas.height = H * scale;
  const g = canvas.getContext('2d')!; g.setTransform(scale, 0, 0, scale, 0, 0); g.textBaseline = 'alphabetic';
  const text = (s: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = 'left', max = Infinity, space = '0px') => {
    const [, w, size, f] = /^(.*?)(\d+(?:\.\d+)?)px (.*)$/.exec(font)!; let z = Number(size); g.letterSpacing = space; g.textAlign = align; g.fillStyle = fill;
    g.font = `${w}${z}px ${f}, sans-serif`; while (z > 11 && g.measureText(s).width > max) { z -= 0.5; g.font = `${w}${z}px ${f}, sans-serif`; }
    g.fillText(s, x, y); const width = g.measureText(s).width; g.letterSpacing = '0px'; return width;
  };
  const round = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const halo = (x: number, y: number, r: number, c: RGB, a: number) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, css(c, a)); q.addColorStop(1, css(c, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  const star = (x: number, y: number, r: number, fill: string) => { g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 - Math.PI / 2, q = i % 2 ? r * 0.34 : r; g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } g.closePath(); g.fillStyle = fill; g.fill(); };
  const ink = css(look.ink), dim = css(look.dim), M = 44, inner = W - 2 * M, C = (i: number) => look.players[i];
  const at4 = m.levels.join(' / '), R = m.rows.length, single = N === 1, tall = R === 1;

  // ground
  const sky = g.createLinearGradient(0, 0, W * 0.25, H); sky.addColorStop(0, look.bg[0]); sky.addColorStop(0.45, look.bg[1]); sky.addColorStop(1, look.bg[2]); g.fillStyle = sky; g.fillRect(0, 0, W, H);

  // how the height is shared out
  const portrait = single ? 380 : R <= 1 ? [0, 0, 350, 320, 268][N] : R === 2 ? [0, 0, 320, 292, 244][N] : R === 3 ? [0, 0, 268, 248, 218][N] : R === 4 ? 196 : 150;
  const top = 166, foot = 134, names = single ? 0 : R > 4 ? 80 : 92, gutter = single ? 0 : 104, col = (inner - gutter) / N, y1 = top + portrait, mid = (i: number) => (single ? M + 210 : M + gutter + col * (i + 0.5));
  for (let i = 0; i < N; i++) halo(mid(i), top + portrait * 0.52, Math.max(portrait * 1.15, col * 0.9), C(i), look.glow);

  // header
  text('LEVEL PITCH', M, 62, `500 20px ${BIG}`, ink, 'left', 400, '5px');
  { const s = `ERA-ADJUSTED TO ${at4}`; g.font = `500 17px ${MONO}`; g.letterSpacing = '1.5px'; const w = g.measureText(s).width + 34; g.letterSpacing = '0px'; round(W - M - w, 37, w, 38, 19); g.strokeStyle = look.edge; g.lineWidth = 1.5; g.fillStyle = look.panel; g.fill(); g.stroke(); text(s, W - M - w / 2 + 1, 62, `500 17px ${MONO}`, ink, 'center', 560, '1.5px'); }
  text(single ? 'One career, era by era' : titleOf(spec.ids, spec.show), M - 2, 124, `500 ${single ? 44 : 54}px ${BIG}`, ink, 'left', inner);
  text(subOf(spec, m), M, 156, `italic 400 25px ${SERIF}`, dim, 'left', inner);

  // portraits: each ray behind a head is one innings
  const lead = m.rows[0]?.cells ?? [];
  for (let i = 0; i < N; i++) {
    const c = C(i), cx = mid(i), size = Math.min(portrait, col * 1.16 + (N > 2 ? 14 : 60)), cy = y1 - size * 0.5, r0 = size * 0.34, r1 = Math.min(size * 0.54, col * 0.56);
    const src = single ? (lead.find((x) => x.c)?.c ?? null) : m.rows.map((r) => r.cells[i].c).filter((x) => x !== null).sort((a, b) => b.inns.length - a.inns.length)[0] ?? null;
    if (src) {
      const n = src.inns.length, full = src.kind === 'bat' ? (spec.fmts.includes(0) ? 200 : 130) : 7;
      g.save(); g.beginPath(); g.rect(cx - col, y1 - portrait * 1.2, col * 2, portrait * 1.2 - 2); g.clip(); g.lineCap = 'round';
      for (const lit of [false, true]) {
        g.beginPath(); g.lineWidth = Math.max(1, Math.min(3, ((2 * Math.PI * r0) / n) * 0.55)) * (lit ? 1.35 : 1); g.strokeStyle = css(c, lit ? 0.95 : 0.42);
        src.inns.forEach((z, k) => { const v = src.kind === 'bat' ? z.runs : (z as { wkts: number }).wkts, hot = src.kind === 'bat' ? v >= 100 : v >= 5; if (hot !== lit || v <= 0) return; const a = (k / n) * 2 * Math.PI - Math.PI / 2, r = r0 + (r1 - r0) * Math.min(1, 0.08 + v / full); g.moveTo(cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)); g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); });
        g.stroke();
      }
      g.restore();
    }
    // a quiet disc keeps the rays away from the face
    { const q = g.createRadialGradient(cx, cy, r0 * 0.2, cx, cy, r0); q.addColorStop(0, css(blend(hex(look.bg[1]), c, 0.3))); q.addColorStop(1, css(blend(hex(look.bg[1]), c, 0.12))); g.beginPath(); g.arc(cx, cy, r0, 0, 7); g.fillStyle = q; g.fill(); g.strokeStyle = css(c, 0.55); g.lineWidth = 1.5; g.stroke(); }
    const f = faces[i];
    if (f) {
      g.save(); if (look.dark) { g.shadowColor = css(c, 0.55); g.shadowBlur = 26 * scale; }
      const z = Math.max(0.8 * size, Math.min(1.3 * size, (size * 0.95) / (f.foot - f.top), (Math.min(col, single ? 400 : 330) * 1.04) / f.wide)), left = (cx - z * f.mid) * 0.7 + (cx - z / 2) * 0.3;
      g.beginPath(); g.rect(cx - size, cy - size, size * 2, y1 - cy + size); g.clip(); g.drawImage(f.art, left, y1 - z * f.foot + 1, z, z); g.restore();
    } else {
      const p = D.players[spec.ids[i]].name.split(' ');
      text(`${p[0][0]}${p.length > 1 ? surname(spec.ids[i]).replace(/^(de|van|von) /i, '')[0] : ''}`, cx, cy + r0 * 0.32, `600 ${Math.round(r0 * 0.92)}px ${BIG}`, css(c), 'center');
    }
    // the ground they stand on
    const q = g.createLinearGradient(cx - col * 0.5, 0, cx + col * 0.5, 0); q.addColorStop(0, css(c, 0)); q.addColorStop(0.5, css(c, 0.95)); q.addColorStop(1, css(c, 0)); g.fillStyle = q; g.fillRect(cx - Math.min(size, col) * 0.5, y1 - 1.5, Math.min(size, col), 3);
    const pl = D.players[spec.ids[i]], yrs = spanOf(m, pl.id), s = pl.name.endsWith(' Khan') ? pl.name : surname(pl.id), first = s === pl.name ? '' : pl.name.replace(s, '').trim();
    if (single) {
      const x = M + 448, w = W - M - x;
      text(first || ' ', x, top + 140, `400 34px ${SANS}`, dim, 'left', w); text(s, x - 3, top + 222, `600 88px ${BIG}`, css(c), 'left', w); text(`${D.teams[pl.team]}  ${yrs}`, x, top + 270, `400 24px ${MONO}`, ink, 'left', w);
      text('Each ray behind the head is one innings.', x, top + 312, `400 20px ${SANS}`, dim, 'left', w);
    } else {
      const k = R > 4 ? 0.88 : 1;
      text(first || ' ', cx, y1 + 26 * k, `400 ${19 * k}px ${SANS}`, dim, 'center', col - 14); text(s, cx, y1 + 59 * k, `600 ${36 * k}px ${BIG}`, css(c), 'center', col - 14); text(`${code(D.teams[pl.team])} ${yrs}`, cx, y1 + 82 * k, `400 ${17 * k}px ${MONO}`, ink, 'center', col - 14);
    }
  }

  // the key, in one line above the figures
  const some = m.rows.some((r) => r.cells.some((c) => c.figs.some((f) => f.lead))), keyY = y1 + names + (single ? 28 : 22);
  {
    const F = `400 18px ${SANS}`, B = `600 18px ${SANS}`, sep = 22, parts: [string, string][][] = [[['Large ', B], [`${at4}-adjusted`, F]], [['(Brackets) ', B], ['actual career', F]]], wide = (p: [string, string][]) => p.reduce((t, [s, f]) => { g.font = `${f}, sans-serif`; return t + g.measureText(s).width; }, 0);
    if (some) parts.push([['\u2726', F], ['ahead of the rest by more than luck', F]]);
    const ws = parts.map((p) => wide(p) + (p[0][0] === '\u2726' ? 8 : 0)); let x = W / 2 - (ws.reduce((a, b) => a + b, 0) + sep * (parts.length - 1)) / 2;
    parts.forEach((p, i) => {
      if (i) { g.beginPath(); g.arc(x - sep / 2, keyY - 6, 2, 0, 7); g.fillStyle = dim; g.fill(); }
      for (const [s, f] of p) { if (s === '\u2726') { star(x + 9, keyY - 6, 10, ink); x += 26; } else x += text(s, x, keyY, f, f === B ? ink : dim); }
      x += sep;
    });
  }

  // the figures: every panel has its own par line, with room above it and below it
  const box = keyY + 14, room = H - foot - box, gap = R > 4 ? 7 : 10, sky2 = tall ? (single ? 190 : 214) : 0, h = Math.min(single ? 430 : 480, (room - sky2 - gap * (tall ? 1 : R - 1)) / Math.max(1, R)), spare = Math.max(0, room - sky2 - h * R - gap * (tall ? 1 : R - 1));
  let y = box;
  const small = h < 150, one = h < 260, bar = small ? 15 : one ? 22 : 30;
  for (const row of m.rows) {
    round(M, y, inner, h, small ? 16 : 24); g.fillStyle = look.panel; g.fill(); g.strokeStyle = look.edge; g.lineWidth = 1; g.stroke();
    const cells = row.cells, left = single ? 0 : gutter, w = (inner - left) / cells.length, low = row.kind === 'bowl';
    // title strip
    const side = h < 200 && !single, strip = side ? 6 : small ? 22 : one ? 32 : 40, ty = y + strip - (small ? 5 : 8);
    if (side) {
      const [a, b] = row.label.toUpperCase().split(' '); text(a, M + 14, y + 20, `500 14px ${MONO}`, ink, 'left', left - 20, '1px'); text(b, M + 14, y + 36, `500 14px ${MONO}`, ink, 'left', left - 20, '1px');
      [row.tight ? 'too close to call' : '', low ? 'taller = better' : ''].filter(Boolean).forEach((t, k) => text(t, M + 14, y + h - 9 - 15 * k, `italic 400 15px ${SERIF}`, dim, 'left', left - 18));
    } else {
      const tw = text(row.label.toUpperCase(), M + 18, ty, `500 ${small ? 14 : 17}px ${MONO}`, ink, 'left', 360, '2px');
      const say = [low ? `Taller = better (further below ${at4} par)` : '', row.tight ? 'Too close to separate statistically' : ''].filter(Boolean).join('  ·  '); if (say) text(say, M + inner - 18, ty, `italic 400 ${small ? 17 : 21}px ${SERIF}`, dim, 'right', inner - tw - 70);
    }
    const heads = single ? 58 : 0, nz = small ? 27 : one ? 36 : N === 4 ? 45 : 50, under = small ? 40 : one ? 60 : 94, z0 = y + strip + heads + nz + (small ? 3 : 10), z1 = y + h - under, Z = z1 - z0;
    // each statistic has one scale across the panel; the room is split so that the deepest bar below par clears the text under it
    const reach = (k: Metric) => { const u = cells.flatMap((c) => c.figs.filter((f) => f.ok && f.m === k).map((f) => f.u)); return { up: Math.max(LEAST[k], ...u), dn: Math.max(0, ...u.map((x) => -x)) }; };
    const rs = Object.fromEntries(HEAD[row.kind].map((k) => [k, reach(k)])) as Record<Metric, { up: number; dn: number }>, share = Math.min(0.62, Math.max(0, ...Object.values(rs).map((r) => r.dn / (r.up + r.dn)))), below = share ? Math.max(share * Z, small ? 14 : 24) : small ? 2 : 6, above = Z - below, py = z0 + above;
    const px = Object.fromEntries(Object.entries(rs).map(([k, r]) => [k, Math.min(above / r.up, r.dn ? below / r.dn : Infinity)])) as Record<Metric, number>;
    const line = (a: number, b: number) => { g.setLineDash([5, 7]); g.strokeStyle = look.par; g.lineWidth = 1.6; g.beginPath(); g.moveTo(a, py); g.lineTo(b, py); g.stroke(); g.setLineDash([]); };
    const parText = (figs: Figure[]) => figs.map((f) => `${num(f.par, digits(row.kind, f.m))} ${SHORT[f.m]}`);
    if (!single) {
      cells.forEach((_, i) => { if (!i) return; g.fillStyle = look.edge; g.fillRect(M + left + w * i, y + strip + 8, 1, h - strip - 18); });
      cells.forEach((c, i) => { if (c.figs.length) line(M + left + w * i + (i ? 0 : -2), M + left + w * (i + 1) - (i === cells.length - 1 ? 14 : 0)); });
      const ps = parText(cells.find((c) => c.figs.length)?.figs ?? []), z = small ? 14 : 17, x = M + left - 8, lift = side ? Math.max(0, y + 60 - py) : 0;
      if (ps.length) { text(`${cells[0].level} par`, x, py + lift - (small ? 5 : 8), `600 ${z}px ${SANS}`, ink, 'right', left - 18); ps.forEach((p, k) => text(p, x, py + lift + z + (small ? 0 : 3) + k * (z + (small ? 1 : 4)), `400 ${z}px ${SANS}`, dim, 'right', left - 16)); }
    }
    cells.forEach((cell, i) => {
      const c = C(single ? 0 : i), cx = M + left + w * (i + 0.5), step = Math.min(w * 0.47, 176);
      if (single) {
        text(cell.head, cx, y + strip + 18, `600 24px ${BIG}`, ink, 'center');
        if (cell.figs.length) { text(`${cell.level} par: ${parText(cell.figs).join(' · ')}`, cx, y + strip + 44, `400 18px ${SANS}`, dim, 'center', w - 16); line(M + w * i + 14, M + w * (i + 1) - 14); }
        if (i) { g.fillStyle = look.edge; g.fillRect(M + w * i, y + strip + 8, 1, h - strip - 22); }
      }
      if (!cell.figs.length) text(cell.note, cx, cell.vol ? y + h * 0.52 : y + h * (small ? 0.55 : 0.58), `italic 400 ${small ? 18 : 22}px ${SERIF}`, dim, 'center', w - 20);
      cell.figs.forEach((f, j) => {
        const x = cx + (j - (cell.figs.length - 1) / 2) * step, dg = digits(row.kind, f.m), base = y + h - (small ? 25 : one ? 36 : 64);
        if (!f.ok) { text('not', x, py - 30, `italic 400 ${small ? 15 : 18}px ${SERIF}`, dim, 'center'); text('recorded', x, py - 10, `italic 400 ${small ? 15 : 18}px ${SERIF}`, dim, 'center'); return; }
        const len = Math.max(3, Math.abs(f.u) * px[f.m]), up = f.u >= 0, hi = up ? py - len : py, q = g.createLinearGradient(0, py, 0, up ? py - len : py + len); q.addColorStop(0, css(c, up ? 0.34 : 0.75)); q.addColorStop(1, css(c, up ? 0.98 : 0.3));
        g.save(); if (look.dark && up) { g.shadowColor = css(c, 0.7); g.shadowBlur = 16 * scale; } g.fillStyle = q; const r = Math.min(bar / 3, len / 2); g.beginPath(); g.roundRect(x - bar / 2, hi, bar, len, up ? [r, r, 0, 0] : [0, 0, r, r]); g.fill(); g.restore();
        const ny = hi - (small ? 6 : 10), s = num(f.lev, dg), sr = small ? 7 : one || N === 4 ? 9 : 12, width = text(s, x, ny, `600 ${nz}px ${BIG}`, css(c), 'center', step - 8);
        if (f.lead) star(x + width / 2 + sr * 0.6, ny - nz * 0.72 - sr * 0.55, sr, ink);
        if (one) { text(`${SHORT[f.m]} (${num(f.raw, dg)})`, x, base, `400 ${small ? 15 : 18}px ${SANS}`, ink, 'center', step - 4); }
        else { text(TAG[row.kind][f.m], x, base - 4, `400 19px ${SANS}`, dim, 'center', step - 6); text(`(${num(f.raw, dg)})`, x, base + 20, `400 20px ${SANS}`, ink, 'center', step - 6); }
      });
      if (cell.vol) { const z = small ? 15.5 : one ? 18 : 21, yy = y + h - (small ? 8 : 12), A = `600 ${z}px ${SANS}`, B = `400 ${z}px ${SANS}`, bits: [string, string, string][] = [[`${cell.vol} `, A, css(c)], [cell.volUnit, B, dim], ['  ·  ', B, dim], [cell.count, B, dim]]; const wd = bits.map(([s, f]) => { g.font = `${f}, sans-serif`; return g.measureText(s).width; }), all = wd.reduce((a, b) => a + b, 0), f = Math.min(1, (w - 22) / all); let x = cx - (all * f) / 2; bits.forEach(([s, ft, fill], k) => { text(s, x, yy, ft.replace(/[\d.]+px/, `${z * f}px`), fill); x += wd[k] * f; }); }
    });
    y += h + gap;
  }

  // with one row there is space for the shape of each career
  if (tall && m.rows[0]) {
    const row = m.rows[0], low = row.kind === 'bowl', h2 = sky2 + Math.min(spare, 40), left = single ? 0 : gutter, cw = (inner - left) / row.cells.length, solid = row.cells.flatMap((c) => c.years.filter((q) => !q.thin).map((q) => q.u)), hi = Math.min(2.2, Math.max(0.3, ...solid)), lo = Math.max(-0.9, Math.min(-0.15, ...solid)), t0 = y + 60, t1 = y + h2 - 36, at = (u: number) => t1 - ((Math.max(lo, Math.min(hi, u)) - lo) / (hi - lo)) * (t1 - t0), b = at(0);
    round(M, y, inner, h2, 24); g.fillStyle = look.panel; g.fill(); g.strokeStyle = look.edge; g.lineWidth = 1; g.stroke();
    const tw = text('YEAR BY YEAR', M + 18, y + 28, `500 17px ${MONO}`, ink, 'left', 300, '2px'), dots = row.cells.some((c) => c.years.some((q) => q.thin));
    text(`Yearly ${low ? 'bowling' : 'batting'} average against that era’s par, taller is better${dots ? `. Dot: too few ${low ? 'wickets' : 'dismissals'}` : ''}`, M + inner - 18, y + 28, `italic 400 20px ${SERIF}`, dim, 'right', inner - tw - 60);
    g.setLineDash([5, 7]); g.strokeStyle = look.par; g.lineWidth = 1.6; g.beginPath(); g.moveTo(M + (single ? 14 : left - 2), b); g.lineTo(M + inner - 14, b); g.stroke(); g.setLineDash([]);
    if (!single) { text('era par', M + left - 8, b - 8, `600 17px ${SANS}`, ink, 'right', left - 18); text('worse below', M + left - 8, b + 20, `400 15px ${SANS}`, dim, 'right', left - 14); }
    const longest = Math.max(...row.cells.map((c) => (c.c ? c.c.span[1] - c.c.span[0] + 1 : 1))), bw = Math.min(18, (cw - 26) / longest);
    row.cells.forEach((c, i) => {
      if (!c.c) return; const [y0, yn] = c.c.span, cx = M + left + cw * (i + 0.5), from = cx - (bw * (yn - y0 + 1)) / 2, tone = C(single ? 0 : i);
      for (const q of c.years) { const x = from + (q.y - y0) * bw + bw / 2; if (q.thin) { g.beginPath(); g.arc(x, b, Math.min(3, bw * 0.3), 0, 7); g.fillStyle = css(tone, 0.8); g.fill(); continue; } const a = at(q.u); g.fillStyle = css(tone, q.u >= 0 ? 0.92 : 0.42); g.beginPath(); g.roundRect(x - bw * 0.37, Math.min(a, b), bw * 0.74, Math.max(2, Math.abs(a - b)), 2); g.fill(); }
      const peak = c.years.filter((q) => !q.thin).reduce<Year | null>((p, q) => (!p || q.u > p.u ? q : p), null);
      if (peak) { const s = `best ${peak.y}`, F = `600 16px ${SANS}`; g.font = `${F}, sans-serif`; const half = g.measureText(s).width / 2, x = Math.max(cx - cw / 2 + half + 6, Math.min(cx + cw / 2 - half - 6, from + (peak.y - y0 + 0.5) * bw)); text(s, x, at(peak.u) - 7, F, ink, 'center'); }
      text(`${single ? `${c.head} ` : ''}${range(c.c.span)}${c.gap ? ` · ${c.gap}` : ''}`, cx, y + h2 - 12, `400 17px ${SANS}`, dim, 'center', cw - 14);
    });
  }

  // small print
  const f0 = H - foot + 34;
  text(`Bars show distance from ${at4} par. Averages and rates each have their own scale.`, M, f0, `400 20px ${SANS}`, ink, 'left', inner);
  const w1 = text('Standing among contemporaries, not who would win.', M, f0 + 28, `400 20px ${SANS}`, ink, 'left', inner);
  text('LEVEL PITCH · Full methodology via link in post', W - M, f0 + 28, `600 18px ${SANS}`, ink, 'right', inner - w1 - 24);
  const cr = spec.ids.filter((_, i) => faces[i]).map((p) => { const q = creditOf(p)!; return `${surname(p)}: ${q.by.length > 34 ? `${q.by.slice(0, 32)}…` : q.by}, ${q.lic}`; });
  const note = `Data: Cricsheet and public scorecards.${cr.length ? ` Drawn from photos on Wikimedia Commons. ${cr.join('; ')}.` : ''}`.split(' ');
  for (let px = 14; px >= 10; px -= 0.5) {
    g.font = `400 ${px}px ${SANS}`; g.letterSpacing = '0px';
    const lines = ['']; for (const w of note) { const t = lines.at(-1) ? `${lines.at(-1)} ${w}` : w; if (g.measureText(t).width <= inner) lines[lines.length - 1] = t; else lines.push(w); }
    if (lines.length > 2 && px > 10) continue;
    lines.slice(0, 2).forEach((t, k) => text(t, M, f0 + 55 + 18 * k, `400 ${px}px ${SANS}`, dim)); break;
  }
  return true;
}
