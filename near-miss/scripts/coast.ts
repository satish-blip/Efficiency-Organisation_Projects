/** Prices every storm's siblings against the whole-coast property index, once, because it is too slow to do in the browser. Writes src/data/coast.json. */
import { writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { points } from '../src/core/book.ts';
import { LEADS } from '../src/core/lead.ts';
import { inPeriod, runStorms, weights } from '../src/core/run.ts';
const idx = inPeriod(1900);
if (!isMainThread) {
  const p = points({ kind: 'coast', locs: [], damage: 1 });
  parentPort!.on('message', ({ lead, i }) => { const r = runStorms(p, [idx[i]], lead, [1]); parentPort!.postMessage({ lead, i, g: r.gross[0], a: r.actual[0][0] }); });
} else {
  const N = Number(process.argv[2] ?? 4), leads = LEADS, jobs = leads.flatMap((lead) => idx.map((_, i) => ({ lead, i })));
  const out = Object.fromEntries(leads.map((l) => [l, new Uint8Array(idx.length * weights(l).length)])), actual = new Array(idx.length).fill(0);
  let next = 0, done = 0;
  const { STEP, FLOOR } = { STEP: 0.058, FLOOR: 1 };
  await new Promise<void>((ok) => { for (let k = 0; k < N; k++) { const w = new Worker(new URL(import.meta.url), { workerData: k }); const go = () => { if (next < jobs.length) w.postMessage(jobs[next++]); else w.terminate(); };
    w.on('message', ({ lead, i, g, a }) => { const m = g.length; g.forEach((x: number, b: number) => { out[lead][i * m + b] = x < FLOOR ? 0 : Math.min(255, 1 + Math.round(Math.log(x / FLOOR) / STEP)); }); actual[i] = Math.round(a * 10) / 10; if (++done % 200 === 0) console.log(done, '/', jobs.length); if (done === jobs.length) ok(); go(); }); go(); } });
  const packed = Object.fromEntries(leads.map((l) => [l, deflateRawSync(out[l], { level: 9 }).toString('base64')]));
  writeFileSync(new URL('../src/data/coast.json', import.meta.url), JSON.stringify({ step: STEP, floor: FLOOR, actual, packed }));
  console.log(Object.entries(packed).map(([l, s]) => `${l}: ${Math.round(s.length / 1024)} KB`).join(', '));
}
