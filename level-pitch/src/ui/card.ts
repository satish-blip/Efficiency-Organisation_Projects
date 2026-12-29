/** The shareable card: up to four careers in one picture, drawn on a canvas so that it can be copied or saved. */
import { FMT_KEYS, FMT_NAMES, type Fmt } from '../core/data.ts';
import type { Config } from '../core/config.ts';
import { career, type Career } from '../core/career.ts';
import { enough, verdict, type Metric } from '../core/compare.ts';
import { levelYears, type Levels } from '../core/levels.ts';
import { FAB, FOURS } from '../core/fours.ts';
import { D, find, levelsFor, once, refOf, slugOf, type Kind } from './store.ts';
import { better, parOf } from './charts.tsx';
import { MADE, code, digits, int, num, stat, surname } from './words.ts';
import { artOf, creditOf } from './art.ts';

export type Show = 'bat' | 'bowl' | 'both';
export interface Spec { ids: number[]; fmts: Fmt[]; show: Show; cfg: Config; dark: boolean }
export const W = 1080, H = 1350;

interface Figure { m: Metric; raw: number; lev: number; u0: number; u1: number; lead: boolean; ok: boolean }
interface Cell { c: Career | null; pid: number; head: string; figs: Figure[]; vol: string; volUnit: string; note: string; skyline: { y: number; u: number }[] }
interface Row { kind: Kind; fmt: Fmt; label: string; cells: Cell[] }
export interface Model { rows: Row[]; lo: number; hi: number; levels: number[]; one: boolean; gone: string[] }

const HEAD: Record<Kind, Metric[]> = { bat: ['avg', 'sr'], bowl: ['avg', 'econ'] };
const TAG: Record<Kind, Record<Metric, string>> = { bat: { avg: 'average', sr: 'strike rate', econ: '' }, bowl: { avg: 'average', econ: 'economy', sr: 'strike rate' } };
const SHORT: Record<Metric, string> = { avg: 'avg', sr: 's/r', econ: 'econ' };

const levelsOf = (cfg: Config, fmt: Fmt): Levels => { const c = { ...cfg, fmt, sameLength: false }, ys = levelYears(levelsFor(c)); if (!ys.includes(c.level)) c.level = ys.reduce((b, y) => (Math.abs(y - c.level) < Math.abs(b - c.level) ? y : b)); return levelsFor(c); };

