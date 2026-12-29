/** Joins the panel to the tail model. This is the only place where the two meet. */
import type { Case, Question, RuleKind } from './model.ts';
import { answerOf, seedsOf, targetByRole } from './model.ts';
import { honestyTest, panelOf, runPool, type HonestyTest, type PoolResult } from './cooke.ts';
import { analyseTail, fitLogNormal, type PanelPrior, type TailResult } from './tail.ts';

export const poolCase = (c: Case, rule: RuleKind = c.rule.kind, without?: string): PoolResult =>
  runPool(
    panelOf(c.experts.map((e) => e.id).filter((e) => e !== without), c.questions, c.answers),
    seedsOf(c), rule, c.rule.own,
  );

export function priorFrom(c: Case, pool: PoolResult): PanelPrior | null {
  const at = (q?: Question) => (q ? pool.pooled[q.id]?.triple : undefined);
  const q90 = at(targetByRole(c, 'q90'));
  const q99 = at(targetByRole(c, 'q99'));
  const freq = at(targetByRole(c, 'freq'));
  if (!q90 || !q99) return null;
  const u = c.tail.threshold;
  return { q90: fitLogNormal(q90, u), q99: fitLogNormal(q99, u), freq: freq ? fitLogNormal(freq) : null };
}

export interface Variant { key: string; label: string; cost: number; lo: number; hi: number }
export interface Analysis {
  pool: PoolResult;
  honesty: HonestyTest | null;
  tail: TailResult | null;
  /** The blended cost under each pooling rule. */
  byRule: Variant[];
  /** The blended cost with one person left out. */
  without: Variant[];
}

export const RULE_NAMES: Record<RuleKind, string> = {
  equal: 'Everyone equally',
  performance: 'By track record',
  item: 'By track record, question by question',
  own: 'My own weights',
};

export function analyse(c: Case, detail = true): Analysis {
  const pool = poolCase(c);
  const tail = analyseTail(c.tail, priorFrom(c, pool), detail);
  const variant = (key: string, label: string, p: PoolResult): Variant | null => {
    const r = analyseTail(c.tail, priorFrom(c, p), false, 70);
    return r ? { key, label, cost: r.blend.cost, lo: r.blend.lo, hi: r.blend.hi } : null;
  };
  const keep = (v: Variant | null): v is Variant => !!v;
  const byRule: Variant[] = [];
  const without: Variant[] = [];
  if (detail && c.experts.length) {
    const rules: RuleKind[] = ['equal', 'performance', 'item'];
    if (Object.values(c.rule.own).some((w) => w > 0)) rules.push('own');
    byRule.push(...rules.map((r) => variant(r, RULE_NAMES[r], poolCase(c, r))).filter(keep));
    if (c.experts.length > 2)
      without.push(...c.experts.map((e) => variant(e.id, e.id, poolCase(c, c.rule.kind, e.id))).filter(keep));
  }
  const panel = panelOf(c.experts.map((e) => e.id), c.questions, c.answers);
  return { pool, honesty: detail ? honestyTest(panel, seedsOf(c), c.rule.kind, c.rule.own) : null, tail, byRule, without };
}

export interface RoomMove { expert: string; before: number; after: number; towardLead: number | null }
export interface RoomReading { q: Question; moves: RoomMove[]; lead: number | null; spreadBefore: number; spreadAfter: number; followed: number; moved: number }

/** Did the second round move people toward the most senior voice? Measured on medians, working scale. */
export function readRoom(c: Case): RoomReading[] {
  const out: RoomReading[] = [];
  for (const q of c.questions.filter((x) => x.kind === 'target')) {
    const rows = c.experts
      .map((e) => ({ e: e.id, a: c.answers[e.id]?.[q.id] }))
      .filter((r) => r.a?.r1 && r.a?.r2);
    if (rows.length < 2) continue;
    const lead = c.lead ? answerOf(c, c.lead, q.id) : undefined;
    const leadFirst = c.lead ? c.answers[c.lead]?.[q.id]?.r1?.[1] : undefined;
    const moves = rows.map(({ e, a }) => {
      const before = a!.r1![1];
      const after = a!.r2![1];
      const gap = leadFirst && e !== c.lead ? Math.log(leadFirst / before) : 0;
      return { expert: e, before, after, towardLead: Math.abs(gap) > 0.01 ? Math.log(after / before) / gap : null };
    });
    const spread = (xs: number[]) => Math.max(...xs) / Math.min(...xs);
    const others = moves.filter((m) => m.towardLead !== null);
    out.push({
      q, moves, lead: lead?.[1] ?? null,
      spreadBefore: spread(moves.map((m) => m.before)), spreadAfter: spread(moves.map((m) => m.after)),
      followed: others.filter((m) => m.towardLead! > 0.05).length, moved: others.length,
    });
  }
  return out;
}
