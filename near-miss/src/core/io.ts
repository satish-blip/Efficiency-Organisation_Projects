import { LEADS, type Lead } from './lead.ts';
import { type Case, type Loc, type Note, PERIODS, uid } from './model.ts';

export class ImportError extends Error {}
export const MAX_LOCS = 5000, MAX_BYTES = 4_000_000;
const clip = (s: unknown, n: number): string => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

export const plain = (s: string): number => {
  const t = s.trim().replace(/[$\s"]/g, '').replace(/,(?=\d{3}(\D|$))/g, '');
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
};
function split(line: string): string[] {
  const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === sep && !q) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

export interface Parsed { locs: Loc[]; errors: string[]; outside: number }
/** One location a line: name, latitude, longitude, value in $m, wind deductible in %. */
export function parseLocs(text: string): Parsed {
  const locs: Loc[] = [], errors: string[] = []; let outside = 0;
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  lines.forEach((l, i) => {
    if (!l) return;
    const f = split(l), no = (m: string) => { if (errors.length < 8) errors.push(`Line ${i + 1}: ${m}`); else if (errors.length === 8) errors.push('More lines have problems.'); };
    if (!locs.length && !errors.length && f.length > 2 && Number.isNaN(plain(f[1])) && /lat/i.test(f[1])) return; // heading
    if (f.length < 4) return no('needs a name, latitude, longitude and value.');
    const [lat, lon, tiv] = [plain(f[1]), plain(f[2]), plain(f[3])], d = f[4] ? plain(f[4].replace('%', '')) : 0;
    if (!(lat >= -90 && lat <= 90)) return no('the latitude is not a number between -90 and 90.');
    if (!(lon >= -180 && lon <= 180)) return no('the longitude is not a number between -180 and 180.');
    if (lon > 0) return no('the longitude is positive. The US coast is negative, such as -82.5.');
    if (!(tiv > 0 && tiv <= 1e6)) return no('the value must be above zero, in $m.');
    if (!(d >= 0 && d <= 50)) return no('the deductible must be between 0 and 50%.');
    if (lat < 23 || lat > 48 || lon < -100 || lon > -66) outside++;
    if (locs.length >= MAX_LOCS) return no(`only the first ${MAX_LOCS.toLocaleString('en-GB')} locations fit.`);
    locs.push({ name: clip(f[0], 80) || `Location ${locs.length + 1}`, lat, lon, tiv, ded: d / 100 });
  });
  return { locs, errors, outside };
}
export const locsText = (ls: Loc[]): string => ls.map((l) => [/[,;"\t]/.test(l.name) ? `"${l.name.replaceAll('"', '""')}"` : l.name, l.lat, l.lon, l.tiv, Math.round(l.ded * 1e4) / 100].join(', ')).join('\n');

const n = (x: unknown, lo: number, hi: number, what: string): number => { if (typeof x !== 'number' || !(x >= lo && x <= hi)) throw new ImportError(`This file has a bad value for ${what}.`); return x; };
export function readCase(x: unknown): Case {
  const o = x as Partial<Case> | null;
  if (!o || typeof o !== 'object' || o.v !== 1 || !Array.isArray(o.locs)) throw new ImportError('This is not a Near Miss case file.');
  if (o.locs.length > MAX_LOCS) throw new ImportError(`A case holds up to ${MAX_LOCS} locations.`);
  if (!LEADS.includes(o.lead as Lead)) throw new ImportError('This file has a bad value for the rewind.');
  if (!PERIODS.includes(o.from as 1900)) throw new ImportError('This file has a bad value for the first season.');
  const kind = o.kind === 'coast' ? 'coast' : 'book';
  return {
    v: 1, id: uid(), name: clip(o.name, 80) || 'Imported case', about: clip(o.about, 300), example: false, kind,
    locs: kind === 'coast' ? [] : o.locs.map((l, i) => ({ name: clip(l?.name, 80) || `Location ${i + 1}`, lat: n(l?.lat, -90, 90, `location ${i + 1}`), lon: n(l?.lon, -180, 0, `location ${i + 1}`), tiv: n(l?.tiv, 1e-9, 1e6, `location ${i + 1}`), ded: n(l?.ded, 0, 0.5, `location ${i + 1}`) })),
    attach: n(o.attach, 0, 1e8, 'the attachment'), limit: n(o.limit, 1e-9, 1e8, 'the limit'), from: o.from as number, lead: o.lead as Lead, damage: n(o.damage, 0.1, 5, 'the damage factor'),
    log: (Array.isArray(o.log) ? o.log : []).slice(-200).map((e: Note) => ({ at: clip(e?.at, 40), what: clip(e?.what, 80), from: clip(e?.from, 80), to: clip(e?.to, 80), why: clip(e?.why, 400) })),
  };
}
export function parseCase(text: string): Case {
  if (text.length > MAX_BYTES) throw new ImportError('This file is too large.');
  let x: unknown;
  try { x = JSON.parse(text); } catch { throw new ImportError('This file is not valid JSON.'); }
  return readCase(x);
}
