/** Everything that arrives from outside passes through here and is rebuilt field by field. Nothing is trusted. */
import type { Answers, Case, Expert, LedgerEntry, Question, RuleKind, TargetRole, Triple, Workspace } from './model.ts';
import { uid, validTriple } from './model.ts';

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_LOSSES = 20000;
const LIM = { experts: 60, questions: 200, text: 600, log: 2000, ledger: 5000, cases: 100 };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, max = LIM.text): string => (typeof x === 'string' ? x.slice(0, max) : '');
const fin = (x: unknown, d: number, lo = -Infinity, hi = Infinity): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
const arr = (x: unknown, max: number): unknown[] => (Array.isArray(x) ? x.slice(0, max) : []);
/** Ids become object keys, so only plain ones pass. */
const id = (x: unknown): string | null => (typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x) && !['__proto__', 'constructor', 'prototype'].includes(x) ? x : null);
const iso = (x: unknown): string => (typeof x === 'string' && x.length < 40 && !Number.isNaN(Date.parse(x)) ? x : '');

export class ImportError extends Error {}

function question(x: unknown): Question | null {
  if (!isObj(x)) return null;
  const k = id(x.id);
  const text = str(x.text);
  if (!k || !text) return null;
  const roles: TargetRole[] = ['freq', 'q90', 'q99', 'other'];
  const q: Question = { id: k, kind: x.kind === 'seed' ? 'seed' : 'target', text, unit: str(x.unit, 24), scale: x.scale === 'linear' ? 'linear' : 'log' };
  if (q.kind === 'target') q.role = roles.includes(x.role as TargetRole) ? (x.role as TargetRole) : 'other';
  if (q.kind === 'seed' && typeof x.truth === 'number' && Number.isFinite(x.truth) && (q.scale === 'linear' || x.truth > 0)) q.truth = x.truth;
  if (x.source) q.source = str(x.source);
  return q;
}

export function readCase(x: unknown): Case {
  if (!isObj(x)) throw new ImportError('This file does not hold a Plumbline case.');
  const seen = new Set<string>();
  const once = <T extends { id: string }>(v: T | null): v is T => !!v && !seen.has(v.id) && !!seen.add(v.id);
  const experts = arr(x.experts, LIM.experts).map((e): Expert | null => (isObj(e) && id(e.id) ? { id: id(e.id)!, name: str(e.name, 80) || 'Unnamed', role: str(e.role, 80) } : null)).filter(once);
  seen.clear();
  const roles = new Set<string>();
  const questions = arr(x.questions, LIM.questions).map(question).filter(once).filter((q) => {
    if (q.kind !== 'target' || q.role === 'other') return true;
    return !roles.has(q.role!) && !!roles.add(q.role!);
  });
  if (!questions.length && !experts.length && !isObj(x.tail)) throw new ImportError('This file does not hold a Plumbline case.');
  const answers: Answers = {};
  for (const e of experts) {
    const src = isObj(x.answers) && Object.hasOwn(x.answers, e.id) ? x.answers[e.id] : null;
    if (!isObj(src)) continue;
    answers[e.id] = {};
    for (const q of questions) {
      const a = Object.hasOwn(src, q.id) ? src[q.id] : null;
      if (!isObj(a)) continue;
      const r1 = validTriple(a.r1, q.scale) ? ([...a.r1] as Triple) : undefined;
      const r2 = validTriple(a.r2, q.scale) ? ([...a.r2] as Triple) : undefined;
      if (r1 || r2) answers[e.id][q.id] = { ...(r1 && { r1 }), ...(r2 && { r2 }) };
    }
  }
  const t = isObj(x.tail) ? x.tail : {};
  const threshold = fin(t.threshold, 5, 1e-6, 1e6);
  const r = isObj(x.rule) ? x.rule : {};
  const d = isObj(x.decision) ? x.decision : {};
  const kinds: RuleKind[] = ['equal', 'performance', 'item', 'own'];
  return {
    id: id(x.id) ?? uid('c'), title: str(x.title, 160) || 'Untitled case', synopsis: str(x.synopsis), illustrative: x.illustrative === true,
    lead: experts.some((e) => e.id === x.lead) ? (x.lead as string) : null, hideNames: x.hideNames === true, experts, questions, answers,
    rule: { kind: kinds.includes(r.kind as RuleKind) ? (r.kind as RuleKind) : 'equal', reason: str(r.reason), own: Object.fromEntries(experts.map((e) => [e.id, fin(isObj(r.own) ? r.own[e.id] : 0, 0, 0, 1e6)]).filter(([, w]) => w)) },
    tail: {
      threshold, years: fin(t.years, 10, 0.1, 1000), attach: Math.max(threshold, fin(t.attach, threshold * 5, 0, 1e7)), limit: fin(t.limit, threshold * 5, 1e-6, 1e7),
      losses: arr(t.losses, MAX_LOSSES).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0),
    },
    decision: { value: typeof d.value === 'number' && d.value >= 0 && Number.isFinite(d.value) ? d.value : null, reason: str(d.reason, 2000), by: str(d.by, 80), at: iso(d.at) },
    log: arr(x.log, LIM.log).filter(isObj).map((l) => ({ at: iso(l.at), what: str(l.what), why: str(l.why, 2000) })).filter((l) => l.at && l.what),
  };
}

