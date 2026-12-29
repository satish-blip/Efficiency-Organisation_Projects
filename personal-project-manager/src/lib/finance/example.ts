/** Made-up numbers for looking around. Everything here is invented; one button clears it again. */
import type { FinancePrefs, FinanceRecord } from '@/types/finance';

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function exampleRecords(now: Date, prefs: FinancePrefs, make: <T extends object>(r: T) => T & { id: string; createdAt: string }): FinanceRecord[] {
  // The same shape of life in any currency: amounts are in units of roughly a day's pay.
  const u = prefs.currency === 'INR' ? 1000 : prefs.currency === 'JPY' ? 5000 : 35;
  const today = day(now);
  const own = (type: string, name: string, amount: number, monthly = 0) => make({ kind: 'own', type, name, amount: amount * u, asOf: today, monthly: monthly * u, growth: null, note: '' });
  const bank = own('cash', 'Everyday account', 310);
  const out: unknown[] = [
    bank,
    own('deposit', 'One-year deposit', 200),
    own('funds', 'Index fund', 640, 20),
    own('shares', 'A few shares', 90),
    own('gold', 'Gold bond', 110),
    own('retirement', 'Work pension', 820, 14),
    own('other', 'Car', 380),
    make({ kind: 'owe', type: 'car', name: 'Car loan', amount: 260 * u, asOf: today, rate: 9, payment: 11 * u, note: '' }),
    make({ kind: 'pot', name: 'Home deposit', target: 1500 * u, by: day(new Date(now.getFullYear() + 4, now.getMonth(), 1)), saved: 260 * u, monthly: 18 * u, color: '#5b5bd6' }),
    make({ kind: 'pot', name: 'Mountain holiday', target: 90 * u, by: day(new Date(now.getFullYear(), now.getMonth() + 8, 1)), saved: 40 * u, monthly: 7 * u, color: '#12a594' }),
    make({ ...prefs, example: true }),
  ];
  const lines: [number, string, number][] = [
    [1, 'NEFT CR-ACME WORKS-SALARY', 120], [2, 'UPI-MAPLE HOUSE RENT-maple@example-RENT', -28], [3, 'UPI-GREEN GROCER-green@example-PAY', -4.2], [5, 'ACH D-CAR LOAN EMI', -11], [6, 'UPI-ZOMATO-zomato@example-DINNER', -1.1],
    [8, 'ELECTRICITY BILL', -2.4], [9, 'AIRTEL BROADBAND', -1.2], [10, 'INDEX MUTUAL FUND SIP', -20], [12, 'UPI-GREEN GROCER-green@example-PAY', -3.8], [14, 'NETFLIX', -0.6], [15, 'INDIAN OIL FUEL', -3.5],
    [17, 'AMAZON SHOPPING', -4.6], [19, 'UPI-ANANYA-ananya@example-DINNER SPLIT', -2.2], [21, 'APOLLO PHARMACY', -0.9], [22, 'UPI-GREEN GROCER-green@example-PAY', -4.4], [24, 'LIFE INSURANCE PREMIUM', -5], [26, 'UPI-CORNER BOOKS-books@example-PAY', -1.3], [27, 'ATM CASH WITHDRAWAL', -5],
  ];
  for (let back = 6; back >= 1; back--) {
    const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
    lines.forEach(([d, text, amount], i) => {
      // A little up and down, the same every time.
      const wave = amount === 120 || Math.abs(amount) >= 11 ? 1 : 1 + (((back * 7 + i * 5) % 9) - 4) / 20;
      const date = day(new Date(first.getFullYear(), first.getMonth(), d));
      out.push(make({ kind: 'txn', account: bank.id, date, text, amount: Math.round(amount * u * wave), balance: null, key: `${date}|${i}`, tag: null }));
    });
    // A month's end line, so the month counts as whole.
    const endDay = day(new Date(first.getFullYear(), first.getMonth() + 1, 0));
    out.push(make({ kind: 'txn', account: bank.id, date: endDay, text: 'INTEREST PAID', amount: Math.round(0.8 * u), balance: null, key: `${endDay}|i`, tag: null }));
    const share = 1 - back * 0.035;
    out.push(make({ kind: 'snap', month: day(first).slice(0, 7), own: { cash: 300 * u * share, deposit: 200 * u, funds: 640 * u * share * share, shares: 90 * u * share, gold: 110 * u, retirement: 820 * u * share, other: 390 * u }, owe: (260 + back * 9) * u }));
  }
  return out as FinanceRecord[];
}
