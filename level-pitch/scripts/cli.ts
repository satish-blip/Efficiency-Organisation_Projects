/** node scripts/cli.ts '{"fmt":0}' bat "Sachin Tendulkar" "Virat Kohli"   (JSON out)  |  node scripts/cli.ts '{"fmt":0}' board bat avg  |  node scripts/cli.ts '{"fmt":1}' levels */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DEFAULTS, type Config } from '../src/core/config.ts';
import { decode } from '../src/core/data.ts';
import * as V from '../src/core/levels.ts';
import { batCareer, bowlCareer, type Career } from '../src/core/career.ts';
import { verdict } from '../src/core/compare.ts';
import { board } from '../src/core/board.ts';
const z = gunzipSync(readFileSync(new URL('../src/data/scorecards.bin.gz', import.meta.url)));
const d = decode(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer);
const [cfg, cmd, ...a] = process.argv.slice(2);
const c: Config = { ...DEFAULTS, ...JSON.parse(cfg || '{}') };
const L = V.buildLevels(d, c), r = (x: number) => Math.round(x * 1000) / 1000;
if (cmd === 'levels') {
  for (let y = V.Y0; y <= V.Y1; y++) if (L.matches[y - V.Y0]) console.log(JSON.stringify({ y, matches: L.matches[y - V.Y0], avg: r(V.parAverage(L, y)), sr: r(V.parStrike(L, y)), econ: r(V.parEconomy(L, y)), bowlSR: r(V.parBowlSR(L, y)), balls: r(V.parBalls(L, y)), pool: L.pool[y - V.Y0].map((t) => d.teams[t]).join(',') }));
} else if (cmd === 'board') {
  board(d, L, a[0] as 'bat', a[1] as 'avg', undefined, a[3] ? Number(a[3]) : undefined).slice(0, Number(a[2] ?? 40)).forEach((x) => console.log(x.rank, d.players[x.pid].name, r(x.raw), `(${x.rawRank})`, r(x.lev), `${x.made}/${x.total}`, `${x.from}-${x.to}`));
} else {
  const find = (n: string) => {
    const p = d.players.filter((q) => q.name === n).sort((x, y) => (d.bAt[y.id + 1] - d.bAt[y.id]) - (d.bAt[x.id + 1] - d.bAt[x.id]))[0];
    if (!p) throw new Error(`no player ${n}`);
    return p.id;
  };
  const ids = a.map(find);
  const get = (n: string): Career => {
    const k = (cmd === 'bat' ? batCareer : bowlCareer)(d, L, find(n), { out: ids });
    if (!k) throw new Error(`${n} has no ${cmd} record here`);
    return k;
  };
  const cs = a.map(get);
  cs.forEach((k, i) => console.log(a[i], JSON.stringify({ raw: k.raw, era: k.era, lev: k.lev, edge: k.edge }, (_, v) => (typeof v === 'number' ? r(v) : v))));
  if (cs.length === 2) for (const m of cmd === 'bat' ? (['avg', 'sr'] as const) : (['avg', 'econ', 'sr'] as const)) console.log(m, JSON.stringify(verdict(cs[0], cs[1], L, m), (_, v) => (typeof v === 'number' ? r(v) : v)));
}
