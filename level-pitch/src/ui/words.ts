import { D, metricsOf, type Kind } from './store.ts';
import type { Config } from '../core/config.ts';
import type { Evidence, Metric, Verdict } from '../core/compare.ts';
import type { Career } from '../core/career.ts';

export const METRIC: Record<Kind, Record<Metric, string>> = { bat: { avg: 'Average', sr: 'Strike rate', econ: '' }, bowl: { avg: 'Average', econ: 'Economy', sr: 'Strike rate' } };
export const UNIT: Record<Kind, Record<Metric, string>> = { bat: { avg: 'runs per dismissal', sr: 'runs per 100 balls', econ: '' }, bowl: { avg: 'runs per wicket, lower is better', econ: 'runs per over, lower is better', sr: 'balls per wicket, lower is better' } };
export const stat = (c: Career, m: Metric, w: 'raw' | 'era' | 'lev') => (c[w] as unknown as Record<Metric, number>)[m];
export const digits = (k: Kind, m: Metric) => (m === 'econ' ? 2 : k === 'bat' && m === 'sr' ? 1 : 1);
export const num = (x: number, d = 1) => (Number.isFinite(x) ? x.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }) : 'n/a');
export const int = (x: number) => (Number.isFinite(x) ? Math.round(x).toLocaleString('en-GB') : 'n/a');
export const signed = (x: number, d = 1) => (Number.isFinite(x) ? `${Number(x.toFixed(d)) === 0 ? '' : x > 0 ? '+' : '−'}${num(Math.abs(x), d)}` : 'n/a');

const NOBLE = /^(de|van|von|du|le|al|ul)$/i;
/** Khans go by their first names, and Kapil Dev by both, as they did on the scoreboard. */
export const surname = (id: number) => { const p = D.players[id].name.split(' '); if (p.length > 1 && p.at(-1) === 'Khan') return p[0]; if (p.join(' ') === 'Kapil Dev') return 'Kapil Dev'; const i = p.findIndex((x, k) => k > 0 && NOBLE.test(x)); return i > 0 ? p.slice(i).join(' ') : p.at(-1)!; };
/** Fits a narrow column: long names keep the surname and shorten the rest to initials. */
export const brief = (id: number, max = 17) => { const n = D.players[id].name, s = n.endsWith(' Khan') ? 'Khan' : surname(id), rest = n.slice(0, n.length - s.length).trim(); return n.length <= max || !rest ? n : `${rest.split(/\s+/).map((x) => x[0]).join('')} ${s}`; };
const CODES: Record<string, string> = { India: 'IND', Australia: 'AUS', England: 'ENG', Pakistan: 'PAK', 'West Indies': 'WI', 'South Africa': 'SA', 'New Zealand': 'NZ', 'Sri Lanka': 'SL', Bangladesh: 'BAN', Zimbabwe: 'ZIM', Afghanistan: 'AFG', Ireland: 'IRE', Scotland: 'SCO', Netherlands: 'NED', Kenya: 'KEN', 'United Arab Emirates': 'UAE', 'United States of America': 'USA', Nepal: 'NEP', Namibia: 'NAM', Oman: 'OMA', Canada: 'CAN', 'Papua New Guinea': 'PNG', 'Hong Kong': 'HK' };
export const code = (team: string) => CODES[team] ?? team.slice(0, 3).toUpperCase();

/** Surname where that is enough to tell the two apart. */
export function shortNames(a: number, b: number): [string, string] {
  const x = surname(a), y = surname(b);
  return x === y ? [D.players[a].name, D.players[b].name] : [x, y];
}
export const ownYear = (c: Career) => `${c.years[0].year} to ${c.years.at(-1)!.year}`;
export const possessive = (n: string) => `${n}’${n.endsWith('s') ? '' : 's'}`;

