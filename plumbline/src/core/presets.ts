import type { Answers, Case, LedgerEntry, Question, Triple, Workspace } from './model.ts';
import { BANK } from './bank.ts';
import { SEED_ANSWERS } from './preset-answers.ts';

const fact = (id: string): Question => {
  const b = BANK.find((x) => x.id === id)!;
  return { id, kind: 'seed', text: b.text, unit: b.unit, scale: b.scale, truth: b.truth, source: b.because };
};
const book = (id: string, text: string, unit: string, truth: number): Question => ({
  id, kind: 'seed', text, unit, scale: 'log', truth, source: 'Illustrative book figure, invented for this example.',
});

/** Seed answers for a case, ready for the target answers to be added. */
function seedAnswers(id: string): Answers {
  return Object.fromEntries(Object.entries(SEED_ANSWERS[id] ?? {}).map(([e, a]) => [e, Object.fromEntries(Object.entries(a).map(([q, r1]) => [q, { r1 }]))]));
}
const two = (a: Answers, e: string, q: string, r1: Triple, r2: Triple) => { (a[e] ??= {})[q] = { r1, r2 }; };

/* ------------------------------------------------------------------ Gulf property */
const gQ = ['c01', 'c02', 'c03', 'c04', 'c05', 'c06', 'c07', 'c08', 'c09', 'c10', 'c13', 'c16'];
const gulfAnswers = seedAnswers('gulf');
two(gulfAnswers, 'e1', 'freq', [1.4, 1.7, 2.1], [1.4, 1.7, 2.1]);
two(gulfAnswers, 'e2', 'freq', [0.9, 1.8, 3.2], [1.0, 1.8, 3.0]);
two(gulfAnswers, 'e3', 'freq', [1.3, 2.0, 3.0], [1.3, 1.9, 2.8]);
two(gulfAnswers, 'e4', 'freq', [0.8, 1.2, 1.7], [0.9, 1.4, 2.0]);
two(gulfAnswers, 'e5', 'freq', [1.8, 2.6, 3.8], [1.6, 2.3, 3.4]);
two(gulfAnswers, 'e6', 'freq', [0.4, 1.6, 6.0], [0.6, 1.7, 4.5]);
two(gulfAnswers, 'e1', 'q90', [24, 28, 33], [24, 28, 33]);
two(gulfAnswers, 'e2', 'q90', [18, 34, 62], [19, 32, 56]);
two(gulfAnswers, 'e3', 'q90', [22, 36, 55], [22, 34, 52]);
two(gulfAnswers, 'e4', 'q90', [15, 20, 28], [18, 25, 34]);
two(gulfAnswers, 'e5', 'q90', [32, 46, 68], [29, 40, 60]);
two(gulfAnswers, 'e6', 'q90', [10, 32, 100], [14, 31, 80]);
two(gulfAnswers, 'e1', 'q99', [85, 100, 120], [85, 100, 120]);
two(gulfAnswers, 'e2', 'q99', [60, 140, 330], [65, 130, 280]);
two(gulfAnswers, 'e3', 'q99', [80, 150, 280], [80, 145, 260]);
two(gulfAnswers, 'e4', 'q99', [45, 65, 95], [60, 85, 120]);
two(gulfAnswers, 'e5', 'q99', [140, 230, 380], [120, 190, 320]);
two(gulfAnswers, 'e6', 'q99', [35, 120, 450], [50, 115, 350]);

export const gulf: Case = {
  id: 'gulf',
  title: 'Gulf Coast property, $50m excess $50m',
  synopsis: 'A petrochemical and commercial property account with 12 years of on-levelled losses above $5m. Only one has come near the layer.',
  illustrative: true,
  lead: 'e1',
  hideNames: false,
  experts: [
    { id: 'e1', name: 'M. Varga', role: 'Lead underwriter' },
    { id: 'e2', name: 'R. Okafor', role: 'Cat modeller' },
    { id: 'e3', name: 'S. Lindqvist', role: 'Pricing actuary' },
    { id: 'e4', name: 'J. Alvarez', role: 'Claims' },
    { id: 'e5', name: 'T. Whitlock', role: 'Risk engineer' },
    { id: 'e6', name: 'P. Moreau', role: 'Graduate actuary' },
  ],
  questions: [
    ...gQ.map(fact),
    { id: 'freq', kind: 'target', role: 'freq', text: 'How many losses above $5m will this account produce in an average year, at current exposure?', unit: 'a year', scale: 'log' },
    { id: 'q90', kind: 'target', role: 'q90', text: 'Take the losses above $5m. One in ten is larger than what amount?', unit: '$m', scale: 'log' },
    { id: 'q99', kind: 'target', role: 'q99', text: 'Take the losses above $5m. One in a hundred is larger than what amount?', unit: '$m', scale: 'log' },
  ],
  answers: gulfAnswers,
  rule: { kind: 'performance', own: {}, reason: '' },
  tail: {
    threshold: 5, years: 12, attach: 50, limit: 50,
    losses: [5.4, 5.9, 6.1, 6.3, 6.8, 7.2, 7.5, 8.1, 8.4, 9.0, 9.7, 10.6, 11.2, 12.5, 13.1, 14.8, 16.9, 18.2, 21.5, 26.3, 33.0, 47.5],
  },
  decision: { value: null, reason: '', by: '', at: '' },
  log: [],
};

