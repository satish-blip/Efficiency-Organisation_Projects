/** The case as a workbook. Inputs are blue. Everything else is a formula that Excel recalculates. */
import type { Case, Question } from './model.ts';
import { answerOf, seedsOf } from './model.ts';
import { RULE_NAMES, priorFrom, type Analysis } from './analyse.ts';
import { BINS, bounds, information, panelOf, toT } from './cooke.ts';
import { frequencyPosterior, gridPosterior, layerSeverity, severityPosterior } from './tail.ts';
import { ref, workbook, type Cell, type Sheet } from './xlsx.ts';
import { expertName, redact } from './brief.ts';
import { layerName } from './format.ts';

const GRID = 40;
const FREQ = 60;
const f = (formula: string, v: number | string, s?: 'num' | 'pct' | 'int' | 'key'): Cell => ({ f: formula, v, s });
const inp = (v: number | string): Cell => ({ v, s: 'input' });
const head = (...xs: string[]): Cell[] => xs.map((v) => ({ v, s: 'head' as const }));
const T = (q: Question, x: string) => (q.scale === 'log' ? `LN(${x})` : x);

export interface ExcelBuild { bytes: Uint8Array<ArrayBuffer>; cost: number | null }

export function caseWorkbook(c: Case, a: Analysis, cache = true): ExcelBuild {
  const ids = c.experts.map((e) => e.id);
  /** Numbered, so that two people with one name stay separate in COUNTIFS. */
  const label = (e: string) => `${ids.indexOf(e) + 1}. ${expertName(c, e).replace(/[*?~]/g, '')}`;
  const panel = panelOf(ids, c.questions, c.answers);
  const seeds = seedsOf(c);
  const rule = a.pool.rule;
  const sheets: Sheet[] = [];

  /* ---- Seeds: one row per expert and question ---- */
  const S: Cell[][] = [[{ v: 'Seed questions', s: 'title' }], [{ v: 'Blue cells are inputs. Bins count where the known answer fell. Information follows Cooke (1991), with 10% overshoot.', s: 'note' }], [],
    head('Panellist', 'Question', 'Scale', '5%', '50%', '95%', 'Known answer', 'Low bound', 'High bound', 'Bin', 'Information')];
  const at: Record<string, number[]> = Object.fromEntries(ids.map((e) => [e, []]));
  for (const q of seeds) {
    const answered = ids.filter((e) => answerOf(c, e, q.id));
    const first = S.length;
    const b = bounds(panel, q);
    for (const e of answered) {
      const r = S.length;
      const t = answerOf(c, e, q.id)!;
      const R = (k: number) => ref(r, k);
      const lo = `MIN(${ref(first, 3, true)}:${ref(first + answered.length - 1, 3, true)},${R(6)})`;
      const hi = `MAX(${ref(first, 5, true)}:${ref(first + answered.length - 1, 5, true)},${R(6)})`;
      const L = T(q, lo), H = T(q, hi);
      const x = q.truth!;
      const bin = x <= t[0] ? 1 : x <= t[1] ? 2 : x <= t[2] ? 3 : 4;
      at[e].push(r);
      S.push([label(e), q.text, q.scale, inp(t[0]), inp(t[1]), inp(t[2]), inp(x),
        f(`${L}-0.1*(${H}-${L})`, b![0], 'num'), f(`${H}+0.1*(${H}-${L})`, b![1], 'num'),
        f(`IF(${R(6)}<=${R(3)},1,IF(${R(6)}<=${R(4)},2,IF(${R(6)}<=${R(5)},3,4)))`, bin, 'int'),
        f(`LN(${R(8)}-${R(7)})+0.05*LN(0.05/(${T(q, R(3))}-${R(7)}))+0.45*LN(0.45/(${T(q, R(4))}-${T(q, R(3))}))+0.45*LN(0.45/(${T(q, R(5))}-${T(q, R(4))}))+0.05*LN(0.05/(${R(8)}-${T(q, R(5))}))`, information(q, t, b!), 'num')]);
    }
  }
  const lastSeed = Math.max(S.length, 5);

  /* ---- Scores ---- */
  const K: Cell[][] = [[{ v: 'Panel scores and weights', s: 'title' }], [{ v: 'The cut-off is the value the app found by search. Change it to see the weights move.', s: 'note' }],
    ['Pooling rule', RULE_NAMES[c.rule.kind]], ['Calibration cut-off', inp(a.pool.cutoff)], [],
    head('Panellist', 'Below 5%', '5–50%', '50–95%', 'Above 95%', 'Questions', 'Relative information', 'Calibration', 'Mean information', 'Own weight', 'Raw weight', 'Weight')];
  const k0 = K.length;
  const kn = k0 + ids.length - 1;
  const own = ids.map((e) => Math.max(0, c.rule.own[e] ?? 0));
  const raw = a.pool.scores.map((s, i) => (rule === 'equal' ? 1 : rule === 'own' ? own[i] : s.n && s.calibration >= a.pool.cutoff ? s.combined : 0));
  const rawSum = raw.reduce((x, y) => x + y, 0) || 1;
  a.pool.scores.forEach((s, i) => {
    const r = K.length;
    const nm = `Seeds!$A$5:$A$${lastSeed}`;
    const g = (k: number) => ref(r, k);
    const kl = BINS.reduce((acc, p, j) => acc + (s.counts[j] ? (s.counts[j] / s.n) * Math.log(s.counts[j] / s.n / p) : 0), 0);
    const pass = `AND(${g(5)}>0,${g(7)}>=$B$4-1E-12)`;
    const w = rule === 'equal' ? '1' : rule === 'own' ? g(9) : `IF(${pass},${g(7)}*${g(8)},0)`;
    K.push([label(s.id), ...s.counts.map((v, j) => f(`COUNTIFS(${nm},${g(0)},Seeds!$J$5:$J$${lastSeed},${j + 1})`, v, 'int')),
      f(`SUM(${g(1)}:${g(4)})`, s.n, 'int'),
      f(`IF(${g(5)}=0,0,${[1, 2, 3, 4].map((j, m) => `IF(${g(j)}=0,0,${g(j)}/${g(5)}*LN(${g(j)}/${g(5)}/${BINS[m]}))`).join('+')})`, kl, 'num'),
      f(`IF(${g(5)}=0,0,CHIDIST(2*${g(5)}*MAX(${g(6)},0),3))`, s.n ? s.calibration : 0, 'num'),
      f(`IF(${g(5)}=0,0,SUMIFS(Seeds!$K$5:$K$${lastSeed},${nm},${g(0)})/${g(5)})`, s.n ? s.information : 0, 'num'),
      inp(own[i]), f(w, raw[i], 'num'),
      f(`IF(SUM(${ref(k0, 10, true)}:${ref(kn, 10, true)})=0,1/${ids.length},${g(10)}/SUM(${ref(k0, 10, true)}:${ref(kn, 10, true)}))`, raw.some((v) => v > 0) ? raw[i] / rawSum : 1 / ids.length, 'pct')]);
  });

  /* ---- Pool: exact mixture CDF for each target ---- */
  const P: Cell[][] = [[{ v: 'Pooled answers', s: 'title' }], [{ v: 'Each view is a piecewise-uniform density on the working scale. The mixture is therefore exact at its breakpoints.', s: 'note' }], []];
  const pooledAt: Record<string, number> = {};
  for (const q of c.questions.filter((x) => x.kind === 'target' && a.pool.pooled[x.id])) {
    const who = ids.filter((e) => answerOf(c, e, q.id));
    const b = bounds(panel, q)!;
    const res = a.pool.pooled[q.id];
    P.push([{ v: q.text, s: 'key' }]);
    P.push(head('Panellist', '5%', '50%', '95%', 'Working 5%', 'Working 50%', 'Working 95%', 'Weight', 'Share'));
    const r0 = P.length;
    const rn = r0 + who.length - 1;
    const weights = who.map((e) => {
      const i = ids.indexOf(e);
      return rule === 'item' ? (raw[i] > 0 ? a.pool.scores[i].calibration * information(q, answerOf(c, e, q.id)!, b) : 0) : raw[i];
    });
    const W = weights.reduce((x, y) => x + y, 0);
    const bl = ref(rn + 1, 4, true), bh = ref(rn + 1, 6, true);
    who.forEach((e, j) => {
      const r = P.length;
      const t = answerOf(c, e, q.id)!;
      const g = (k: number) => ref(r, k);
      const kr = k0 + ids.indexOf(e);
      const w = rule === 'item'
        ? `IF(Scores!${ref(kr, 10)}>0,Scores!${ref(kr, 7)}*(LN(${bh}-${bl})+0.05*LN(0.05/(${g(4)}-${bl}))+0.45*LN(0.45/(${g(5)}-${g(4)}))+0.45*LN(0.45/(${g(6)}-${g(5)}))+0.05*LN(0.05/(${bh}-${g(6)}))),0)`
        : `Scores!${ref(kr, 10)}`;
      const sumW = `SUM(${ref(r0, 7, true)}:${ref(rn, 7, true)})`;
      P.push([label(e), inp(t[0]), inp(t[1]), inp(t[2]), ...[1, 2, 3].map((k) => f(T(q, g(k)), toT(q, t[k - 1]), 'num')),
        f(w, weights[j], 'num'), f(`IF(${sumW}=0,1/${who.length},${g(7)}/${sumW})`, W > 0 ? weights[j] / W : 1 / who.length, 'pct')]);
    });
    const lo = `MIN(${ref(r0, 4)}:${ref(rn, 4)})`, hi = `MAX(${ref(r0, 6)}:${ref(rn, 6)})`;
    P.push(['Range, with 10% overshoot', null, null, null, f(`${lo}-0.1*(${hi}-${lo})`, b[0], 'num'), null, f(`${hi}+0.1*(${hi}-${lo})`, b[1], 'num')]);
    P.push(head('Breakpoint', 'Working value', 'Mixture CDF'));
    const m = who.length * 3 + 2;
    const d0 = P.length;
    const pts = who.flatMap((e) => answerOf(c, e, q.id)!.map((v) => toT(q, v))).sort((x, y) => x - y);
    const xs = [b[0], ...pts, b[1]];
    const cdfAt = (x: number) => {
      let k = 0;
      while (k < res.xs.length - 1 && res.xs[k + 1] <= x) k++;
      if (k === res.xs.length - 1) return res.cdf[k];
      return res.cdf[k] + ((x - res.xs[k]) / (res.xs[k + 1] - res.xs[k])) * (res.cdf[k + 1] - res.cdf[k]);
    };
    for (let i = 0; i < m; i++) {
      const r = P.length;
      const x = ref(r, 1);
      const val = i === 0 ? bl : i === m - 1 ? bh : `SMALL(${ref(r0, 4, true)}:${ref(rn, 6, true)},${i})`;
      const parts = who.map((_, j) => {
        const g = (k: number) => ref(r0 + j, k, true);
        return `${g(8)}*IF(${x}<=${g(4)},0.05*(${x}-${bl})/(${g(4)}-${bl}),IF(${x}<=${g(5)},0.05+0.45*(${x}-${g(4)})/(${g(5)}-${g(4)}),IF(${x}<=${g(6)},0.5+0.45*(${x}-${g(5)})/(${g(6)}-${g(5)}),0.95+0.05*(${x}-${g(6)})/(${bh}-${g(6)}))))`;
      });
      P.push([i + 1, f(val, xs[i], 'num'), f(parts.join('+'), cdfAt(xs[i]), 'num')]);
    }
    const X = `${ref(d0, 1, true)}:${ref(d0 + m - 1, 1, true)}`, C = `${ref(d0, 2, true)}:${ref(d0 + m - 1, 2, true)}`;
    P.push(head('Pooled', '5%', '50%', '95%'));
    pooledAt[q.id] = P.length;
    P.push(['Answer', ...[0.05, 0.5, 0.95].map((p, j) => {
      const k = `MATCH(${p},${C},1)`;
      const inner = `INDEX(${X},${k})+(${p}-INDEX(${C},${k}))/(INDEX(${C},${k}+1)-INDEX(${C},${k}))*(INDEX(${X},${k}+1)-INDEX(${X},${k}))`;
      return f(q.scale === 'log' ? `EXP(${inner})` : inner, res.triple[j], 'key');
    })], []);
  }

  /* ---- Tail ---- */
  let cost: number | null = null;
  const prior = priorFrom(c, a.pool);
  const byRole = (r: string) => c.questions.find((q) => q.role === r && pooledAt[q.id] !== undefined);
  if (a.tail && prior) {
    const t = c.tail;
    const ys = t.losses.filter((x) => x > t.threshold);
    const ex = ys.map((x) => x - t.threshold);
    const spec = { ...severityPosterior(ex, prior, 40).spec, n: GRID };
    const g = gridPosterior(spec, ex, prior);
    const fq = frequencyPosterior(ex.length, t.years, prior.freq, true);
    const f0 = Math.log(fq.l[0]), f1 = Math.log(fq.l[fq.l.length - 1]);
    const D: Cell[][] = [[{ v: 'Tail model', s: 'title' }], [{ v: `Blended price of ${layerName(t.attach, t.limit)}, integrated on a coarser grid than the app uses. Expect agreement within about 1%.`, s: 'note' }], [],
      ['Threshold u, $m', inp(t.threshold)], ['Years', inp(t.years)], ['Layer attaches at, $m', inp(t.attach)], ['Layer limit, $m', inp(t.limit)],
      ['Losses above u', f(`COUNT(H5:H${4 + Math.max(ys.length, 1)})`, ys.length, 'int')], [],
      head('Panel view as a lognormal', 'Mean of logs', 'Sd of logs')];
    const lineFor = (label: string, id: string | undefined, p: { mu: number; sd: number } | null, off: string) => {
      if (!id || !p) return D.push([label, 'not elicited', null]);
      const r = pooledAt[id];
      const z = (k: number) => `LN(Pool!${ref(r, k)}${off})`;
      return D.push([label, f(`(${z(1)}+${z(2)}+${z(3)})/3`, p.mu, 'num'), f(`(${z(3)}-${z(1)})/(2*NORMSINV(0.95))`, p.sd, 'num')]);
    };
    lineFor('1-in-10 loss, less u', byRole('q90')?.id, prior.q90, '-$B$4');
    lineFor('1-in-100 loss, less u', byRole('q99')?.id, prior.q99, '-$B$4');
    lineFor('Annual frequency', byRole('freq')?.id, prior.freq, '');
    D.push([]);
    const sevs = Array.from(g.sigma, (s, k) => layerSeverity(t.attach - t.threshold, t.attach - t.threshold + t.limit, s, g.xi[k]));
    const meanSev = sevs.reduce((s, v, k) => s + v * g.w[k], 0);
    // frequency grid values in the workbook's own spacing
    const fl = Array.from({ length: FREQ }, (_, i) => Math.exp(f0 + ((i + 0.5) / FREQ) * (f1 - f0)));
    const fw = fl.map((l) => (prior.freq ? -0.5 * ((Math.log(l) - prior.freq.mu) / prior.freq.sd) ** 2 : 0.5 * Math.log(l)) + ex.length * Math.log(l) - l * t.years);
    const ft = Math.max(...fw);
    const fe = fw.map((x) => Math.exp(x - ft));
    const meanF = fl.reduce((s, l, i) => s + l * fe[i], 0) / fe.reduce((s, x) => s + x, 0);
    cost = meanSev * meanF;
    const G = `Severity!$H$5:$H$${4 + GRID * GRID}`;
    D.push(['Loss to layer per large loss, $m', f(`SUMPRODUCT(${G},Severity!$G$5:$G$${4 + GRID * GRID})/SUM(${G})`, meanSev, 'num')]);
    D.push(['Large losses a year', f(`SUMPRODUCT(Frequency!$C$5:$C$${4 + FREQ},Frequency!$A$5:$A$${4 + FREQ})/SUM(Frequency!$C$5:$C$${4 + FREQ})`, meanF, 'num')]);
    D.push(['Expected annual loss, $m', f('B15*B16', cost, 'key')]);
    D.push(['Rate on line', f('B17/B7', cost / t.limit, 'pct')]);
    D.push(['Same figure in the app, $m', a.tail.blend.cost]);
    D.push(['Difference', f('B17/B19-1', cost / a.tail.blend.cost - 1, 'pct')]);
    if (c.decision.value !== null) D.push(['Signed off, $m', inp(c.decision.value)], ['Reason', redact(c, c.decision.reason)]);
    D[3][7] = { v: 'Losses above u, $m', s: 'head' };
    ys.forEach((y, i) => { const row = (D[4 + i] ??= []); while (row.length < 7) row.push(null); row[7] = inp(y); });
    for (const row of D) for (let k = 0; k < row.length; k++) row[k] ??= null;

    const V: Cell[][] = [[{ v: 'Severity posterior', s: 'title' }], [{ v: 'a is the log of the 1-in-10 excess. The prior includes the change of variables.', s: 'note' }], [], head('a', 'Tail index ξ', 'Scale σ', 'Log prior', 'Log likelihood', 'Log posterior', 'Loss to layer', 'Weight')];
    const Y = `Tail!$H$5:$H$${4 + Math.max(ys.length, 1)}`;
    let top = -Infinity;
    const lp: number[] = [], ll: number[] = [];
    for (let k = 0; k < g.a.length; k++) {
      const aa = g.a[k], xi = g.xi[k], s = g.sigma[k];
      const bb = aa + Math.log(10 ** xi + 1);
      lp[k] = -0.5 * (((aa - prior.q90.mu) / prior.q90.sd) ** 2 + ((bb - prior.q99.mu) / prior.q99.sd) ** 2) + aa - bb + xi * Math.LN10;
      ll[k] = -ex.length * Math.log(s) - (1 + 1 / xi) * ex.reduce((q, y) => q + Math.log(1 + (xi * y) / s), 0);
      top = Math.max(top, lp[k] + ll[k]);
    }
    for (let k = 0; k < g.a.length; k++) {
      const n = k + 5;
      V.push([g.a[k], g.xi[k], f(`B${n}*EXP(A${n})/(10^B${n}-1)`, g.sigma[k], 'num'),
        f(`-0.5*(((A${n}-Tail!$B$11)/Tail!$C$11)^2+((A${n}+LN(10^B${n}+1)-Tail!$B$12)/Tail!$C$12)^2)-LN(10^B${n}+1)+B${n}*LN(10)`, lp[k], 'num'),
        f(ex.length ? `-Tail!$B$8*LN(C${n})-(1+1/B${n})*SUMPRODUCT(LN(1+B${n}*(${Y}-Tail!$B$4)/C${n}))` : '0', ex.length ? ll[k] : 0, 'num'),
        f(`D${n}+E${n}`, lp[k] + (ex.length ? ll[k] : 0), 'num'),
        f(`C${n}/(1-B${n})*((1+B${n}*(Tail!$B$6-Tail!$B$4)/C${n})^(1-1/B${n})-(1+B${n}*(Tail!$B$6+Tail!$B$7-Tail!$B$4)/C${n})^(1-1/B${n}))`, sevs[k], 'num'),
        f(`EXP(F${n}-MAX($F$5:$F$${4 + GRID * GRID}))`, Math.exp(lp[k] + (ex.length ? ll[k] : 0) - top), 'num')]);
    }
    const F: Cell[][] = [[{ v: 'Frequency posterior', s: 'title' }], [{ v: prior.freq ? 'Poisson count with the panel’s lognormal view.' : 'Poisson count with the Jeffreys prior, because the panel gave no view.', s: 'note' }], [], head('Losses a year', 'Log posterior', 'Weight')];
    fl.forEach((l, i) => {
      const n = i + 5;
      F.push([l, f(`${prior.freq ? `-0.5*((LN(A${n})-Tail!$B$13)/Tail!$C$13)^2` : `0.5*LN(A${n})`}+Tail!$B$8*LN(A${n})-A${n}*Tail!$B$5`, fw[i], 'num'), f(`EXP(B${n}-MAX($B$5:$B$${4 + FREQ}))`, fe[i], 'num')]);
    });
    sheets.push({ name: 'Tail', widths: [34, 16, 14, 4, 4, 4, 4, 20], rows: D }, { name: 'Severity', widths: [12, 12, 12, 14, 14, 14, 14, 14], rows: V }, { name: 'Frequency', widths: [16, 16, 16], rows: F });
  }

  const logRows: Cell[][] = [[{ v: 'Decisions and overrides', s: 'title' }], [], head('When', 'What changed', 'Why'), ...c.log.map((l): Cell[] => [l.at, redact(c, l.what), redact(c, l.why)])];
  const readme: Cell[][] = [[{ v: c.title, s: 'title' }], [c.synopsis], [c.illustrative ? 'Worked example. The account, the panel and their answers are invented.' : ''], [],
    ['Every total here is a live formula. Change a blue cell and the workbook recalculates.'], ['Two things are fixed by the app and marked as inputs: the calibration cut-off, which it finds by search, and the grid positions.'],
    ['Order of calculation: Seeds, Scores, Pool, Tail (which reads Severity and Frequency).']];
  return {
    cost,
    bytes: workbook([
      { name: 'Read me', widths: [110], rows: readme },
      { name: 'Seeds', widths: [22, 60, 8, 10, 10, 10, 14, 12, 12, 8, 13], rows: S },
      { name: 'Scores', widths: [26, 10, 10, 10, 10, 11, 14, 12, 14, 12, 12, 10], rows: K },
      { name: 'Pool', widths: [30, 14, 14, 14, 14, 14, 14, 12, 10], rows: P },
      ...sheets,
      { name: 'Log', widths: [24, 60, 60], rows: logRows },
    ], cache),
  };
}
