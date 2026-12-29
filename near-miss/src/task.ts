import { type Points, points } from './core/book.ts';
import { breaker } from './core/breaker.ts';
import { runChecks } from './core/checks.ts';
import type { Lead } from './core/lead.ts';
import type { Case } from './core/model.ts';
import { type Matrix, runStorms } from './core/run.ts';

export type Spec = Pick<Case, 'kind' | 'locs' | 'damage'>;
export type Task =
  | { t: 'run'; key: string; spec: Spec; idx: number[]; lead: Lead }
  | { t: 'break'; key: string; spec: Spec; idx: number[]; lead: Lead; target: number }
  | { t: 'check'; key: string; spec: Spec; x: Matrix; attach: number; limit: number; lead: Lead; draws: number };
let last: { key: string; p: Points } | null = null;
export function handle(k: Task): unknown {
  if (last?.key !== k.key) last = { key: k.key, p: points(k.spec) };
  const p = last.p;
  if (k.t === 'run') return { idx: k.idx, out: runStorms(p, k.idx, k.lead) };
  if (k.t === 'break') return k.idx.map((i) => breaker(p, i, k.target, k.lead));
  return runChecks(p, k.x, k.attach, k.limit, k.lead, k.draws);
}