/* ------------------------------------------------------------------ Excess casualty */
const casAnswers = seedAnswers('casualty');
two(casAnswers, 'a1', 'freq', [2.0, 2.9, 4.2], [2.0, 2.9, 4.1]);
two(casAnswers, 'a2', 'freq', [2.6, 2.9, 3.3], [2.6, 2.9, 3.3]);
two(casAnswers, 'a3', 'freq', [1.5, 3.2, 6.8], [1.6, 3.1, 6.0]);
two(casAnswers, 'a4', 'freq', [2.8, 3.9, 5.4], [2.6, 3.5, 4.8]);
two(casAnswers, 'a5', 'freq', [1.3, 2.4, 4.4], [1.6, 2.7, 4.5]);
two(casAnswers, 'a1', 'q90', [11, 17, 26], [11, 16.5, 25]);
two(casAnswers, 'a2', 'q90', [9.5, 11, 13], [9.5, 11, 13]);
two(casAnswers, 'a3', 'q90', [9, 19, 42], [9, 18, 36]);
two(casAnswers, 'a4', 'q90', [16, 24, 36], [14, 20, 30]);
two(casAnswers, 'a5', 'q90', [7, 12, 21], [8, 13, 21]);
two(casAnswers, 'a1', 'q99', [48, 90, 170], [48, 86, 155]);
two(casAnswers, 'a2', 'q99', [30, 38, 48], [30, 38, 48]);
two(casAnswers, 'a3', 'q99', [40, 120, 360], [40, 105, 280]);
two(casAnswers, 'a4', 'q99', [90, 160, 290], [75, 130, 230]);
two(casAnswers, 'a5', 'q99', [25, 50, 100], [30, 58, 110]);

export const casualty: Case = {
  id: 'casualty',
  title: 'Trucking excess liability, $25m excess $25m',
  synopsis: 'A national haulage fleet with 8 years of trended, developed losses above $2m. The question is whether past severity describes future juries.',
  illustrative: true,
  lead: 'a2',
  hideNames: false,
  experts: [
    { id: 'a1', name: 'D. Marsh', role: 'Casualty actuary' },
    { id: 'a2', name: 'H. Brandt', role: 'Head of excess casualty' },
    { id: 'a3', name: 'L. Osei', role: 'Defence counsel' },
    { id: 'a4', name: 'C. Rossi', role: 'Claims director' },
    { id: 'a5', name: 'N. Farrow', role: 'Underwriter' },
  ],
  questions: [
    fact('k01'), fact('k02'), fact('k03'),
    book('b1', 'What was the annual severity trend on our bodily injury claims over $1m, 2019 to 2024?', '%', 9.4),
    book('b2', 'What was the average open duration of our closed claims above $5m?', 'years', 3.3),
    book('b3', 'What share of our fleet claims over $1m had plaintiff counsel within 30 days?', '%', 71),
    book('b4', 'How many of our 2023 fleet claims closed above their first reserve by more than $1m?', 'claims', 14),
    book('b5', 'What was the average defence cost on claims that reached trial?', '$000', 185),
    book('b6', 'What share of excess claims reported in 2021 were first notified more than a year after the accident?', '%', 44),
    book('b7', 'By what factor did our five largest 2018 claims grow from first notice to settlement?', '×', 2.2),
    { id: 'freq', kind: 'target', role: 'freq', text: 'How many losses above $2m will this fleet produce in an average year, at current mileage?', unit: 'a year', scale: 'log' },
    { id: 'q90', kind: 'target', role: 'q90', text: 'Take the losses above $2m. One in ten is larger than what amount?', unit: '$m', scale: 'log' },
    { id: 'q99', kind: 'target', role: 'q99', text: 'Take the losses above $2m. One in a hundred is larger than what amount?', unit: '$m', scale: 'log' },
  ],
  answers: casAnswers,
  rule: { kind: 'performance', own: {}, reason: '' },
  tail: {
    threshold: 2, years: 8, attach: 25, limit: 25,
    losses: [2.1, 2.2, 2.2, 2.4, 2.5, 2.6, 2.7, 2.9, 3.0, 3.1, 3.3, 3.5, 3.6, 3.9, 4.2, 4.4, 4.8, 5.1, 5.7, 6.2, 7.0, 7.9, 9.4, 13.5],
  },
  decision: { value: null, reason: '', by: '', at: '' },
  log: [],
};