/** Everything the card says, worked out once and shared by the picture and its text version. */
export function model({ ids, fmts, show, cfg }: Spec): Model {
  return once(`card${JSON.stringify(cfg)}${ids}|${fmts}|${show}`, () => {
    const kinds: Kind[] = show === 'both' ? ['bat', 'bowl'] : [show], one = ids.length === 1, rows: Row[] = [], levels = new Set<number>(), gone: string[] = [];
    const make = (kind: Kind, fmt: Fmt): Cell[] | null => {
      const L = levelsOf(cfg, fmt), cs = ids.map((p) => career(D, L, p, kind, { out: ids })), here = cs.filter((c) => c !== null);
      if (!here.length) { gone.push(`${FMT_NAMES[fmt]} ${kind === 'bat' ? 'batting' : 'bowling'}`); return null; }
      levels.add(L.cfg.level);
      const ref = refOf(L, here, ids), type = L.cfg.byType && kind === 'bowl' ? D.players[here[0].pid].type : 0;
      const best = Object.fromEntries(HEAD[kind].map((m) => {
        const ok = here.filter((c) => enough(c, m)); if (ok.length < 2) return [m, -1];
        const top = ok.reduce((a, b) => ((kind === 'bat' ? stat(b, m, 'lev') > stat(a, m, 'lev') : stat(b, m, 'lev') < stat(a, m, 'lev')) ? b : a));
        return [m, ok.every((c) => { if (c === top) return true; const v = verdict(top, c, L, m); return v.ahead === 'a' && (v.call === 'lean' || v.call === 'clear'); }) ? top.pid : -1];
      }));
      return cs.map((c, i) => {
        const pid = ids[i], head = FMT_NAMES[fmt];
        if (!c) return { c, pid, head, figs: [], vol: '', volUnit: '', note: fmt === 2 && D.players[pid] ? `no ${FMT_NAMES[fmt]}s` : `no ${FMT_NAMES[fmt]} ${kind === 'bat' ? 'batting' : 'bowling'}`, skyline: [] };
        const made = c.kind === 'bat' ? c.raw.runs : c.raw.wkts, thin = !enough(c, 'avg');
        const figs = thin ? [] : HEAD[kind].map((m): Figure => { const raw = stat(c, m, 'raw'), lev = stat(c, m, 'lev'), ok = enough(c, m) && Number.isFinite(lev); return { m, raw, lev, ok, lead: best[m] === pid, u0: better(kind, raw, ref.par[m]), u1: better(kind, lev, parOf(L, kind, m, L.cfg.level, type)) }; });
        const parL = parOf(L, kind, 'avg', L.cfg.level, type);
        const skyline = c.kind === 'bat' ? c.years.filter((y) => y.outs >= 3).map((y) => ({ y: y.year, u: better(kind, y.lRuns / y.outs, parL) })) : c.years.filter((y) => y.lWkts >= 3).map((y) => ({ y: y.year, u: better(kind, y.lRuns / y.lWkts, parL) }));
        const unit = made === 1 ? MADE[kind][1].slice(0, -1) : MADE[kind][1];
        return { c, pid, head, figs, vol: int(made), volUnit: `${unit} in ${c.raw.matches} ${c.raw.matches === 1 ? 'match' : 'matches'}`, note: thin ? 'too few for a fair average' : '', skyline };
      });
    };
    if (one) for (const k of kinds) {
      const cells = fmts.flatMap((f) => make(k, f) ?? []);
      if (cells.length) rows.push({ kind: k, fmt: fmts[0], label: k === 'bat' ? 'Batting' : 'Bowling', cells });
    } else for (const f of fmts) for (const k of kinds) { const cells = make(k, f); if (cells) rows.push({ kind: k, fmt: f, label: `${FMT_NAMES[f]} ${k === 'bat' ? 'batting' : 'bowling'}`, cells }); }
    const us = rows.flatMap((r) => r.cells.flatMap((c) => c.figs.filter((g) => g.ok).flatMap((g) => [g.u0, g.u1]))).filter(Number.isFinite);
    return { rows, one, gone, levels: [...levels], lo: Math.max(-0.8, Math.min(-0.04, ...us)), hi: Math.max(0.25, ...us) };
  });
}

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
export const subOf = (s: Spec, m: Model) => `${list(s.fmts.filter((f) => m.one || m.rows.some((r) => r.fmt === f)).map((f) => FMT_NAMES[f]))} ${s.show === 'both' ? 'batting and bowling' : s.show === 'bat' ? 'batting' : 'bowling'}, brought to ${m.levels.join(' and ')}`;
export const fileName = (s: Spec) => `level-pitch-${s.ids.map((i) => slugOf(i).replace(/-\d{4}$/, '')).join('-v-')}-${s.fmts.map((f) => FMT_KEYS[f]).join('-')}-${s.show}.png`;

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
async function bust(pid: number, look: Look, c: RGB, T: number): Promise<HTMLCanvasElement | null> {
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
  return big;
}
const kept = new Map<string, Promise<HTMLCanvasElement | null>>();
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

  // ground
  const sky = g.createLinearGradient(0, 0, W * 0.25, H); sky.addColorStop(0, look.bg[0]); sky.addColorStop(0.45, look.bg[1]); sky.addColorStop(1, look.bg[2]); g.fillStyle = sky; g.fillRect(0, 0, W, H);

  // how the height is shared out
  const R = m.rows.length, single = N === 1, tall = R === 1;
  const portrait = single ? 400 : R <= 1 ? [0, 0, 360, 320, 268][N] : R === 2 ? [0, 0, 330, 300, 258][N] : R === 3 ? [0, 0, 290, 270, 246][N] : R === 4 ? 210 : 176;
  const top = 176, foot = 158, names = single ? 0 : R > 4 ? 82 : 96, gutter = single ? 0 : 40, col = (inner - gutter) / N, y1 = top + portrait;
  for (let i = 0; i < N; i++) { const x = single ? M + 210 : M + gutter + col * (i + 0.5); halo(x, top + portrait * 0.52, Math.max(portrait * 1.15, col * 0.9), C(i), look.glow); }

  // header
  text('LEVEL PITCH', M, 66, `500 19px ${BIG}`, ink, 'left', 400, '5px');
  { const s = `ON LEVEL ${m.levels.join(' / ')}`; g.font = `400 17px ${MONO}`; g.letterSpacing = '1.5px'; const w = g.measureText(s).width + 32; g.letterSpacing = '0px'; round(W - M - w, 42, w, 36, 18); g.strokeStyle = look.edge; g.lineWidth = 1.5; g.fillStyle = look.panel; g.fill(); g.stroke(); text(s, W - M - w / 2, 66, `400 17px ${MONO}`, ink, 'center', 400, '1.5px'); }
  text(single ? 'One career, on level' : titleOf(spec.ids, spec.show), M - 2, 130, `500 ${single ? 44 : 54}px ${BIG}`, ink, 'left', inner);
  text(subOf(spec, m), M, 164, `italic 400 25px ${SERIF}`, dim, 'left', inner);

  // portraits: each ray behind a head is one innings
  const lead = m.rows[0]?.cells ?? [];
  for (let i = 0; i < N; i++) {
    const c = C(i), cx = single ? M + 210 : M + gutter + col * (i + 0.5), size = Math.min(portrait, col * 1.16 + (N > 2 ? 14 : 60)), cy = y1 - size * 0.5, r0 = size * 0.34, r1 = Math.min(size * 0.54, col * 0.56);
    const src = single ? (lead.find((x) => x.c)?.c ?? null) : m.rows.map((r) => r.cells[i].c).filter((x) => x !== null).sort((a, b) => b.inns.length - a.inns.length)[0] ?? null;
    if (src) {
      const n = src.inns.length, full = src.kind === 'bat' ? (spec.fmts.includes(0) ? 200 : 130) : 7;
      g.lineCap = 'round';
      for (const lit of [false, true]) {
        g.beginPath(); g.lineWidth = Math.max(1, Math.min(3, ((2 * Math.PI * r0) / n) * 0.55)) * (lit ? 1.35 : 1); g.strokeStyle = css(c, lit ? 0.95 : 0.42);
        src.inns.forEach((z, k) => { const v = src.kind === 'bat' ? z.runs : (z as { wkts: number }).wkts, hot = src.kind === 'bat' ? v >= 100 : v >= 5; if (hot !== lit || v <= 0) return; const a = (k / n) * 2 * Math.PI - Math.PI / 2, r = r0 + (r1 - r0) * Math.min(1, 0.08 + v / full); g.moveTo(cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)); g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); });
        g.stroke();
      }
    }
    // a quiet disc keeps the rays away from the face
    { const q = g.createRadialGradient(cx, cy, r0 * 0.2, cx, cy, r0); q.addColorStop(0, css(blend(hex(look.bg[1]), c, 0.3))); q.addColorStop(1, css(blend(hex(look.bg[1]), c, 0.12))); g.beginPath(); g.arc(cx, cy, r0, 0, 7); g.fillStyle = q; g.fill(); g.strokeStyle = css(c, 0.55); g.lineWidth = 1.5; g.stroke(); }
    const f = faces[i];
    if (f) {
      g.save(); if (look.dark) { g.shadowColor = css(c, 0.55); g.shadowBlur = 26 * scale; }
      g.beginPath(); g.rect(cx - size, cy - size, size * 2, y1 - cy + size); g.clip(); g.drawImage(f, cx - size / 2, y1 - size * 0.985, size, size); g.restore();
    } else {
      const p = D.players[spec.ids[i]].name.split(' ');
      text(`${p[0][0]}${p.length > 1 ? surname(spec.ids[i]).replace(/^(de|van|von) /i, '')[0] : ''}`, cx, cy + r0 * 0.32, `600 ${Math.round(r0 * 0.92)}px ${BIG}`, css(c), 'center');
    }
    // the ground they stand on
    const q = g.createLinearGradient(cx - col * 0.5, 0, cx + col * 0.5, 0); q.addColorStop(0, css(c, 0)); q.addColorStop(0.5, css(c, 0.95)); q.addColorStop(1, css(c, 0)); g.fillStyle = q; g.fillRect(cx - Math.min(size, col) * 0.5, y1 - 1.5, Math.min(size, col), 3);
    const pl = D.players[spec.ids[i]], cs = m.rows.flatMap((r) => r.cells).filter((x) => x.pid === pl.id && x.c).map((x) => x.c!), yrs = cs.length ? `${Math.min(...cs.map((x) => x.years[0].year))}–${Math.max(...cs.map((x) => x.years.at(-1)!.year))}` : '';
    const s = pl.name.endsWith(' Khan') ? pl.name : surname(pl.id), first = s === pl.name ? '' : pl.name.replace(s, '').trim();
    if (single) {
      const x = M + 448, w = W - M - x;
      text(first || ' ', x, top + 150, `400 34px ${SANS}`, dim, 'left', w); text(s, x - 3, top + 232, `600 88px ${BIG}`, css(c), 'left', w); text(`${D.teams[pl.team]}  ${yrs}`, x, top + 280, `400 24px ${MONO}`, ink, 'left', w);
      text('Each ray behind the head is one innings.', x, top + 322, `400 19px ${SANS}`, dim, 'left', w);
    } else {
      const k = R > 4 ? 0.86 : 1;
      text(first || ' ', cx, y1 + 27 * k, `400 ${19 * k}px ${SANS}`, dim, 'center', col - 14); text(s, cx, y1 + 60 * k, `600 ${36 * k}px ${BIG}`, css(c), 'center', col - 14); text(`${code(D.teams[pl.team])} ${yrs}`, cx, y1 + 84 * k, `400 ${16.5 * k}px ${MONO}`, ink, 'center', col - 14);
    }
  }

  // the figures: one scale for the whole card, par is the dashed line
  const box = y1 + names + (single ? 24 : 6), room = H - foot - box, gap = R > 4 ? 7 : 12, sky2 = tall ? 178 : 0, h = Math.min(single ? 420 : 460, (room - sky2 - gap * (R - 1)) / Math.max(1, R)), spare = Math.max(0, room - sky2 - h * R - gap * (R - 1));
  let y = box + (single ? Math.min(20, spare / 2) : 0);
  const small = h < 150, bar = small ? 13 : h < 240 ? 18 : 24;
  for (const row of m.rows) {
    round(M, y, inner, h, small ? 16 : 24); g.fillStyle = look.panel; g.fill(); g.strokeStyle = look.edge; g.lineWidth = 1; g.stroke();
    const cells = row.cells, left = single ? 0 : gutter, w = (inner - left) / cells.length;
    if (!single) { g.save(); g.translate(M + 26, y + h / 2); g.rotate(-Math.PI / 2); text(row.label.toUpperCase(), 0, 0, `500 ${small ? 13.5 : 17}px ${MONO}`, dim, 'center', h - 14, small ? '0.5px' : '2px'); g.restore(); }
    const nz = small ? 27 : h < 240 ? 34 : single ? 46 : N === 4 ? 38 : 46, headH = single ? 40 : 0, under = small ? 40 : h < 240 ? 54 : 88, a0 = y + headH + nz + (small ? 8 : 22), a1 = y + h - under, at = (u: number) => a1 - ((Math.max(m.lo, Math.min(m.hi, u)) - m.lo) / (m.hi - m.lo)) * (a1 - a0), py = at(0);
    if (single) text(row.label.toUpperCase(), M + 22, y + 32, `500 16px ${MONO}`, dim, 'left', 200, '2px');
    g.setLineDash([5, 7]); g.strokeStyle = look.par; g.lineWidth = 1.4; g.beginPath(); g.moveTo(M + left + 6, py); g.lineTo(M + inner - 14, py); g.stroke(); g.setLineDash([]);
    if (!small) text('par', M + left + 1, py - 6, `400 13px ${MONO}`, dim);
    cells.forEach((cell, i) => {
      const k = single ? 0 : i, c = C(k), cx = M + left + w * (i + 0.5), step = Math.min(w * 0.46, 170);
      if (single) text(cell.head, cx, y + 34, `600 22px ${BIG}`, ink, 'center');
      if (!cell.figs.length) { text(cell.note, cx, cell.vol ? y + h * 0.46 : y + h * 0.54, `italic 400 ${small ? 18 : 22}px ${SERIF}`, dim, 'center', w - 20); }
      cell.figs.forEach((f, j) => {
        const x = cx + (j - (cell.figs.length - 1) / 2) * step, dg = digits(row.kind, f.m);
        const line = y + h - (small ? 26 : h < 240 ? 34 : 60);
        if (!f.ok) { text('not', x, line - 26, `italic 400 ${small ? 15 : 18}px ${SERIF}`, dim, 'center'); text('recorded', x, line - 6, `italic 400 ${small ? 15 : 18}px ${SERIF}`, dim, 'center'); return; }
        const v = at(f.u1), hi = Math.min(v, py), lo = Math.max(v, py), q = g.createLinearGradient(0, py, 0, v); q.addColorStop(0, css(c, 0.16)); q.addColorStop(1, css(c, 0.95));
        g.save(); if (look.dark) { g.shadowColor = css(c, 0.7); g.shadowBlur = 16 * scale; } g.fillStyle = q; round(x - bar / 2, hi, bar, Math.max(3, lo - hi), Math.min(bar / 2, Math.max(1.5, (lo - hi) / 2))); g.fill(); g.restore();
        if (Number.isFinite(f.u0)) { g.beginPath(); g.moveTo(x - bar * 0.95, at(f.u0)); g.lineTo(x + bar * 0.95, at(f.u0)); g.strokeStyle = ink; g.lineWidth = small ? 2 : 2.6; g.lineCap = 'round'; g.stroke(); }
        const ny = Math.min(hi, Number.isFinite(f.u0) ? at(f.u0) : hi) - (small ? 7 : 11), s = num(f.lev, dg), width = text(s, x, ny, `${f.lead ? 600 : 500} ${nz}px ${BIG}`, f.lead ? ink : css(c), 'center', step - 6);
        if (f.lead) star(x + width / 2 + (small ? 9 : 13), ny - nz * 0.62, small ? 8 : 12, css(c));
        if (h < 240) text(`${SHORT[f.m]} (${num(f.raw, dg)})`, x, line, `400 ${small ? 14 : 16}px ${MONO}`, dim, 'center', step - 4);
        else { text(TAG[row.kind][f.m], x, line - 2, `400 17px ${SANS}`, dim, 'center', step - 6); text(`(${num(f.raw, dg)})`, x, line + 20, `400 16px ${MONO}`, dim, 'center', step - 6); }
      });
      if (cell.vol) { const z = small ? 16 : h < 240 ? 18 : 21, yy = y + h - (small ? 9 : 13); g.font = `600 ${z}px ${SANS}, sans-serif`; const a = g.measureText(`${cell.vol} `).width; g.font = `400 ${z}px ${SANS}, sans-serif`; const b = g.measureText(cell.volUnit).width, f = Math.min(1, (w - 12) / (a + b)), x = cx - ((a + b) * f) / 2; text(cell.vol, x, yy, `600 ${z * f}px ${SANS}`, css(c)); text(cell.volUnit, x + a * f, yy, `400 ${z * f}px ${SANS}`, ink); }
    });
    y += h + gap;
  }

  // with one row there is space for the shape of each career
  if (tall && m.rows[0]) {
    const h2 = 178 + Math.min(spare, 60) - 6, x0 = M + (single ? 40 : gutter), col = (inner - (single ? 40 : gutter)) / m.rows[0].cells.length, all = m.rows[0].cells.flatMap((c) => c.skyline.map((q) => q.u)), hi = Math.min(1.5, Math.max(0.4, ...all)), lo = Math.max(-0.9, Math.min(-0.3, ...all)), at = (u: number) => y + h2 - 34 - ((Math.max(lo, Math.min(hi, u)) - lo) / (hi - lo)) * (h2 - 62);
    round(M, y, inner, h2, 24); g.fillStyle = look.panel; g.fill(); g.strokeStyle = look.edge; g.lineWidth = 1; g.stroke();
    g.save(); g.translate(M + 26, y + h2 / 2); g.rotate(-Math.PI / 2); text('YEAR BY YEAR', 0, 0, `500 14px ${MONO}`, dim, 'center', h2 - 14, '1.5px'); g.restore();
    m.rows[0].cells.forEach((c, i) => { const s = c.skyline, w = col - 26, bw = Math.min(16, w / Math.max(1, s.length)); if (!s.length) return; const from = x0 + col * (i + 0.5) - (bw * s.length) / 2;
      s.forEach((q, k) => { const a = at(q.u), b = at(0); g.fillStyle = css(C(single ? 0 : i), q.u >= 0 ? 0.92 : 0.4); round(from + k * bw + bw * 0.14, Math.min(a, b), bw * 0.72, Math.max(2, Math.abs(a - b)), 2); g.fill(); });
      text(`${single ? `${c.head} ` : ''}${s[0].y} to ${s.at(-1)!.y}`, x0 + col * (i + 0.5), y + h2 - 11, `400 15px ${MONO}`, dim, 'center', w); });
  }

  // small print
  const f0 = H - foot + 29, some = m.rows.some((r) => r.cells.some((c) => c.figs.some((f) => f.lead))), parts = [`Bars: distance from par, all on one scale. Large figures: on level, as if every year scored like ${m.levels.join(' / ')}. (Brackets) and thin marks: as played.`];
  text(parts[0], M, f0, `400 16.5px ${SANS}`, dim, 'left', inner);
  { let x = M; if (some) { star(x + 8, f0 + 21, 9, ink); x += 24; x += text('ahead of the others by more than luck.', x, f0 + 27, `400 16.5px ${SANS}`, dim) + 10; } text(single ? 'A figure shows standing among contemporaries, not who would win.' : 'Standing among contemporaries, not who would win.', x, f0 + 27, `400 16.5px ${SANS}`, dim, 'left', W - M - x); }
  text('satish-blip.github.io/Efficiency-Organisation_Projects/level-pitch', M, f0 + 59, `400 18.5px ${MONO}`, ink, 'left', inner);
  const cr = spec.ids.filter((_, i) => faces[i]).map((p) => { const q = creditOf(p)!; return `${surname(p)}: ${q.by.length > 34 ? `${q.by.slice(0, 32)}…` : q.by}, ${q.lic}`; });
  const note = `Data: Cricsheet and public scorecards.${cr.length ? ` Drawn from photos on Wikimedia Commons. ${cr.join('; ')}.` : ''}`.split(' ');
  for (let px = 14; px >= 10; px -= 0.5) {
    g.font = `400 ${px}px ${SANS}`; g.letterSpacing = '0px';
    const lines = ['']; for (const w of note) { const t = lines.at(-1) ? `${lines.at(-1)} ${w}` : w; if (g.measureText(t).width <= inner) lines[lines.length - 1] = t; else lines.push(w); }
    if (lines.length > 2 && px > 10) continue;
    lines.slice(0, 2).forEach((t, k) => text(t, M, f0 + 86 + 19 * k, `400 ${px}px ${SANS}`, dim)); break;
  }
  return true;
}
