import places from '../data/places.json' with { type: 'json' };
import { onUS, type Path, rad, type RawStorm, type Sib, type Track } from './storms.ts';

const STATES: Record<string, string> = { TX: 'Texas', LA: 'Louisiana', MS: 'Mississippi', AL: 'Alabama', FL: 'Florida', GA: 'Georgia', SC: 'South Carolina', NC: 'North Carolina', VA: 'Virginia', MD: 'Maryland', DE: 'Delaware', NJ: 'New Jersey', NY: 'New York', CT: 'Connecticut', RI: 'Rhode Island', MA: 'Massachusetts', NH: 'New Hampshire', ME: 'Maine', PA: 'Pennsylvania', DC: 'DC' };
export const PLACES = (places as [string, string, number, number][]).map(([name, st, lat, lon]) => ({ name, st, lat: lat / 100, lon: lon / 100 }));
export function nearest(lat: number, lon: number): { name: string; st: string; d: number } {
  let b = PLACES[0], d = 1e9;
  for (const p of PLACES) { const q = Math.hypot((p.lat - lat) * 60, (p.lon - lon) * 60 * Math.cos(lat * rad)); if (q < d) { d = q; b = p; } }
  return { name: b.name, st: STATES[b.st] ?? b.st, d };
}
/** Strongest US landfall, or null if the path stays offshore. */
export function landfall(p: Path): { lat: number; lon: number; v: number; i: number } | null {
  let best: { lat: number; lon: number; v: number; i: number } | null = null;
  for (let i = 1; i < p.n; i++) if (onUS(p.lat[i], p.lon[i]) && !onUS(p.lat[i - 1], p.lon[i - 1]) && p.v[i] >= 30 && (!best || p.v[i] > best.v)) best = { lat: p.lat[i], lon: p.lon[i], v: p.v[i], i };
  return best;
}
export const category = (v: number): string => (v >= 137 ? 'category 5' : v >= 113 ? 'category 4' : v >= 96 ? 'category 3' : v >= 83 ? 'category 2' : v >= 64 ? 'category 1' : v >= 34 ? 'tropical storm' : 'depression');
export const stormName = (s: RawStorm): string => {
  const known = KNOWN[s.id];
  if (known) return known;
  return s.n === 'Unnamed' ? `Unnamed storm, ${new Date((s.t0 + s.r[0]) * 36e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : s.n;
};
const KNOWN: Record<string, string> = { AL011900: 'Galveston', AL021915: 'Galveston', AL071926: 'Great Miami', AL041928: 'Lake Okeechobee', AL061938: 'New England', AL071944: 'Great Atlantic', AL041947: 'Fort Lauderdale' };
export const title = (s: RawStorm): string => `${stormName(s)}, ${s.y}`;
const WIND = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Compass direction of a shift to the right (+) or left (-) of the heading. */
export const bearing = (k: Track, right: boolean): string => {
  const a = Math.atan2(right ? k.ex : -k.ex, right ? k.ny : -k.ny) / rad;
  return WIND[Math.round(((a + 360) % 360) / 45) % 8];
};
export const MI = 1.15078; // statute miles per n mi
export function change(k: Track, q: Sib): string {
  const parts: string[] = [];
  const mi = Math.round(Math.abs(q.shift) * MI), kt = Math.round(q.dv), sz = Math.round((Math.exp(q.ds) - 1) * 100);
  if (mi >= 1) parts.push(`${mi} ${mi === 1 ? 'mile' : 'miles'} ${bearing(k, q.shift > 0)}`);
  if (kt) parts.push(`${Math.abs(kt)} kt ${kt > 0 ? 'stronger' : 'weaker'}`);
  if (Math.abs(sz) >= 2) parts.push(`${Math.abs(sz)}% ${sz > 0 ? 'larger' : 'smaller'}`);
  return parts.length ? parts.join(', ') : 'no change at all';
}
export const where = (p: Path): string => { const l = landfall(p); if (!l) return 'stays offshore'; const n = nearest(l.lat, l.lon); return `landfall near ${n.name}, ${n.st}`; };
