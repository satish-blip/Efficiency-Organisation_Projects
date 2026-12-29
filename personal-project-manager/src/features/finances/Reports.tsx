/** Finances, third tab: each category by month and by year, and the year on two sides like a balance sheet. */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Chart } from 'react-chartjs-2';
import { ArrowRight, ChartColumn, FileSpreadsheet, TrendingDown, TrendingUp, Upload } from 'lucide-react';
import { baseOptions, ChartLegend, useChartTheme } from '@/components/common/charts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty';
import { NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { savePrefs, useFinance } from '@/db/financeRepo';
import { toast } from '@/store/toast';
import { cn, downloadFile, pluralize, todayISO } from '@/lib/utils';
import { buildXlsx, type Cell, type XlsxSheet } from '@/lib/xlsx';
import { GROUP_COLOR, GROUP_LABEL } from '@/lib/finance/categories';
import { byCategory, moneySides, monthsBetween, movement, NONE_IN, NONE_OUT, sumRows, wealthAt, wealthSides, yearsOf, type Line, type Period, type ReportRow, type RowGroup, type TwoSides, type YearStart } from '@/lib/finance/reports';
import type { PaymentFilter } from './Payments';
import { Dot, monthLabel, useMoney, type Money, type Picture } from './parts';

const SPENDING: RowGroup[] = ['needs', 'wants', 'unsorted'];
const LABEL: Record<RowGroup, string> = { income: GROUP_LABEL.income, needs: GROUP_LABEL.needs, wants: GROUP_LABEL.wants, unsorted: 'Not sorted yet', savings: 'Moved into savings' };
const GROUPS: RowGroup[] = ['income', 'needs', 'wants', 'unsorted', 'savings'];
const near0 = (n: number) => Math.abs(n) < 0.5;

export function Reports({ p, start, onPayments, onImport }: { p: Picture; start: string; onPayments: (f: PaymentFilter) => void; onImport: () => void }) {
  const [span, setSpan] = useState<'6' | '12' | 'all'>('12');
  const [pick, setPick] = useState(start);
  const top = useRef<HTMLDivElement>(null);
  const all = useMemo(() => monthsBetween(p.flows), [p.flows]);
  const months = useMemo(() => (span === 'all' ? all : all.slice(-Number(span))), [all, span]);
  const periods = useMemo<Period[]>(() => months.map((m) => ({ key: m, label: monthLabel(m), months: [m] })), [months]);
  const rows = useMemo(() => byCategory(p.flows, p.tagById, periods), [p.flows, p.tagById, periods]);

  if (!p.flows.length)
    return (
      <Card>
        <EmptyState icon={<ChartColumn />} title="Nothing to report yet" description="Import a bank statement to see how much goes to each category every month, how it moves, and what each year came to." action={<Button onClick={onImport}><Upload /> Import a statement</Button>} />
      </Card>
    );
  const show = (id: string) => {
    setPick(id);
    top.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  return (
    <div className="space-y-3">
      <Card ref={top} data-report="category" className="scroll-mt-14">
        <Months p={p} rows={rows} months={months} pick={pick} onPick={setPick} onPayments={onPayments}>
          <Segmented size="sm" value={span} onChange={setSpan} options={[{ value: '6', label: '6 months' }, { value: '12', label: '12 months' }, ...(all.length > 12 ? [{ value: 'all' as const, label: 'All' }] : [])]} />
        </Months>
      </Card>
      <Moves p={p} rows={rows} months={months} pick={pick} onPick={show} />
      <Years p={p} all={all} />
    </div>
  );
}

/* ------------------------------------------------------------------ one category, month by month */

const filterOf = (id: string): PaymentFilter => (id === NONE_IN || id === NONE_OUT ? { tag: 'none' } : id.startsWith('g:') ? { tag: id === 'g:unsorted' ? 'none' : id } : id ? { tag: id } : {});

function Months({ p, rows, months, pick, onPick, onPayments, children }: { p: Picture; rows: ReportRow[]; months: string[]; pick: string; onPick: (id: string) => void; onPayments: (f: PaymentFilter) => void; children: React.ReactNode }) {
  const theme = useChartTheme();
  const m = useMoney();
  const row = rows.find((r) => r.id === pick);
  const group = pick.startsWith('g:') ? (pick.slice(2) as RowGroup) : null;
  const whole = months.map((x) => p.whole.has(x));
  const some = group && rows.some((r) => r.group === group) ? group : null;
  // One colour a category or group; all spending stands stacked by its parts.
  const series = row
    ? [{ label: row.name, color: GROUP_COLOR[row.group], values: row.values }]
    : some
      ? [{ label: LABEL[some], color: GROUP_COLOR[some], values: sumRows(rows.filter((r) => r.group === some), months.length) }]
      : SPENDING.filter((g) => rows.some((r) => r.group === g)).map((g) => ({ label: LABEL[g], color: GROUP_COLOR[g], values: sumRows(rows.filter((r) => r.group === g), months.length) }));
  const totals = months.map((_, i) => series.reduce((n, s) => n + s.values[i], 0));
  const move = movement(totals, whole);
  const title = row ? row.name : some ? LABEL[some] : 'All spending';
  const at = months.map((_, i) => i).filter((i) => whole[i]);
  const last = at.length ? at[at.length - 1] : months.length - 1;
  const before = at.length > 1 ? at[at.length - 2] : null;
  const diff = move && move.before !== null ? move.last - move.before : 0;
  const radius = (i: number) => (series.length === 1 || i === series.length - 1 ? { topLeft: 4, topRight: 4 } : 0);
  const partial = whole.some((w) => !w) && whole.some((w) => w);
  return (
    <>
      <CardHeader className="flex-wrap items-center">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <CardTitle className="shrink-0">Each month</CardTitle>
          <NativeSelect
            className="w-auto max-w-56"
            aria-label="Category to show"
            value={row || some ? pick : ''}
            onChange={onPick}
            placeholder="All spending"
            options={GROUPS.filter((g) => rows.some((r) => r.group === g)).flatMap((g) => [{ value: `g:${g}`, label: g === 'unsorted' ? LABEL[g] : `All ${LABEL[g].toLowerCase()}` }, ...(g === 'unsorted' ? [] : rows.filter((r) => r.group === g).map((r) => ({ value: r.id, label: `\u00a0\u00a0${r.name}` })))])}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </CardHeader>
      <CardContent>
        {move && (
          <dl className="mb-2 flex flex-wrap gap-x-6 gap-y-1 text-[0.78rem]">
            <Fact label="Usual month" value={m.short(move.usual)} />
            <Fact label={monthLabel(months[last])} value={m.short(move.last)} note={before === null ? undefined : near0(diff) ? `same as ${monthLabel(months[before])}` : <Change by={diff} good={row?.group === 'income' || row?.group === 'savings' || some === 'income' || some === 'savings'} text={`${m.short(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${monthLabel(months[before])}`} />} />
            <Fact label="Highest" value={m.short(move.highest.amount)} note={monthLabel(months[move.highest.i])} />
          </dl>
        )}
        <div className="h-52" role="img" aria-label={`${title}, month by month. ${months.map((x, i) => `${monthLabel(x, true)} ${m.short(totals[i])}`).join(', ')}.`}>
          <Chart
            type="bar"
            data={{
              labels: months.map((x) => monthLabel(x)),
              datasets: [
                ...(move && at.length > 1 ? [{ type: 'line' as const, label: 'Usual month', data: months.map(() => move.usual), borderColor: theme.text, borderWidth: 1.5, borderDash: [4, 4], pointRadius: 0, pointHoverRadius: 0, order: 0 }] : []),
                ...series.map((s, i) => ({ type: 'bar' as const, label: s.label, data: s.values.map((v) => (series.length > 1 ? Math.max(0, v) : v)), stack: 'a', backgroundColor: whole.map((w) => (w || !partial ? s.color : `${s.color}66`)), borderRadius: radius(i), borderSkipped: 'bottom' as const, borderColor: 'transparent', borderWidth: series.length > 1 ? { top: 2 } : 0, maxBarThickness: 34, categoryPercentage: 0.75, order: 1 })),
              ],
            }}
            options={
              baseOptions<'bar'>(theme, {
                plugins: {
                  tooltip: {
                    filter: (c) => c.dataset.label !== 'Usual month' && (series.length === 1 || !!c.parsed.y),
                    callbacks: {
                      label: (c) => ` ${c.dataset.label}: ${m.full(c.parsed.y ?? 0)}`,
                      footer: (items) => {
                        const i = items[0]?.dataIndex;
                        if (i === undefined) return '';
                        const lines = series.length > 1 ? [`Together: ${m.full(totals[i])}`] : [];
                        if (i > 0) lines.push(`${totals[i] - totals[i - 1] >= 0 ? '+' : '-'}${m.full(Math.abs(totals[i] - totals[i - 1]))} on the month before`);
                        if (!whole[i] && partial) lines.push('Not a whole month in your statements');
                        return lines;
                      },
                    },
                  },
                },
                onClick: (_, els) => els[0] && onPayments({ month: months[els[0].index], ...filterOf(row || some ? pick : '') }),
                scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: (v) => m.short(Number(v)), maxTicksLimit: 5 } } },
              }) as never
            }
          />
        </div>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <ChartLegend items={series.map((s) => ({ label: s.label, color: s.color }))} />
          {partial && <p className="text-[0.72rem] text-muted-foreground">Lighter: not a whole month in your statements.</p>}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => onPayments(filterOf(row || some ? pick : ''))}>See the payments <ArrowRight /></Button>
        </div>
      </CardContent>
    </>
  );
}

