/** Words. The brief, the audit trail and the findings are all written from the analysis, never by hand. */
import type { Case } from './model.ts';
import { answerOf, seedsOf } from './model.ts';
import { RULE_NAMES, type Analysis } from './analyse.ts';
import type { Check } from './checks.ts';
import { day, layerName, list, money, num, pct, withUnit } from './format.ts';

export const expertName = (c: Case, id: string): string => {
  const i = c.experts.findIndex((e) => e.id === id);
  return i < 0 ? 'Unknown' : c.hideNames ? `Panellist ${i + 1}` : c.experts[i].name;
};
export const expertRole = (c: Case, id: string): string => (c.hideNames ? '' : (c.experts.find((e) => e.id === id)?.role ?? ''));

/** Free text and old log entries can hold names typed before they were hidden. */
export const redact = (c: Case, text: string): string =>
  !c.hideNames ? text : c.experts.reduce((t, e, i) => (e.name.trim().length > 1 ? t.replaceAll(e.name, `Panellist ${i + 1}`) : t), text);

export interface Finding { title: string; body: string }

export const chosen = (c: Case, a: Analysis): number | null => c.decision.value ?? a.tail?.blend.cost ?? null;

export function findings(c: Case, a: Analysis): Finding[] {
  const out: Finding[] = [];
  const T = a.tail;
  if (T?.data && T.panel) {
    const up = T.panel.cost > T.data.cost;
    out.push({
      title: up ? 'The panel sees a heavier tail than the experience does' : 'The panel sees a lighter tail than the experience does',
      body: `Experience alone gives ${money(T.data.cost)} a year. The panel alone gives ${money(T.panel.cost)}. Together they give ${money(T.blend.cost)}. ${T.conflict! > 1.5 ? 'The gap is wide enough to ask why before averaging.' : 'The gap is within what either view allows for.'}`,
    });
  } else if (T?.panel) out.push({ title: 'There is no usable experience', body: `Fewer than three losses exceed the threshold, so ${money(T.blend.cost)} a year is almost entirely the panel’s view.` });
  else if (T) out.push({ title: 'This is an experience-only price', body: 'The panel has not answered both size questions, so no judgement is included.' });

  const used = a.pool.scores.filter((s) => a.pool.weights[s.id] > 0.005).sort((x, y) => a.pool.weights[y.id] - a.pool.weights[x.id]);
  if (c.experts.length > 1 && used.length) {
    if (a.pool.rule === 'equal') out.push({ title: 'Everyone on the panel counts the same', body: `All ${used.length} views carry equal weight. No track record is used.` });
    else {
      const dropped = c.experts.length - used.length;
      out.push({
        title: `${list(used.slice(0, 2).map((s) => expertName(c, s.id)))} carr${used.length === 1 ? 'ies' : 'y'} ${pct(used.slice(0, 2).reduce((s, x) => s + a.pool.weights[x.id], 0))} of the weight`,
        body: a.pool.rule === 'own'
          ? `You set these weights yourself.${c.rule.reason ? ` Your reason: ${redact(c, c.rule.reason)}` : ' No reason is recorded yet.'}`
          : `Weights come from ${seedsOf(c).length} questions with known answers.${dropped ? ` ${dropped} of ${c.experts.length} panellists carry no weight because their ranges missed too often.` : ''}`,
      });
    }
  }
  if (a.without.length && T) {
    const far = a.without.reduce((m, v) => (Math.abs(v.cost - T.blend.cost) > Math.abs(m.cost - T.blend.cost) ? v : m));
    const move = far.cost / T.blend.cost - 1;
    if (Math.abs(move) > 0.02) out.push({
      title: `Losing ${expertName(c, far.key)} would move the price most`,
      body: `Without them the figure becomes ${money(far.cost)}, ${pct(Math.abs(move))} ${move < 0 ? 'lower' : 'higher'}. That is how far one person’s view reaches.`,
    });
  }
  if (a.honesty && a.pool.rule !== 'equal') {
    const h = a.honesty;
    out.push(h.ratio <= 1
      ? { title: 'Weighting earns its place', body: `When each seed question was held back and forecast from the others, this pool’s error was ${pct(h.ratio)} of the plain average’s.` }
      : { title: 'Weighting has not earned its place here', body: `When each seed question was held back and forecast from the others, this pool’s error was ${pct(h.ratio)} of the plain average’s. Equal weights would be easier to defend.` });
  }
  return out;
}

