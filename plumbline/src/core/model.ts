export type Triple = [number, number, number];
export type Scale = 'log' | 'linear';
export type TargetRole = 'freq' | 'q90' | 'q99' | 'other';
export type RuleKind = 'equal' | 'performance' | 'item' | 'own';

export interface Expert { id: string; name: string; role: string }
export interface Question {
  id: string;
  kind: 'seed' | 'target';
  role?: TargetRole;
  text: string;
  unit: string;
  scale: Scale;
  truth?: number;
  source?: string;
}
export interface Answer { r1?: Triple; r2?: Triple }
export type Answers = Record<string, Record<string, Answer>>;
export interface LogItem { at: string; what: string; why: string }
export interface Rule {
  kind: RuleKind;
  /** Raw weights by expert, used only by the 'own' rule. */
  own: Record<string, number>;
  reason: string;
}
export interface TailInput {
  threshold: number;
  years: number;
  losses: number[];
  attach: number;
  limit: number;
}
export interface Decision { value: number | null; reason: string; by: string; at: string }
export interface Case {
  id: string;
  title: string;
  synopsis: string;
  illustrative: boolean;
  lead: string | null;
  hideNames: boolean;
  experts: Expert[];
  questions: Question[];
  answers: Answers;
  rule: Rule;
  tail: TailInput;
  decision: Decision;
  log: LogItem[];
}
export interface LedgerEntry {
  id: string;
  kind: 'range' | 'chance';
  claim: string;
  unit: string;
  scale: Scale;
  range?: Triple;
  chance?: number;
  made: string;
  due: string;
  why: string;
  outcome?: number;
  illustrative?: boolean;
}
export interface Workspace {
  version: 1;
  cases: Case[];
  active: string;
  practice: Record<string, { t: Triple; at: string }>;
  ledger: LedgerEntry[];
}

export const uid = (p = 'x'): string => p + Math.random().toString(36).slice(2, 9);

export function validTriple(t: unknown, scale: Scale = 'linear'): t is Triple {
  return (
    Array.isArray(t) && t.length === 3 && t.every((v) => typeof v === 'number' && Number.isFinite(v)) &&
    t[0] < t[1] && t[1] < t[2] && (scale === 'linear' || t[0] > 0)
  );
}
export const answerOf = (c: Case, expert: string, q: string): Triple | undefined => {
  const a = c.answers[expert]?.[q];
  return a?.r2 ?? a?.r1;
};
export const seedsOf = (c: Case): Question[] =>
  c.questions.filter((q) => q.kind === 'seed' && q.truth !== undefined && Number.isFinite(q.truth));
export const targetsOf = (c: Case): Question[] => c.questions.filter((q) => q.kind === 'target');
export const targetByRole = (c: Case, role: TargetRole): Question | undefined =>
  c.questions.find((q) => q.kind === 'target' && q.role === role);