const LEAD: Record<Kind, Record<Metric, string>> = { bat: { avg: 'on average', sr: 'on scoring rate', econ: '' }, bowl: { avg: 'on average', econ: 'on economy', sr: 'on strike rate' } };
const join = (x: string[]) => (x.length < 2 ? (x[0] ?? '') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`);
/** The answer in one sentence, never stronger than the evidence. */
export function headline(kind: Kind, v: Record<Metric, Verdict>, [a, b]: [string, string]): string {
  const ms = metricsOf(kind);
  if (ms.every((m) => v[m].call === 'none')) return 'There is too little cricket on record to separate them.';
  const said = ms.filter((m) => v[m].call === 'lean' || v[m].call === 'clear');
  if (!said.length) return `${a} and ${b} finish level. The record cannot separate them.`;
  const by = (s: 'a' | 'b') => said.filter((m) => v[m].ahead === s), part = (s: 'a' | 'b', n: string) => {
    const clear = by(s).filter((m) => v[m].call === 'clear').map((m) => LEAD[kind][m]), lean = by(s).filter((m) => v[m].call === 'lean').map((m) => LEAD[kind][m]);
    if (clear.length && lean.length) return `${n} is clearly ahead ${join(clear)}, and shades it ${join(lean)}`;
    return clear.length ? `${n} is clearly ahead ${join(clear)}` : `${n} shades it ${join(lean)}`;
  };
  const x = by('a').length ? part('a', a) : '', y = by('b').length ? part('b', b) : '';
  return x && y ? `${x}. ${y}.` : `${x || y}.`;
}
export const CALL: Record<Verdict['call'], string> = { none: 'Too little cricket', tie: 'Too close to call', lean: 'Leans to', clear: 'Clearly' };
export const EVID: Record<Evidence, [string, string]> = {
  proven: ['Proven', 'Inside single careers, players’ own figures moved almost in step with this par. Levelling clearly describes a player better than the raw number.'],
  supported: ['Supported', 'Inside single careers, players’ own figures did move with this par, though by less than in full or with more noise.'],
  mixed: ['Mixed evidence', 'Some tests favour levelling this figure and some do not. Read it as standing within an era.'],
  convention: ['Convention only', 'We could not show that a player’s own figure moves with this par. The levelled number is a fair way to express standing within an era, and no more than that.'],
};
export const MADE: Record<Kind, [string, string]> = { bat: ['Runs', 'runs'], bowl: ['Wickets', 'wickets'] };
export const INFO = {
  haul: { bat: 'Runs as played, then the same innings at the scoring level of the level year.', bowl: 'Wickets as played, then what the same deliveries would bring at the wicket rate of the level year. Wickets come faster in some years than others. No extra matches are added.' },
  par: 'What was normal that year: the combined average, strike rate or economy in matches between the strongest teams. Batting par uses the top seven in the order. Every player is measured against the par of the years they played.',
  parYears: 'Figures as played are read against par over the years these players actually played, counting every innings once. If their careers do not overlap, the gap between them is left out. “All years” uses the whole history of the format instead. On level, every year’s par has been moved to the level year, so there is only one par and this choice does not matter. It never changes a levelled figure or a verdict.',
  factor: 'Par in the level year divided by par in the year of the innings. If par rose from 30 to 36, the factor is 1.2, so 50 runs count as 60. Dismissals never change.',
  pool: 'The teams that set the par: by default, the eight with the best results over the latest four years. Performances against other teams still count in a career, and can flatter it. Switch them off to check.',
  own: 'A great player raises the par they are judged against. So each player’s own figures leave the par of the years they played. The par of the level year keeps everyone, so all players are brought to the same place and a player’s figure is the same on every page and every card. For Bradman this matters; for most players it barely shows.',
  smooth: 'One year can be odd: few matches, or unusual pitches. So each par blends seven years, with the year itself counting most and years further away counting less. Real sudden changes therefore appear slightly softened.',
  rarity: 'Hundreds are more common in some years than others. We find the score that was as rare then as 100 is in the level year, and count innings that reached it. It measures rarity. It does not claim those innings would have become hundreds.',
  sure: 'We redraw each player’s series 1,000 times and allow for error in the par. The bar holds the middle 90% of results. If neither player leads in at least 84% of redraws, we call it a tie.',
  opposition: 'Each innings is scaled by the strength of the side faced, measured over five years and fitted for batting and bowling together. The pool’s total is unchanged each year, so nothing is counted twice.',
  limit: 'This site shows how far each player stood above their own contemporaries. It cannot tell you whether those contemporaries were better or worse than today’s, or who would win if the two met.',
};
export const describe = (c: Config): string[] => {
  const o: string[] = [];
  if (c.pool !== 8) o.push(c.pool === 'all' ? 'Every team sets the par' : 'Top 10 teams');
  if (c.peers !== 'top7') o.push('All eleven batters set the par');
  if (c.smooth !== 'wide') o.push(c.smooth === 'raw' ? 'Single years, no smoothing' : 'Three-year smoothing');
  if (c.own !== 'out') o.push('Own record left in the par');
  if (c.opposition) o.push('Adjusted for opposition');
  if (c.onlyPool) o.push('Pool opponents only');
  if (c.strikeRate !== 'ratio') o.push('Strike rate by points');
  if (c.economy !== 'ratio') o.push('Compressed economy edge');
  if (c.byType) o.push('Pace and spin apart');
  if (!c.workload) o.push('Overs per match as bowled');
  if (c.wickets !== 'level') o.push('Wickets as bowled');
  if (c.sameLength) o.push('Same number of innings');
  if (c.parYears !== 'theirs') o.push('Par over all years');
  return o;
};