export function headline(c: Case, a: Analysis): { lead: string; sub: string } {
  const T = a.tail;
  if (!T) return { lead: 'Not enough to price yet', sub: 'Add at least three losses above the threshold, or get the panel’s view of the 1-in-10 and 1-in-100 loss.' };
  const v = chosen(c, a)!;
  const share = 1 - T.dataShare;
  // a person's own figure has no model precision behind it, so say whose number is whose
  const own = c.decision.value !== null && Math.abs(v / T.blend.cost - 1) > 0.005;
  const pre = own ? `You signed ${money(v)}. The model says ${money(T.blend.cost)}. ` : '';
  const fig = own ? 'the model’s figure' : 'that figure';
  return {
    lead: `${money(v)} a year for ${layerName(c.tail.attach, c.tail.limit)}`,
    sub: pre + (T.panel
      ? T.widened
        ? 'The panel is less certain than the experience here, so its view widens the answer instead of narrowing it.'
        : `At this attachment, judgement supplies ${pct(share)} of the precision behind ${fig}. Experience supplies the other ${pct(T.dataShare)}.`
      : `${own ? 'The model’s figure' : 'This figure'} rests on experience alone.`),
  };
}

const table = (head: string[], rows: string[][]) =>
  [`| ${head.join(' | ')} |`, `|${head.map((_, i) => (i ? '---:' : '---')).join('|')}|`, ...rows.map((r) => `| ${r.map((x) => x.replaceAll('|', '\\|').replaceAll('\n', ' ')).join(' | ')} |`)].join('\n');

const decisionLine = (c: Case, a: Analysis): string => {
  if (c.decision.value === null || !a.tail) return 'No figure has been signed off. The blended figure is shown.';
  const gap = c.decision.value / a.tail.blend.cost - 1;
  return `Signed off at **${money(c.decision.value)}**${c.decision.by ? ` by ${c.decision.by}` : ''}${c.decision.at ? ` on ${day(c.decision.at)}` : ''}, ${Math.abs(gap) < 0.005 ? 'in line with' : `${pct(Math.abs(gap))} ${gap > 0 ? 'above' : 'below'}`} the blended figure of ${money(a.tail.blend.cost)}. Reason: ${redact(c, c.decision.reason) || 'none recorded'}`;
};

export function briefMarkdown(c: Case, a: Analysis): string {
  const h = headline(c, a);
  const T = a.tail;
  const s: string[] = [`# ${h.lead}`, h.sub, `**${c.title}.** ${c.synopsis}`];
  if (c.illustrative) s.push('*Worked example. The account, the panel and their answers are invented.*');
  s.push('## Decision', decisionLine(c, a));
  if (T) s.push('## Three views of the same layer', table(['View', 'Expected annual loss', '90% range', 'Rate on line'],
    ([['Experience only', T.data], ['Panel only', T.panel], ['Together', T.blend]] as const).filter(([, r]) => r).map(([n, r]) => [n, money(r!.cost), `${money(r!.lo)} to ${money(r!.hi)}`, pct(r!.cost / c.tail.limit, 1)])));
  s.push('## What to know', ...findings(c, a).map((f) => `**${f.title}.** ${f.body}`));
  s.push('## Not included', 'Loss development, trend, aggregate features, reinstatements, expenses, reinsurance and profit. Losses are taken as already developed and on-levelled.');
  return s.join('\n\n') + '\n';
}