export function readLedger(x: unknown): LedgerEntry[] {
  const seen = new Set<string>();
  return arr(x, LIM.ledger).map((e): LedgerEntry | null => {
    if (!isObj(e) || !id(e.id) || !str(e.claim) || seen.has(e.id as string)) return null;
    const scale = e.scale === 'linear' ? 'linear' : 'log';
    const base = { id: id(e.id)!, claim: str(e.claim), unit: str(e.unit, 24), scale, made: iso(e.made), due: iso(e.due), why: str(e.why, 2000), ...(e.illustrative === true && { illustrative: true }) } as const;
    const outcome = typeof e.outcome === 'number' && Number.isFinite(e.outcome) ? { outcome: e.outcome } : {};
    seen.add(base.id);
    if (e.kind === 'chance') return { ...base, kind: 'chance', chance: fin(e.chance, 50, 0, 100), ...('outcome' in outcome ? { outcome: outcome.outcome ? 1 : 0 } : {}) };
    return validTriple(e.range, scale) ? { ...base, kind: 'range', range: [...e.range] as Triple, ...outcome } : null;
  }).filter((e): e is LedgerEntry => !!e);
}

export function readWorkspace(x: unknown): Workspace {
  if (!isObj(x) || x.version !== 1 || !Array.isArray(x.cases)) throw new ImportError('This file is not a Plumbline backup.');
  const cases = arr(x.cases, LIM.cases).map(readCase);
  const ids = new Set<string>();
  for (const c of cases) { while (ids.has(c.id)) c.id = uid('c'); ids.add(c.id); }
  if (!cases.length) throw new ImportError('The backup holds no cases.');
  const practice: Workspace['practice'] = {};
  if (isObj(x.practice)) for (const [k, v] of Object.entries(x.practice)) if (id(k) && isObj(v) && validTriple(v.t)) practice[k] = { t: [...v.t] as Triple, at: iso(v.at) };
  return { version: 1, cases, active: cases.some((c) => c.id === x.active) ? (x.active as string) : cases[0].id, practice, ledger: readLedger(x.ledger) };
}