/* ------------------------------------------------------------------ Ledger examples */
const L = (id: string, made: string, due: string, claim: string, unit: string, range: Triple, outcome: number | undefined, why: string): LedgerEntry =>
  ({ id, kind: 'range', claim, unit, scale: 'log', range, made, due, outcome, why, illustrative: true });
const P = (id: string, made: string, due: string, claim: string, chance: number, outcome: number | undefined, why: string): LedgerEntry =>
  ({ id, kind: 'chance', claim, unit: '%', scale: 'linear', chance, made, due, outcome, why, illustrative: true });

export const ledgerExamples: LedgerEntry[] = [
  L('l01', '2025-01-14', '2025-12-31', 'Harbour Terminals: large losses above $1m in 2025', 'losses', [1.5, 4, 8], 6, 'Four-year average, lifted for the new berth.'),
  P('l02', '2025-01-20', '2025-04-01', 'Meridian Foods renews at our technical price', 70, 1, 'Broker feedback was warm and the market is firm.'),
  P('l03', '2025-02-03', '2025-07-01', 'Alder Rail moves its excess layer to a competitor', 30, 0, 'They value the engineering visits.'),
  L('l04', '2025-02-18', '2025-12-31', 'Average rate change on the excess casualty book, 2025', '%', [7, 9, 11], 12.4, 'First two months ran at 9%.'),
  P('l05', '2025-03-05', '2025-09-30', 'The Kestrel claim settles inside our primary layer', 80, 0, 'Counsel thought liability was arguable.'),
  L('l06', '2025-03-12', '2025-10-01', 'Developed loss ratio, 2022 trucking year, at 42 months', '%', [66, 71, 77], 83, 'Chain ladder with the usual tail.'),
  P('l07', '2025-04-02', '2025-12-31', 'A US landfalling hurricane exceeds our modelled 1-in-10 loss', 10, 0, 'By definition, if the model is right.'),
  P('l08', '2025-04-22', '2025-08-31', 'Brightwater accepts a $5m retention', 60, 1, 'Their captive has the capital.'),
  L('l09', '2025-05-06', '2026-03-31', 'Ultimate cost of the Pinecrest warehouse fire', '$m', [18, 24, 31], 27, 'Adjuster’s first report plus stock schedule.'),
  P('l10', '2025-05-19', '2025-12-31', 'The new severity model passes validation first time', 75, 0, 'It passed our own tests.'),
  P('l11', '2025-06-10', '2025-12-01', 'Two or more accounts ask for multi-year terms', 40, 1, 'One already had.'),
  L('l12', '2025-07-01', '2026-01-31', 'Submissions priced by the team in the second half', 'accounts', [180, 210, 240], 224, 'First half was 196.'),
  P('l13', '2025-08-14', '2026-01-15', 'Meridian’s broker challenges our trend assumption', 80, 1, 'They did last year.'),
  P('l14', '2025-09-02', '2026-01-31', 'Reinsurers cut our casualty commission at 1 January', 65, 1, 'Three of five said so.'),
  L('l15', '2025-09-25', '2026-06-30', 'Largest single loss reported in the first half of 2026', '$m', [9, 14, 22], 35, 'Largest of the last six half-years was 19.'),
  P('l16', '2026-01-12', '2026-06-30', 'Harbour Terminals has a loss above $10m by mid-year', 15, 0, 'Two in thirteen half-years.'),
  L('l17', '2026-09-08', '2027-03-31', 'Rate change achieved on the January 2027 excess renewals', '%', [3, 6, 10], undefined, 'Capacity is returning, unevenly.'),
  P('l18', '2026-11-03', '2027-02-28', 'The Gulf Coast property account renews with us', 65, undefined, 'Two rival quotes, neither with our line size.'),
];

export const defaultWorkspace = (): Workspace => structuredClone({
  version: 1 as const, cases: [gulf, casualty], active: 'gulf', practice: {}, ledger: ledgerExamples,
});

export const blankCase = (id: string): Case => ({
  id, title: 'Untitled case', synopsis: '', illustrative: false, lead: null, hideNames: false,
  experts: [],
  questions: [
    { id: 'freq', kind: 'target', role: 'freq', text: 'How many losses above the threshold will this account produce in an average year?', unit: 'a year', scale: 'log' },
    { id: 'q90', kind: 'target', role: 'q90', text: 'Take the losses above the threshold. One in ten is larger than what amount?', unit: '$m', scale: 'log' },
    { id: 'q99', kind: 'target', role: 'q99', text: 'Take the losses above the threshold. One in a hundred is larger than what amount?', unit: '$m', scale: 'log' },
  ],
  answers: {}, rule: { kind: 'equal', own: {}, reason: '' },
  tail: { threshold: 5, years: 10, losses: [], attach: 25, limit: 25 },
  decision: { value: null, reason: '', by: '', at: '' }, log: [],
});