export function auditMarkdown(c: Case, a: Analysis, checks: Check[], now = new Date()): string {
  const T = a.tail;
  const s: string[] = [`# Audit trail: ${c.title}`, `Produced by Plumbline on ${day(now.toISOString())}.${c.illustrative ? ' Worked example: account, panel and answers are invented.' : ''}`];
  s.push('## 1. Result', headline(c, a).lead + '. ' + headline(c, a).sub, decisionLine(c, a));
  s.push('## 2. Assumptions', table(['Input', 'Value'], [
    ['Threshold', money(c.tail.threshold)], ['Years of experience', num(c.tail.years)], ['Losses above threshold', String(T?.n ?? 0)],
    ['Layer', layerName(c.tail.attach, c.tail.limit)], ['Pooling rule', RULE_NAMES[c.rule.kind]],
    ...(c.rule.kind === 'own' ? [['Reason for own weights', redact(c, c.rule.reason) || 'none recorded']] : []),
    ['Calibration cut-off', a.pool.rule === 'performance' || a.pool.rule === 'item' ? num(a.pool.cutoff) : 'not used'], ['Overshoot', '10%'], ['Tail index range', '0 to 1.5'],
  ]));
  s.push('## 3. Panel scores', table(['Panellist', 'Below 5%', '5–50%', '50–95%', 'Above 95%', 'Calibration', 'Information', 'Weight'],
    a.pool.scores.map((x) => [expertName(c, x.id), ...x.counts.map(String), num(x.calibration), num(x.information), pct(a.pool.weights[x.id], 1)])));
  const targets = c.questions.filter((q) => a.pool.pooled[q.id] && q.kind === 'target');
  s.push('## 4. Target answers', ...targets.map((q) => `**${q.text}**\n\n` + table(['Panellist', '5%', '50%', '95%'], [
    ...c.experts.filter((e) => answerOf(c, e.id, q.id)).map((e) => [expertName(c, e.id), ...answerOf(c, e.id, q.id)!.map((v) => withUnit(v, q.unit))]),
    ['Pooled', ...a.pool.pooled[q.id].triple.map((v) => withUnit(v, q.unit))]])));
  if (T) s.push('## 5. Price under each choice', table(['Choice', 'Expected annual loss', '90% range'], [
    ...a.byRule.map((v) => [v.label, money(v.cost), `${money(v.lo)} to ${money(v.hi)}`]),
    ...a.without.map((v) => [`Without ${expertName(c, v.key)}`, money(v.cost), `${money(v.lo)} to ${money(v.hi)}`])]));
  s.push('## 6. Checks', table(['Check', 'First method', 'Second method or limit', 'Result'], checks.map((k) => [k.name, k.a, k.b, k.status])));
  for (const k of checks.filter((x) => x.note)) s.push(`- **${k.name}** ${k.note}`);
  s.push('## 7. Decisions and overrides', c.log.length ? table(['When', 'What changed', 'Why'], c.log.map((l) => [l.at.slice(0, 16).replace('T', ' ') + ' UTC', redact(c, l.what), redact(c, l.why) || '–'])) : 'None recorded.');
  s.push('## 8. Method', [
    '- Calibration `C = P(chi2_3 > 2 N I(s, p))`, `p = (0.05, 0.45, 0.45, 0.05)`. Cooke, *Experts in Uncertainty* (1991).',
    '- Information is relative to a uniform or log-uniform background over the intrinsic range.',
    '- Severity above the threshold is generalised Pareto. `xi = log10(d2/d1 - 1)`, `sigma = xi d1 / (10^xi - 1)`, where `d1` and `d2` are the 1-in-10 and 1-in-100 excesses.',
    '- Eliciting extreme quantiles instead of parameters follows Coles and Tawn, *Applied Statistics* 45(4), 1996.',
    '- Judgement’s share of precision is `1 - Var(ln cost | both) / Var(ln cost | experience)`.',
  ].join('\n'));
  return s.join('\n\n') + '\n';
}
