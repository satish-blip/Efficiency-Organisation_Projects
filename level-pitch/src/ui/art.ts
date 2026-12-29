/** Drawn portraits: which players have one, whose photo it was drawn from, and where the picture sits. */
import list from '../data/art.json';
import { D, slugOf } from './store.ts';

const ART = list as unknown as Record<string, [by: string, licence: string, file: string]>;
/** The one-file version carries the pictures inside itself; the hosted one fetches each when a card needs it. */
const inside = (globalThis as { LP_ART?: Record<string, string> }).LP_ART;
export const artOf = (id: number): string | null => { const s = slugOf(id); return ART[s] ? (inside ? `data:image/png;base64,${inside[s]}` : `art/${s}.png`) : null; };
export const creditOf = (id: number) => { const q = ART[slugOf(id)]; return q ? { by: q[0], lic: q[1], file: q[2] } : null; };
export const drawn = Object.keys(ART).length;
export const credits = () => D.players.flatMap((p) => { const q = ART[slugOf(p.id)]; return q ? [{ name: p.name, slug: slugOf(p.id), by: q[0], lic: q[1], file: q[2] }] : []; }).sort((a, b) => a.name.localeCompare(b.name));