function Fact({ label, value, note }: { label: string; value: string; note?: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums"><b className="font-semibold">{value}</b>{note && <span className="ml-1.5 text-muted-foreground">{note}</span>}</dd>
    </div>
  );
}

const tone = (up: boolean, good: boolean) => (up === good ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400');
/** Up or down, with an arrow as well as a colour. `good`: more is welcome, as with money in. */
function Change({ by, good, text }: { by: number; good: boolean; text: string }) {
  return (
    <span className={cn('inline-flex items-baseline gap-1 tabular-nums [&_svg]:self-center', tone(by > 0, good))}>
      {by > 0 ? <TrendingUp aria-label="up" className="size-3" /> : <TrendingDown aria-label="down" className="size-3" />}
      {text}
    </span>
  );
}

/* ------------------------------------------------------------------ every category, month by month */

const cell = 'px-1.5 py-1 text-right tabular-nums whitespace-nowrap';
/** Years have room to spare. */
const wide = 'px-3 last:pr-4';
const first = 'sticky left-0 z-[1] bg-card px-4 py-1 text-left';

function Moves({ p, rows, months, pick, onPick }: { p: Picture; rows: ReportRow[]; months: string[]; pick: string; onPick: (id: string) => void }) {
  const m = useMoney();
  const [mode, setMode] = useState<'amount' | 'change'>('amount');
  const side = useRef<HTMLDivElement>(null);
  // On a narrow screen the newest months are the ones to see first.
  useLayoutEffect(() => {
    if (side.current) side.current.scrollLeft = side.current.scrollWidth;
  }, [months]);
  const whole = months.map((x) => p.whole.has(x));
  const spent = sumRows(rows.filter((r) => SPENDING.includes(r.group)), months.length);
  const line = (values: number[], good: boolean, color?: string, edge = '') => {
    const most = Math.max(...values.map(Math.abs), 1);
    return months.map((x, i) => {
      if (mode === 'change') {
        if (!i || !whole[i] || !whole[i - 1]) return <td key={x} className={cn(cell, edge, 'text-muted-foreground')}>–</td>;
        const by = values[i] - values[i - 1];
        return <td key={x} className={cn(cell, edge)}>{near0(by) ? <span className="text-muted-foreground">0</span> : <Change by={by} good={good} text={m.short(Math.abs(by))} />}</td>;
      }
      const v = values[i];
      return (
        <td key={x} className={cn(cell, edge, !v && 'text-muted-foreground')}>
          {/* The deeper the colour, the more of that row's highest month. */}
          <span className="block rounded px-1.5 py-0.5" style={color && v > 0 ? { background: `color-mix(in srgb, ${color} ${Math.round(6 + (v / most) * 26)}%, transparent)` } : undefined}>{v ? m.short(v) : '–'}</span>
        </td>
      );
    });
  };
  return (
    <Card data-report="moves" className="overflow-hidden">
      <CardHeader className="flex-wrap items-center">
        <CardTitle>How every category moves</CardTitle>
        <Segmented size="sm" value={mode} onChange={setMode} options={[{ value: 'amount', label: 'Amounts' }, { value: 'change', label: 'Change from the month before' }]} />
      </CardHeader>
      <p data-guide className="px-4 pb-1 text-[0.72rem] text-muted-foreground">Press a category to see it in the chart above.</p>
      <div ref={side} className="overflow-x-auto pr-3 pb-2">
        <table className="w-full border-separate border-spacing-0 text-[0.76rem]">
          <thead>
            <tr className="text-[0.7rem] text-muted-foreground">
              <th scope="col" className={cn(first, 'font-medium')}>Category</th>
              <th scope="col" className={cn(cell, 'font-medium')}>Usual</th>
              {months.map((x, i) => <th key={x} scope="col" className={cn(cell, 'font-medium')} title={whole[i] ? undefined : 'Not a whole month in your statements'}>{monthLabel(x)}{!whole[i] && '*'}</th>)}
            </tr>
          </thead>
          {GROUPS.filter((g) => rows.some((r) => r.group === g)).map((g) => {
            const list = rows.filter((r) => r.group === g);
            const sum = sumRows(list, months.length);
            const good = g === 'income' || g === 'savings';
            return (
              <tbody key={g}>
                <tr className="font-semibold">
                  <th scope="rowgroup" className={cn(first, 'border-t pt-2 font-semibold')}>
                    <button type="button" onClick={() => onPick(`g:${g}`)} aria-pressed={pick === `g:${g}`} className="flex max-w-44 cursor-pointer items-center gap-2 hover:underline"><Dot color={GROUP_COLOR[g]} /> <span className="truncate">{LABEL[g]}</span></button>
                  </th>
                  <td className={cn(cell, 'border-t pt-2')}>{m.short(movement(sum, whole)?.usual ?? 0)}</td>
                  {line(sum, good, undefined, 'border-t pt-2')}
                </tr>
                {g !== 'unsorted' &&
                  list.map((r) => (
                    <tr key={r.id} className={cn(pick === r.id && 'font-medium')}>
                      <th scope="row" className={cn(first, 'pl-8 font-normal')}>
                        <button type="button" onClick={() => onPick(r.id)} aria-pressed={pick === r.id} title={r.name} className={cn('block max-w-40 cursor-pointer truncate text-left hover:underline', pick === r.id && 'font-semibold text-primary')}>{r.name}</button>
                      </th>
                      <td className={cn(cell, 'text-muted-foreground')}>{m.short(movement(r.values, whole)?.usual ?? 0)}</td>
                      {line(r.values, good, GROUP_COLOR[g])}
                    </tr>
                  ))}
              </tbody>
            );
          })}
          <tfoot>
            <tr className="font-semibold">
              <th scope="row" className={cn(first, 'border-t pt-2')}>All spending</th>
              <td className={cn(cell, 'border-t pt-2')}>{m.short(movement(spent, whole)?.usual ?? 0)}</td>
              {line(spent, false, undefined, 'border-t pt-2')}
            </tr>
          </tfoot>
        </table>
      </div>
      {whole.some((w) => !w) && <p className="border-t px-4 py-1.5 text-[0.72rem] text-muted-foreground">* Not a whole month in your statements, so it is left out of “Usual” and of the changes.</p>}
    </Card>
  );
}

/* ------------------------------------------------------------------ by year */

function Years({ p, all }: { p: Picture; all: string[] }) {
  const { own, owe, snaps, prefs } = useFinance((d) => d);
  const from: YearStart = prefs.yearStart ?? 1;
  const [form, setForm] = useState<'simple' | 'sheet'>('simple');
  const years = useMemo(() => yearsOf(all, from), [all, from]);
  const rows = useMemo(() => byCategory(p.flows, p.tagById, years), [p.flows, p.tagById, years]);
  const [picked, setPicked] = useState('');
  const at = Math.max(0, years.findIndex((y) => y.key === picked) >= 0 ? years.findIndex((y) => y.key === picked) : years.length - 1);
  const year = years[at];
  const today = todayISO();
  const wealth = useMemo(() => wealthAt(year, from, today, own, owe, snaps), [year, from, today, own, owe, snaps]);

  const exportExcel = () => {
    const money = (n: number) => Math.round(n * 100) / 100;
    const table = (name: string, periods: Period[], list: ReportRow[]): XlsxSheet => {
      const body: Cell[][] = [];
      for (const g of GROUPS) {
        const of = list.filter((r) => r.group === g);
        if (!of.length) continue;
        for (const r of of) body.push([LABEL[g], r.name, ...r.values.map(money)]);
        body.push([LABEL[g], 'Together', ...sumRows(of, periods.length).map(money)]);
      }
      body.push(['', 'All spending', ...sumRows(list.filter((r) => SPENDING.includes(r.group)), periods.length).map(money)]);
      return { name, columns: [{ header: 'Part', width: 18 }, { header: 'Category', width: 28 }, ...periods.map((x) => ({ header: x.label, width: 13 }))], rows: body };
    };
    const monthly = all.map((x) => ({ key: x, label: monthLabel(x), months: [x] }));
    const sides = (t: TwoSides, a: string, b: string): Cell[][] => [
      ...Array.from({ length: Math.max(t.left.length, t.right.length) }, (_, i): Cell[] => [t.left[i]?.label ?? '', t.left[i] ? money(t.left[i].amount) : '', t.right[i]?.label ?? '', t.right[i] ? money(t.right[i].amount) : '']),
      [`Total ${a}`, money(t.total), `Total ${b}`, money(t.total)],
    ];
    const sheets: XlsxSheet[] = [table('By year', years, rows), table('By month', monthly, byCategory(p.flows, p.tagById, monthly))];
    years.forEach((y, i) => {
      const w = wealthAt(y, from, today, own, owe, snaps);
      sheets.push({
        name: `Balance ${y.label.replace('–', '-')}`,
        columns: [{ header: 'Money in', width: 30 }, { header: 'Amount', width: 14 }, { header: 'Money out', width: 30 }, { header: 'Amount', width: 14 }],
        rows: [...sides(moneySides(rows, i), 'in', 'out'), ...(w ? [['', '', '', ''] as Cell[], ['What you own', '', 'What you owe', ''] as Cell[], ...sides(wealthSides(w.own, w.owe), 'owned', 'owed and net worth')] : [])],
      });
    });
    downloadFile(`sundial-finance-reports-${todayISO()}.xlsx`, new Blob([buildXlsx(sheets)]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('Reports exported', { description: 'This Excel file is not locked. Keep it somewhere safe.' });
  };

  return (
    <Card data-report="years" className="overflow-hidden">
      <CardHeader className="flex-wrap items-center">
        <CardTitle>By year</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {form === 'sheet' && years.length > 1 && <NativeSelect className="w-auto" aria-label="Year" value={year.key} onChange={setPicked} options={years.map((y) => ({ value: y.key, label: y.label }))} />}
          <NativeSelect className="w-auto" aria-label="When a year starts" value={String(from)} onChange={(v) => void savePrefs({ yearStart: v === '4' ? 4 : 1 })} options={[{ value: '1', label: 'January to December' }, { value: '4', label: 'April to March' }]} />
          <Segmented size="sm" value={form} onChange={setForm} options={[{ value: 'simple', label: 'Simple' }, { value: 'sheet', label: 'Balance sheet' }]} />
          <Button variant="outline" size="icon" aria-label="Export the reports to Excel" title="Export the reports to Excel" onClick={exportExcel}><FileSpreadsheet /></Button>
        </div>
      </CardHeader>
      {form === 'simple' ? <Simple rows={rows} years={years} /> : <Sheet rows={rows} at={at} year={year} wealth={wealth} />}
    </Card>
  );
}

function Simple({ rows, years }: { rows: ReportRow[]; years: Period[] }) {
  const m = useMoney();
  // The newest years fit side by side; older ones are in the Excel file.
  const skip = Math.max(0, years.length - 5);
  const shown = years.slice(skip);
  const n = years.length;
  const a = (values: number[], i: number) => values[i] / Math.max(1, years[i].months.length);
  const cells = (values: number[], good: boolean, edge = '') => {
    const by = n > 1 ? a(values, n - 1) - a(values, n - 2) : 0;
    return (
      <>
        {shown.map((y, i) => <td key={y.key} className={cn(cell, wide, edge)}>{near0(values[skip + i]) ? '–' : m.full(values[skip + i])}</td>)}
        <td className={cn(cell, wide, edge, 'text-muted-foreground')}>{m.full(a(values, n - 1))}</td>
        {n > 1 && <td className={cn(cell, wide, edge)}>{near0(by) ? <span className="text-muted-foreground">same</span> : <Change by={by} good={good} text={m.short(Math.abs(by))} />}</td>}
      </>
    );
  };
  const income = sumRows(rows.filter((r) => r.group === 'income'), n);
  const spent = sumRows(rows.filter((r) => SPENDING.includes(r.group)), n);
  const total = (label: string, values: number[], good: boolean) => (
    <tr className="font-semibold">
      <th scope="row" className={cn(first, 'border-t')}>{label}</th>
      {cells(values, good, 'border-t')}
    </tr>
  );
  return (
    <div className="overflow-x-auto pb-2">
      <table className="w-full border-separate border-spacing-0 text-[0.78rem] [&_tr:hover>*]:bg-accent/50">
        <thead>
          <tr className="text-[0.7rem] text-muted-foreground">
            <th scope="col" className={cn(first, 'font-medium')}>Category</th>
            {shown.map((y) => <th key={y.key} scope="col" className={cn(cell, wide, 'font-medium')}>{y.label}{y.months.length < 12 && <span className="block text-[0.66rem] font-normal">{pluralize(y.months.length, 'month')}</span>}</th>)}
            <th scope="col" className={cn(cell, wide, 'font-medium')}>A month{n > 1 && <span className="block text-[0.66rem] font-normal">in {years[n - 1].label}</span>}</th>
            {n > 1 && <th scope="col" className={cn(cell, wide, 'font-medium')}>A month<span className="block text-[0.66rem] font-normal">against {years[n - 2].label}</span></th>}
          </tr>
        </thead>
        {GROUPS.filter((g) => rows.some((r) => r.group === g)).map((g) => {
          const list = rows.filter((r) => r.group === g);
          const good = g === 'income' || g === 'savings';
          return (
            <tbody key={g}>
              <tr className="font-semibold">
                <th scope="rowgroup" className={cn(first, 'border-t pt-2')}><span className="flex items-center gap-2"><Dot color={GROUP_COLOR[g]} /> {LABEL[g]}</span></th>
                {cells(sumRows(list, n), good, 'border-t pt-2')}
              </tr>
              {g !== 'unsorted' && list.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className={cn(first, 'pl-8 font-normal')}><span className="block max-w-32 truncate sm:max-w-52" title={r.name}>{r.name}</span></th>
                  {cells(r.values, good)}
                </tr>
              ))}
            </tbody>
          );
        })}
        <tfoot>
          {total('All spending', spent, false)}
          {total('Money in, less spending', income.map((x, i) => x - spent[i]), true)}
        </tfoot>
      </table>
    </div>
  );
}

function Sheet({ rows, at, year, wealth }: { rows: ReportRow[]; at: number; year: Period; wealth: ReturnType<typeof wealthAt> }) {
  const m = useMoney();
  const money = moneySides(rows, at);
  const own = wealth && wealthSides(wealth.own, wealth.owe);
  return (
    <CardContent className="space-y-4">
      <section>
        <h3 className="mb-1.5 text-[0.8rem] font-semibold">Money in and out, {year.label}{year.months.length < 12 && <span className="font-normal text-muted-foreground"> ({pluralize(year.months.length, 'month')})</span>}</h3>
        <Sides m={m} left="Money in" right="Money out and kept" sides={money} grouped />
      </section>
      <section>
        <h3 className="mb-1.5 text-[0.8rem] font-semibold">What you own and owe{wealth && (wealth.now ? ', today' : `, ${monthLabel(wealth.month, true)}`)}</h3>
        {own ? <Sides m={m} left="You own" right="You owe, and net worth" sides={own} /> : <p className="text-xs text-muted-foreground">Nothing was noted in this year. Fill in Own and owe, and Sundial keeps the last state of every month.</p>}
      </section>
      <p data-guide className="text-[0.72rem] text-muted-foreground">Both sides always come to the same. Moves between your own accounts are not counted.</p>
    </CardContent>
  );
}

/** Two columns that add up to the same amount, side by side; one under the other on a phone. */
function Sides({ m, left, right, sides, grouped = false }: { m: Money; left: string; right: string; sides: TwoSides; grouped?: boolean }) {
  const side = (title: string, lines: Line[]) => (
    <table className="flex-1 text-[0.78rem]">
      <thead>
        <tr><th scope="col" className="border-b pb-1 text-left text-[0.72rem] font-medium text-muted-foreground">{title}</th><th scope="col" className="border-b pb-1 text-right text-[0.72rem] font-medium text-muted-foreground">Amount</th></tr>
      </thead>
      <tbody>
        {lines.map((l, i) => {
          const head = grouped && title === right && l.group !== lines[i - 1]?.group && l.group && l.group !== 'unsorted';
          const closing = l.id === 'kept' || l.id === 'used' || l.id === 'net';
          return [
            head ? (
              <tr key={`g${l.group}`} className="text-[0.72rem] font-medium text-muted-foreground">
                <th scope="colgroup" className="pt-1.5 text-left font-medium"><span className="flex items-center gap-1.5"><Dot color={GROUP_COLOR[l.group!]} /> {LABEL[l.group!]}</span></th>
                <td className="pt-1.5 text-right tabular-nums">{m.full(lines.filter((x) => x.group === l.group).reduce((n, x) => n + x.amount, 0))}</td>
              </tr>
            ) : null,
            <tr key={l.id} className={cn(closing && 'font-semibold')}>
              <th scope="row" className={cn('py-0.5 text-left', closing ? 'font-semibold' : 'font-normal', grouped && title === right && !closing && l.group !== 'unsorted' && 'pl-3.5')}>{l.label}</th>
              <td className="py-0.5 text-right tabular-nums">{m.full(l.amount)}</td>
            </tr>,
          ];
        })}
      </tbody>
    </table>
  );
  const total = (
    <div className="flex justify-between border-t-2 border-foreground/70 pt-1 text-[0.8rem] font-semibold tabular-nums"><span>Total</span><span>{m.full(sides.total)}</span></div>
  );
  return (
    <div className="grid gap-x-8 gap-y-1 rounded-lg border p-3 md:grid-cols-2" data-sides>
      <div className="flex flex-col justify-between gap-2"><div className="flex">{side(left, sides.left)}</div>{total}</div>
      <div className="mt-3 flex flex-col justify-between gap-2 md:mt-0"><div className="flex">{side(right, sides.right)}</div>{total}</div>
    </div>
  );
}
