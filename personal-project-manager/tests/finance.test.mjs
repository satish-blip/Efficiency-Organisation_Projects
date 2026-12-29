#!/usr/bin/env node
/**
 * Finances: reading statements, sorting them, and the sums. All data here is made up.
 *   node --test tests/finance.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith('@/') ? join(ROOT, 'src', specifier.slice(2)) : /^\.\.?\//.test(specifier) && context.parentURL?.endsWith('.ts') ? join(dirname(fileURLToPath(context.parentURL)), specifier) : null;
    if (base) for (const file of [`${base}.ts`, join(base, 'index.ts')]) if (existsSync(file)) return { url: pathToFileURL(file).href, format: 'module-typescript', shortCircuit: true };
    return next(specifier, context);
  },
});
const load = (name) => import(pathToFileURL(join(ROOT, 'src/lib', `${name}.ts`)).href);
const st = await load('finance/statement');
const tg = await load('finance/tagging');
const sums = await load('finance/sums');
const cat = await load('finance/categories');
const mo = await load('finance/money');

const enc = (s) => new TextEncoder().encode(s);
const read = async (bytes, o = {}) => {
  const [g] = await st.readGrids(bytes);
  const c = st.findColumns(g);
  assert.ok(c, 'the columns are found');
  return st.readStatement(g, c, { order: st.dateOrder(g, c).order, ...o });
};
const near = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);
const example = () => new Uint8Array(readFileSync(join(ROOT, 'tests/fixtures/statement-example.xls')));

test('an old .xls bank statement: every line, both balances and duplicates', async () => {
  const s = await read(example());
  assert.equal(s.lines.length, 16);
  assert.deepEqual([s.from, s.to, s.adds, s.skipped], ['2026-10-01', '2026-11-30', true, 0]);
  near(s.closing, 50000 + 2 * (100000 - 25000 - 1249.5 - 860 - 15000 - 780 - 20000));
  assert.equal(s.lines[2].amount, -1249.5);
  // Two equal payments on one day stay two, and reading the file again gives the same keys.
  assert.equal(new Set(s.lines.map((l) => l.key)).size, 16);
  assert.deepEqual((await read(example())).lines.map((l) => l.key), s.lines.map((l) => l.key));
});

test('a damaged or cut-off .xls is refused, never a hang', async () => {
  const good = example();
  for (const cut of [600, 1500, 3000, good.length - 700]) await st.readGrids(good.slice(0, cut)).then((g) => assert.ok(Array.isArray(g)), (e) => assert.match(e.message, /damaged|locked/));
  for (let i = 0; i < 300; i++) {
    const b = good.slice();
    for (let k = 0; k < 12; k++) b[(i * 7919 + k * 104729) % b.length] = (i * 31 + k * 17) & 255;
    await st.readGrids(b).then(() => {}, (e) => assert.ok(e instanceof Error && !(e instanceof RangeError) && !(e instanceof TypeError), e.stack));
  }
});

test('csv: separators, quotes, one signed column, Dr/Cr, newest first, decimal commas', async () => {
  let s = await read(enc('Date,Description,Amount\n03/01/2026,"TESCO, STORES 1234",-12.50\n14/01/2026,ACME PAYROLL,2000\n'));
  assert.deepEqual(s.lines.map((l) => [l.date, l.amount]), [['2026-01-03', -12.5], ['2026-01-14', 2000]]);
  assert.equal(s.lines[0].text, 'TESCO, STORES 1234');
  s = await read(enc('Transaction Date;Details;Amount;Dr/Cr;Balance\n05 Feb 2026;B;1.200,50;Cr;1.300,50\n04 Feb 2026;A;20,00;Dr;100,00\n'));
  assert.deepEqual(s.lines.map((l) => [l.text, l.amount]), [['A', -20], ['B', 1200.5]]);
  assert.equal(s.adds, true);
  s = await read(enc('Details,Posting Date,Description,Amount,Type,Balance\nDEBIT,01/31/2026,SHOP,-5.00,ACH_DEBIT,95.00\n'));
  assert.deepEqual([s.lines[0].date, s.lines[0].text, s.lines[0].amount], ['2026-01-31', 'SHOP', -5]);
  // A card statement writes what was bought as a plain number, and payments with Cr.
  s = await read(enc('Date,Description,Amount\n01/01/2026,SHOP,500.00\n20/01/2026,PAYMENT RECEIVED,900.00 Cr\n'), { card: true });
  assert.deepEqual(s.lines.map((l) => l.amount), [-500, 900]);
});

test('the headings of common banks', async () => {
  const cases = [
    ['Txn Date\tValue Date\tDescription\tRef No./Cheque No.\tDebit\tCredit\tBalance', { date: 0, text: 2, out: 4, in: 5, balance: 6 }],
    ['S No.,Value Date,Transaction Date,Cheque Number,Transaction Remarks,Withdrawal Amount (INR ),Deposit Amount (INR ),Balance (INR )', { date: 2, text: 4, out: 5, in: 6, balance: 7 }],
    ['Tran Date,CHQNO,PARTICULARS,DR,CR,BAL,SOL', { date: 0, text: 2, out: 3, in: 4, balance: 5 }],
    ['Date,Type,Description,Paid out,Paid in,Balance', { date: 0, text: 2, out: 3, in: 4, balance: 5 }],
    ['Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance,Category', { date: 0, text: 1, out: 4, in: 5, balance: 6, category: 7 }],
  ];
  for (const [line, want] of cases) {
    const [g] = await st.readGrids(enc(`${line}\n`));
    const c = st.findColumns(g);
    for (const [k, v] of Object.entries(want)) assert.equal(c.at[k], v, `${line}: ${k}`);
  }
});

test('dates and amounts', () => {
  const d = (v, o = 'dmy') => st.readDate(v, o);
  assert.deepEqual([d('3/4/26'), d('3/4/26', 'mdy'), d('03-Apr-2026'), d('Apr 3, 2026'), d('2026-04-03T10:00'), d(46115), d('31/02/2026'), d('Total')], ['2026-04-03', '2026-03-04', '2026-04-03', '2026-04-03', '2026-04-03', '2026-04-03', null, null]);
  const a = st.readAmount;
  assert.deepEqual([a('1,23,456.78'), a('1.234,56'), a('(50.00)'), a('₹ 20.00 Dr'), a('Rs. 1,000'), a('-5'), a('1,234'), a(''), a('n/a')], [123456.78, 1234.56, -50, -20, 1000, -5, 1234, null, null]);
});

test('PDF and password-protected files say what to do', async () => {
  await assert.rejects(st.readGrids(enc('%PDF-1.7 ....')), /Excel or CSV/);
});

const T = (o) => ({ kind: 'txn', id: Math.random().toString(), createdAt: '', account: 'a', date: '2026-10-01', text: 'x', amount: -1, balance: null, key: '', tag: null, ...o });
const noCard = () => false;

test('payees: the same shop is one payee, whatever the bank adds', () => {
  const p = tg.payeeOf;
  for (const t of ['UPI-SWIGGY-swiggy@axb-UTIB0000100-412312341234-Dinner', 'UPI/DR/412312341234/SWIGGY/UTIB/swiggy@axb/Pay', 'UPI/SWIGGY/swiggy@axb/Pay/AXIS/412312341234/x', 'POS 416021XXXXXX1234 SWIGGY']) assert.equal(p(t), 'SWIGGY', t);
  assert.equal(p('NEFT CR-ABCD0000001-EXAMPLE EMPLOYER-SALARY'), 'EXAMPLE EMPLOYER');
  assert.equal(p('CARD PAYMENT TO TESCO STORES 3211 ON 12 JAN'), p('CARD PAYMENT TO TESCO STORES 9987 ON 12 JAN'));
  assert.ok(p('123456789') !== '');
});

test('categories: known shops by whole words, your rules first, one line on its own', () => {
  const r = cat.recognise;
  assert.deepEqual([r('UPI-BLINKIT-x', -5), r('CURRENT ACCOUNT', -5), r('COLA SHOP', -5), r('UPI-OLA CABS', -5), r('SALARY OCT', 5), r('SALARY ADVANCE PAID', -5)], ['groceries', null, null, 'transport', 'salary', null]);
  assert.equal(r('PAYMENT RECEIVED THANK YOU', 900, true), 'transfer');
  const list = [T({ text: 'UPI-CORNER SHOP-q@y', amount: -10 }), T({ text: 'UPI-CORNER SHOP-q@y', amount: -90, tag: 'gifts' }), T({ text: 'UPI-CORNER SHOP-q@y', amount: 5 }), T({ text: 'UPI-ZOMATO-z@y', amount: -7 })];
  const rule = { kind: 'rule', id: 'r', createdAt: '', payee: 'CORNER SHOP', dir: 'out', tag: 'groceries' };
  const out = tg.tagAll(list, [rule], noCard);
  assert.deepEqual(out.map((t) => [t.tag, t.how]), [['groceries', 'rule'], ['gifts', 'you'], [null, 'none'], ['eating', 'known']]);
  const left = tg.toSort(tg.tagAll([T({ text: 'AAA', amount: -5 }), T({ text: 'BBB', amount: -50 }), T({ text: 'AAA', amount: -5 })], [], noCard));
  assert.deepEqual(left.map((g) => [g.payee, g.list.length, g.total]), [['BBB', 1, 50], ['AAA', 2, 10]]);
  // A rule for a category that was deleted falls back to what is known.
  assert.equal(tg.tagAll([list[3]], [{ ...rule, payee: 'ZOMATO', tag: 'gone' }], noCard, (id) => id !== 'gone')[0].tag, 'eating');
});

const tags = new Map(cat.TAGS.map((t) => [t.id, t]));
test('months: refunds, moves, card bills counted once, half months left out', () => {
  const isCard = (a) => a === 'card';
  const base = [T({ date: '2026-10-01', amount: 1000, tag: 'salary' }), T({ date: '2026-10-05', amount: -200, tag: 'groceries' }), T({ date: '2026-10-06', amount: 50, tag: 'groceries' }), T({ date: '2026-10-07', amount: -300, tag: 'transfer' }), T({ date: '2026-10-08', amount: -100, tag: 'invest' }), T({ date: '2026-10-20', amount: -80, tag: 'card' }), T({ date: '2026-10-30', amount: -20, text: 'QQ' })];
  const flow = (l) => sums.monthlyFlows(tg.tagAll(l, [], isCard), tags, isCard);
  let [f] = flow(base);
  assert.deepEqual([f.income, f.needs, f.wants, f.savings, f.unsortedOut, f.spent, f.left], [1000, 150, 80, 100, 20, 250, 750]);
  // With the card's own statement, its shopping counts and the bill does not.
  [f] = flow([...base, T({ account: 'card', date: '2026-10-09', amount: -75, tag: 'shopping' })]);
  assert.deepEqual([f.wants, f.spent], [75, 245]);
  const two = [...base, T({ date: '2026-11-10', amount: -999, tag: 'shopping' })];
  assert.deepEqual(sums.wholeMonths(flow(two), tg.tagAll(two, [], isCard)).map((m) => m.month), ['2026-10']);
  const a = sums.average([f]);
  near(a.rate, 0.755, 1e-9);
});

const own = (o) => ({ kind: 'own', id: 'o', createdAt: '', type: 'cash', name: 'n', amount: 0, asOf: '2026-12-01', monthly: 0, growth: null, note: '', ...o });
test('net worth, loans and pots', () => {
  const s = sums.standing([own({ amount: 100 }), own({ type: 'funds', amount: 300 }), own({ type: 'property', amount: 5000 })], [{ kind: 'owe', amount: 1400 }]);
  assert.deepEqual([s.own, s.owe, s.net, s.savings], [5400, 1400, 4000, 400]);
  assert.deepEqual(s.parts.map((p) => p.total), [100, 300, 0]);
  // 100,000 at 12% paid with 8,884.88 a month is a textbook 12-month loan.
  assert.equal(sums.monthsToPay(100000, 12, 8884.88), 12);
  assert.equal(sums.monthsToPay(100000, 12, 1000), null);
  assert.equal(sums.monthsToPay(1000, 0, 300), 4);
  const pot = (o) => sums.potStatus({ kind: 'pot', target: 1200, saved: 0, monthly: 100, by: null, ...o }, '2026-12-29');
  assert.equal(pot({ by: '2027-12-29' }).needed, 100);
  assert.equal(pot({ by: '2027-12-29' }).state, 'on-track');
  assert.equal(pot({ by: '2027-06-29' }).state, 'behind');
  assert.equal(pot({ by: '2026-06-29' }).state, 'late');
  assert.equal(pot({ saved: 1200 }).state, 'done');
  assert.equal(pot({ monthly: 0 }).state, 'no-plan');
});

test('looking ahead: matches hand-worked growth, in today’s money', () => {
  // Growth equal to inflation: nothing is gained, only what is put in.
  let o = sums.outlook([own({ amount: 1000, growth: 5 })], 10, 5, 10);
  near(o.expected[10], 1000 + 1200);
  assert.equal(o.expected.length, 11);
  // No inflation, 12% a year on 1,000 for 2 years.
  o = sums.outlook([own({ amount: 1000, growth: 12 })], 0, 0, 2);
  near(o.expected[2], 1254.4);
  assert.ok(o.careful[2] < o.expected[2] && o.expected[2] < o.hopeful[2]);
  // Property is not savings.
  assert.equal(sums.outlook([own({ type: 'property', amount: 9 })], 0, 0, 1).expected[1], 0);
  assert.equal(sums.yearReached([1, 5, 9], 5), 1);
  assert.equal(sums.yearReached([1, 5, 9], 10), null);
});

test('money: lakh and crore, and amounts typed in words', () => {
  assert.equal(mo.money(1234567, 'INR'), '₹12,34,567');
  assert.equal(mo.moneyShort(1234567, 'INR'), '₹12.3 L');
  assert.equal(mo.moneyShort(99999, 'INR'), '₹1 L');
  assert.equal(mo.moneyShort(-25000000, 'INR'), '-₹2.5 Cr');
  assert.equal(mo.moneyShort(45600, 'GBP'), '£45.6k');
  const t = mo.typedAmount;
  assert.deepEqual([t('12,50,000'), t('12.5 lakh'), t('1.2cr'), t('₹45k'), t('abc'), t('')], [1250000, 1250000, 12000000, 45000, null, null]);
  assert.equal(mo.guessCurrency('Asia/Kolkata', 'en-US'), 'INR');
});

test('20,000 lines are sorted and added up quickly', () => {
  const list = Array.from({ length: 20000 }, (_, i) => T({ date: `2026-${String((i % 12) + 1).padStart(2, '0')}-15`, text: `UPI-SHOP ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + (i % 19))}-a@b-${i}`, amount: -i }));
  const t0 = performance.now();
  const flows = sums.monthlyFlows(tg.tagAll(list, [], noCard), tags, noCard);
  assert.equal(flows.length, 12);
  assert.ok(performance.now() - t0 < 1500, `${performance.now() - t0} ms`);
});

test('a month of payments packs small and opens the same', async () => {
  const { packSheet, unpackSheet, sheetKey } = await import('../src/lib/finance/sheets.ts');
  const lines = Array.from({ length: 200 }, (_, i) => ({ kind: 'txn', id: `id-${i}`, createdAt: '2026-01-31T10:00:00.000Z', account: 'a', date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, text: `UPI-SHOP ${i} ₹-example`, amount: -10.55 - i, balance: i % 2 ? null : 5000 - i, tag: i % 3 ? null : 'groceries', key: `k${i}` }));
  const packed = await packSheet(lines);
  assert.ok(packed.z.length < JSON.stringify(lines).length / 3);
  assert.equal(sheetKey(lines[0]), 'a|2026-01');
  assert.deepEqual(await unpackSheet({ kind: 'sheet', id: 's', createdAt: '', account: 'a', month: '2026-01', ...packed }), lines);
});