/** Numbers from pasted text or a CSV column. Accepts $, commas inside numbers, and k, m or bn suffixes; result in $m. */
export function parseLosses(text: string): { losses: number[]; skipped: string[] } {
  const losses: number[] = [];
  const skipped: string[] = [];
  const tokens = text.replace(/(\d),(?=\d{3}(\D|$))/g, '$1').split(/[\s,;|]+/).filter(Boolean);
  for (const tok of tokens) {
    if (losses.length >= MAX_LOSSES) break;
    const m = /^["']?\$?(\d*\.?\d+(?:e[+-]?\d+)?)(k|m|mm|mn|bn|b)?["']?$/i.exec(tok);
    if (!m) { skipped.push(tok.slice(0, 40)); continue; }
    const s = (m[2] ?? '').toLowerCase();
    let v = Number(m[1]);
    if (s === 'k') v /= 1000;
    else if (s.startsWith('b')) v *= 1000;
    else if (!s && v >= 10000) v /= 1e6; // whole dollars
    if (v > 0 && Number.isFinite(v)) losses.push(v);
    else skipped.push(tok.slice(0, 40));
  }
  return { losses, skipped };
}

/** RFC 4180 CSV. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\ufeff/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
/** Leading = + - @ would run as a formula if the CSV is opened in Excel. */
const safeCell = (v: string) => (/^[=+\-@\t]/.test(v) && Number.isNaN(Number(v)) ? "'" + v : v);
export const toCsv = (rows: (string | number)[][]): string =>
  rows.map((r) => r.map((c) => '"' + safeCell(String(c)).replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n';

export const answersTemplate = (c: Case): string => toCsv([
  ['panellist', 'question_id', 'round', 'low_5', 'middle_50', 'high_95', 'question', 'unit'],
  ...(c.experts.length ? c.experts : [{ id: '', name: 'Name', role: '' }]).flatMap((e) => c.questions.map((q) => {
    const a = c.answers[e.id]?.[q.id];
    const t = a?.r2 ?? a?.r1;
    return [e.name, q.id, a?.r2 ? 2 : 1, ...(t ?? ['', '', '']), q.text, q.unit];
  })),
]);

export interface AnswerImport { case: Case; accepted: number; rejected: string[]; added: string[] }

function put(c: Case, name: string, qid: string, round: number, t: unknown, out: AnswerImport, where: string): void {
  const q = c.questions.find((x) => x.id === qid);
  if (!q) { out.rejected.push(`${where}: no question called "${qid.slice(0, 40)}".`); return; }
  if (!validTriple(t, q.scale)) { out.rejected.push(`${where}: the three numbers must rise from low to high${q.scale === 'log' ? ' and be above zero' : ''}.`); return; }
  let e = c.experts.find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (!e) {
    if (c.experts.length >= LIM.experts) { out.rejected.push(`${where}: the panel is full.`); return; }
    e = { id: uid('e'), name: name.trim().slice(0, 80), role: '' };
    c.experts.push(e);
    out.added.push(e.name);
  }
  const slot = ((c.answers[e.id] ??= {})[qid] ??= {});
  if (round === 2 && q.kind === 'target') slot.r2 = t;
  else slot.r1 = t;
  out.accepted++;
}

export function importAnswersCsv(source: Case, text: string): AnswerImport {
  const c = structuredClone(source);
  const out: AnswerImport = { case: c, accepted: 0, rejected: [], added: [] };
  const rows = parseCsv(text);
  const h = (rows.shift() ?? []).map((x) => x.trim().toLowerCase());
  const k = ['panellist', 'question_id', 'low_5', 'middle_50', 'high_95'].map((n) => h.indexOf(n));
  if (k.some((i) => i < 0)) throw new ImportError('The first row must name these columns: panellist, question_id, low_5, middle_50, high_95.');
  const rk = h.indexOf('round');
  rows.slice(0, 20000).forEach((r, i) => {
    const cells = k.map((j) => (r[j] ?? '').trim());
    if (cells.slice(2).every((v) => !v)) return;
    const where = `Row ${i + 2}`;
    if (!cells[0]) { out.rejected.push(`${where}: no panellist name.`); return; }
    put(c, cells[0].replace(/^'/, ''), cells[1], rk >= 0 ? Number(r[rk]) : 1, cells.slice(2).map((v) => (v ? Number(v.replaceAll(',', '')) : NaN)), out, where);
  });
  return out;
}

export function importSheet(source: Case, x: unknown): AnswerImport {
  if (!isObj(x) || x.format !== 'plumbline-answers' || !isObj(x.answers)) throw new ImportError('This is not a Plumbline answer file.');
  if (x.caseId !== source.id) throw new ImportError('These answers belong to a different case.');
  const name = str(x.name, 80).trim();
  if (!name) throw new ImportError('The answer file has no name in it.');
  const c = structuredClone(source);
  const out: AnswerImport = { case: c, accepted: 0, rejected: [], added: [] };
  for (const [q, t] of Object.entries(x.answers).slice(0, LIM.questions)) put(c, name, q, x.round === 2 ? 2 : 1, t, out, name);
  return out;
}

/** What a panellist receives. Known answers, sources and other people’s views are left out on purpose. */
export const sheetPayload = (c: Case, round: 1 | 2) => ({
  format: 'plumbline-questions', caseId: c.id, title: c.title, round,
  questions: c.questions.filter((q) => round === 1 || q.kind === 'target').map((q) => ({ id: q.id, text: q.text, unit: q.unit, scale: q.scale })),
});
