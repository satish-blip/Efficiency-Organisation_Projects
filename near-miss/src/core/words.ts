import split from '../data/split.json' with { type: 'json' };
import calib from '../data/calib.json' with { type: 'json' };
import type { Breaker } from './breaker.ts';
import type { Check } from './checks.ts';
import { change, title, where } from './describe.ts';
import { layerName, money, num, oneIn, pct, plural } from './format.ts';
import { NHC, sigmaTrack, sigmaWind } from './lead.ts';
import type { Case } from './model.ts';
import { career, type Record } from './record.ts';
import { LAST_YEAR, sibling, STORMS, track } from './storms.ts';

export const TEST = split;
const at = split.rows.find((r) => r.lead === 48)!;
export const PASSED = at.wins >= split.rule;
export const VERDICT = PASSED
  ? `In ${split.splits} random splits of the seasons since 1900, history rewound by 48 hours predicted where hurricane winds would strike in the unseen half better than raw history did ${at.wins === 1 ? 'every time' : `in ${pct(at.wins)} of them`}, with ${pct(at.gain)} less error.`
  : `In ${split.splits} random splits of the seasons since 1900, rewinding beat raw history in only ${pct(at.wins)}. Treat the rewound burn as a stress view, not an estimate.`;
export const LABEL = 'Wind only. Not a technical price.';
export const MISS = Math.exp(calib.rms);

export interface Lines { head: string; lead: string; points: string[] }
export function exhibit(c: Case, r: Record, br: Breaker[]): Lines {
  const layer = layerName(c.attach, c.limit), q = career(r, 12), first = br[0];
  const near = first ? `${title(STORMS[first.storm])}, came closest: ${change(track(STORMS[first.storm]), first.sib)}, and the layer pays.` : 'No storm in the period could plausibly have reached it.';
  const head = r.hits === 0 ? `No hurricane since ${c.from} would have reached this layer. ${plural(r.rows.filter((x) => x.attach >= 0.05).length, 'storm')} nearly did.` : `${plural(r.hits, 'hurricane')} since ${c.from} would have reached this layer. ${plural(r.rows.filter((x) => x.actual <= c.attach && x.attach >= 0.05).length, 'more', 'more')} nearly did.`;
  return {
    head, lead: near,
    points: [
      `The layer is ${layer}. On today's schedule, the storms as recorded would have cost it ${r.paid > 0 ? `${money(r.paid)} a year on average` : 'nothing'}.`,
      `Rewound by ${c.lead} hours, the same storms cost it ${money(r.rewound)} a year (80% range ${money(r.lo)} to ${money(r.hi)}).`,
      `The chance of a layer loss in any year is ${pct(r.hit, 1)}, or ${oneIn(r.hit)}. A 12-year career has a ${pct(q.rewound)} chance of never seeing one.`,
    ],
  };
}

const row = (...x: (string | number)[]) => `| ${x.map((y) => String(y).replaceAll('|', '\\|')).join(' | ')} |`;
export function exhibitMd(c: Case, r: Record, br: Breaker[]): string {
  const e = exhibit(c, r, br);
  return [`# What nearly hit ${c.name}`, '', `**${LABEL}**`, '', `**${e.head}** ${e.lead}`, '', ...e.points.map((p) => `- ${p}`), '', '## The nearest misses', '', row('Storm', 'What it took', 'Where it goes', 'Loss before the layer', 'Siblings that reach it'), row('---', '---', '---', '---:', '---:'),
    ...br.slice(0, 5).map((b) => { const k = track(STORMS[b.storm]); return row(title(k.s), change(k, b.sib), where(sibling(k, b.sib, c.lead)), money(b.gross), pct(r.rows.find((x) => x.storm === b.storm)?.attach ?? 0)); }), '', '## Does rewinding mean anything?', '', VERDICT, ''].join('\n');
}

export function auditMd(c: Case, r: Record, br: Breaker[], checks: Check[], now: string): string {
  const val = (k: Check, x: number) => (k.unit === '%' ? pct(x, 1) : k.unit === 'm' ? money(x, 4) : num(x, 4));
  return [`# Audit trail: ${c.name}`, '', `Written ${now}. ${LABEL}`, '', '## Inputs', '', `- Layer: ${layerName(c.attach, c.limit)}, each storm`, `- Seasons: ${c.from} to ${LAST_YEAR}, ${plural(r.rows.length, 'storm')}`, `- Schedule: ${c.kind === 'coast' ? 'built-in property index' : `${plural(c.locs.length, 'location')}, ${money(c.locs.reduce((a, l) => a + l.tiv, 0))} in all`}`,
    `- Rewind: ${c.lead} hours. Published mean errors ${NHC[c.lead].track} n mi and ${NHC[c.lead].wind} kt become one-direction spreads of ${num(sigmaTrack(c.lead))} n mi and ${num(sigmaWind(c.lead))} kt`, `- Damage factor: ${c.damage}`, '', '## Results', '',
    ...exhibit(c, r, br).points.map((p) => `- ${p}`), `- Seasons with a layer loss, as recorded: ${r.byYear.filter((y) => y.paid > 0).length}`, '', '## Checks', '', row('Result', 'Check', 'First method', 'Second method', 'Tolerance'), row('---', '---', '---:', '---:', '---'), ...checks.map((k) => row(k.status, `${k.name}. ${k.how}`, val(k, k.a), val(k, k.b), k.tol)), '',
    '## Evidence for the rewind', '', VERDICT, '', '## Known misses', '', `Set against published losses it was not fitted to, the damage model is typically out by a factor of ${num(MISS, 2)} either way. Storm surge and flood are left out, so storms such as Katrina, Ike and Galveston are understated. Read losses against each other, not on their own.`, '',
    '## Decisions', '', ...(c.log.length ? c.log.map((l) => `- ${l.at}: **${l.what}** changed from ${l.from} to ${l.to}. ${l.why || 'No reason given.'}`) : ['- None recorded.']), '',
    ...(c.kind === 'book' ? ['## Schedule', '', row('Location', 'Latitude', 'Longitude', 'Value', 'Deductible'), row('---', '---:', '---:', '---:', '---:'), ...c.locs.map((l) => row(l.name, l.lat, l.lon, money(l.tiv), pct(l.ded, 1)))] : []), ''].join('\n');
}
