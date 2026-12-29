/** Finances, first tab: where things stand, in one place. */
import { useMemo } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { ArrowRight, Landmark, PiggyBank, Scale, ShieldCheck, Sprout, Tags, Upload, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/common/StatCard';
import { baseOptions, ChartLegend, useChartTheme } from '@/components/common/charts';
import { useFinance } from '@/db/financeRepo';
import { pluralize, todayISO } from '@/lib/utils';
import { GROUP_COLOR, OWN_META, PART_META } from '@/lib/finance/categories';
import { history } from '@/lib/finance/sums';
import { toSort } from '@/lib/finance/tagging';
import { BarRow, Dot, monthLabel, SplitBar, useMoney, type Picture } from './parts';
import type { FinanceTab } from './FinancesPage';

export function Overview({ p, go, onCategory, onImport, onAdd, onExample }: { p: Picture; go: (t: FinanceTab) => void; onCategory: (tag: string) => void; onImport: () => void; onAdd: () => void; onExample: () => void }) {
  const { snaps, prefs, own, owe, txns } = useFinance((d) => d);
  const m = useMoney();
  const month = todayISO().slice(0, 7);
  const line = useMemo(() => history(snaps, p.now, month), [snaps, p.now, month]);
  const waiting = useMemo(() => toSort(p.tagged), [p.tagged]);

  if (!own.length && !owe.length && !txns.length) return <Start onImport={onImport} onAdd={onAdd} onExample={onExample} />;

  const { now, usual } = p;
  const before = line.length > 1 ? line[line.length - 2] : null;
  const change = before ? now.net - before.net : 0;
  const ready = now.parts.find((x) => x.part === 'ready')!.total;
  const cushion = usual && usual.spent > 0 ? ready / usual.spent : null;
  const waitingTotal = waiting.reduce((n, g) => n + g.total, 0);

  return (
    <div className="space-y-3">
      {waiting.length > 0 && (
        <Card className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
          <Tags className="size-4 text-primary" />
          <p className="min-w-0 flex-1 text-[0.8rem]">
            <b className="font-semibold">{pluralize(waiting.length, 'payee')} to sort</b> <span className="text-muted-foreground">({m.short(waitingTotal)}). Until then this money out counts as spending without a category.</span>
          </p>
          <Button size="sm" onClick={() => go('payments')}>
            Sort them <ArrowRight />
          </Button>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Net worth" icon={<Scale />} value={m.short(now.net)} hint={before && Math.abs(change) >= 1 ? `${change > 0 ? 'Up' : 'Down'} ${m.short(Math.abs(change))} since ${monthLabel(before.month)}` : 'What you own minus what you owe'} onClick={() => go('own')} />
        <StatCard index={1} label="Savings" icon={<PiggyBank />} value={m.short(now.savings)} hint="Without property and other things" onClick={() => go('own')} />
        <StatCard
          index={2}
          label="Kept each month"
          icon={<Wallet />}
          tone={usual && usual.left < 0 ? 'danger' : 'default'}
          value={usual ? m.short(usual.left) : '–'}
          hint={usual ? (usual.rate === null ? 'No money in yet' : `${Math.round(usual.rate * 100)}% of money in, ${usual.months === 1 ? 'last month' : `average of ${usual.months} months`}`) : 'Import a statement to see it'}
          onClick={() => go('payments')}
        />
        <StatCard
          index={3}
          label="Safety cushion"
          icon={<ShieldCheck />}
          tone={cushion === null ? 'default' : cushion >= prefs.cushionMonths ? 'success' : 'warning'}
          value={cushion === null ? '–' : `${cushion >= 100 ? '99+' : cushion.toFixed(1)} months`}
          hint={cushion === null ? 'Needs your monthly spending' : `of spending ready to use. Your aim is ${prefs.cushionMonths}.`}
          onClick={() => go('plan')}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Your savings, in one place</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => go('own')}>Update</Button>
          </CardHeader>
          <CardContent>
            {now.savings > 0 ? (
              <>
                <SplitBar label={now.parts.map((x) => `${PART_META[x.part].label} ${m.short(x.total)}`).join(', ')} parts={now.parts.map((x) => ({ key: x.part, value: x.total, color: PART_META[x.part].color, title: `${PART_META[x.part].label}: ${m.full(x.total)}` }))} />
                <div className="mt-3 space-y-3">
                  {now.parts.filter((x) => x.total > 0).map(({ part, total }) => (
                    <div key={part}>
                      <div className="flex items-baseline gap-2 text-[0.8rem]">
                        <Dot color={PART_META[part].color} />
                        <span className="font-semibold">{PART_META[part].label}</span>
                        <span className="hidden min-w-0 truncate text-[0.72rem] text-muted-foreground sm:inline">{PART_META[part].about}</span>
                        <span className="ml-auto shrink-0 font-semibold tabular-nums">{m.short(total)}</span>
                        <span className="w-10 shrink-0 text-right text-[0.72rem] tabular-nums text-muted-foreground">{Math.round((total / now.savings) * 100)}%</span>
                      </div>
                      <div className="pl-4">
                        {now.types.filter((t) => OWN_META[t.type].part === part).map((t) => (
                          <BarRow key={t.type} label={OWN_META[t.type].label} note={t.items.length > 1 ? `${t.items.length} items` : t.items[0].name} value={t.total} most={now.savings} color={PART_META[part].color} amount={m.short(t.total)} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <Nudge icon={<Landmark />} text="Add your accounts, funds and retirement money to see them here." action="Add what you own" onClick={onAdd} />
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-3">
          <Card>
            <CardHeader>
              <CardTitle>Money in and out</CardTitle>
              <ChartLegend items={[{ label: 'In', color: GROUP_COLOR.income }, { label: 'Spent', color: GROUP_COLOR.wants }]} />
            </CardHeader>
            <CardContent>{p.flows.length ? <InOut p={p} /> : <Nudge icon={<Upload />} text="Import a bank statement to see your months side by side." action="Import a statement" onClick={onImport} />}</CardContent>
          </Card>
          <Card className="flex-1">
            <CardHeader>
              <CardTitle>Net worth over time</CardTitle>
            </CardHeader>
            <CardContent>
              {line.length > 1 ? <NetLine line={line} /> : <p className="py-6 text-center text-xs text-muted-foreground">Sundial notes your net worth each month you update it. The line starts with the second month.</p>}
            </CardContent>
          </Card>
        </div>
      </div>

      {usual && usual.byTag.some((t) => t.amount > 0) && <WhereItGoes p={p} go={go} onCategory={onCategory} />}
    </div>
  );
}

function Nudge({ icon, text, action, onClick }: { icon: React.ReactNode; text: string; action: string; onClick: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2.5 py-6 text-center text-xs text-muted-foreground [&>svg]:size-5">
      {icon}
      <p className="max-w-xs">{text}</p>
      <Button size="sm" variant="outline" onClick={onClick}>{action}</Button>
    </div>
  );
}

function InOut({ p }: { p: Picture }) {
  const theme = useChartTheme();
  const m = useMoney();
  const flows = p.flows.slice(-12);
  const bar = { borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom' as const, maxBarThickness: 20, categoryPercentage: 0.7, barPercentage: 0.92 };
  const last = flows[flows.length - 1];
  return (
    <div className="h-44" role="img" aria-label={`Money in and spent, by month. ${monthLabel(last.month, true)}: ${m.short(last.income + last.unsortedIn)} in, ${m.short(last.spent)} spent.`}>
      <Bar
        data={{
          labels: flows.map((f) => monthLabel(f.month)),
          datasets: [
            { label: 'In', data: flows.map((f) => f.income + f.unsortedIn), backgroundColor: GROUP_COLOR.income, ...bar },
            { label: 'Spent', data: flows.map((f) => Math.max(0, f.spent)), backgroundColor: GROUP_COLOR.wants, ...bar },
          ],
        }}
        options={baseOptions<'bar'>(theme, {
          plugins: { tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${m.full(c.parsed.y ?? 0)}`, footer: (items) => (items[0] ? `Kept: ${m.full(flows[items[0].dataIndex].left)}` : '') } } },
          scales: { y: { ticks: { callback: (v) => m.short(Number(v)), maxTicksLimit: 5 } } },
        })}
      />
    </div>
  );
}

function NetLine({ line }: { line: ReturnType<typeof history> }) {
  const theme = useChartTheme();
  const m = useMoney();
  const last = line[line.length - 1];
  return (
    <div className="h-36" role="img" aria-label={`Net worth from ${monthLabel(line[0].month, true)} (${m.short(line[0].net)}) to now (${m.short(last.net)}).`}>
      <Line
        data={{ labels: line.map((x) => monthLabel(x.month)), datasets: [{ label: 'Net worth', data: line.map((x) => x.net), borderColor: theme.primary, backgroundColor: `${theme.primary}1a`, fill: 'origin', borderWidth: 2, tension: 0.25, pointRadius: line.map((_, i) => (i === line.length - 1 ? 4 : 0)), pointHoverRadius: 4, pointBackgroundColor: theme.primary }] }}
        options={baseOptions<'line'>(theme, {
          plugins: { tooltip: { callbacks: { label: (c) => ` Net worth: ${m.full(c.parsed.y ?? 0)}`, footer: (i) => (i[0] ? `Own ${m.short(line[i[0].dataIndex].own)}, owe ${m.short(line[i[0].dataIndex].owe)}` : '') } } },
          scales: { y: { beginAtZero: false, ticks: { callback: (v) => m.short(Number(v)), maxTicksLimit: 4 } } },
        })}
      />
    </div>
  );
}

function WhereItGoes({ p, go, onCategory }: { p: Picture; go: (t: FinanceTab) => void; onCategory: (tag: string) => void }) {
  const m = useMoney();
  const usual = p.usual!;
  const spending = usual.byTag.map((t) => ({ ...t, tag: p.tagById.get(t.tag)! })).filter((t) => t.tag && (t.tag.group === 'needs' || t.tag.group === 'wants') && t.amount > 0);
  // One category more than fits is shown by its name: a line for "1 smaller category" says less.
  const fits = spending.length === 11 ? 11 : 10;
  const top = spending.slice(0, fits);
  const rest = spending.slice(fits).reduce((n, t) => n + t.amount, 0);
  const most = Math.max(...spending.map((t) => t.amount), usual.unsorted, 1);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Where it goes <span className="font-normal text-muted-foreground">in a usual month ({m.short(usual.spent)})</span>
        </CardTitle>
        <div className="flex items-center gap-3">
          <ChartLegend items={[{ label: 'Needs', color: GROUP_COLOR.needs }, { label: 'Wants', color: GROUP_COLOR.wants }]} />
          <Button variant="ghost" size="sm" className="-my-1" onClick={() => onCategory('')}>Month by month</Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-x-8 sm:grid-cols-2">
        {top.map((t) => (
          <BarRow key={t.tag.id} label={t.tag.name} value={t.amount} most={most} color={GROUP_COLOR[t.tag.group]} amount={m.short(t.amount)} onClick={() => onCategory(t.tag.id)} />
        ))}
        {rest > 0 && <BarRow label={`${spending.length - fits} smaller categories`} value={rest} most={most} color={GROUP_COLOR.move} amount={m.short(rest)} />}
        {usual.unsorted > 0 && <BarRow label="Not sorted yet" value={usual.unsorted} most={most} color={GROUP_COLOR.unsorted} amount={m.short(usual.unsorted)} onClick={() => go('payments')} />}
      </CardContent>
    </Card>
  );
}

function Start({ onImport, onAdd, onExample }: { onImport: () => void; onAdd: () => void; onExample: () => void }) {
  const steps = [
    { icon: <Landmark />, title: 'Add what you own and owe', text: 'Accounts, funds, retirement money, loans. Round numbers are fine.', button: 'Add the first one', onClick: onAdd },
    { icon: <Upload />, title: 'Import a bank statement', text: 'Excel or CSV from your bank. Sundial sorts most payments itself and asks about the rest.', button: 'Choose a file', onClick: onImport },
    { icon: <Sprout />, title: 'Look ahead', text: 'With those two, Plan shows your cushion, your savings goals and where you are heading.', button: 'See an example first', onClick: onExample },
  ];
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {steps.map((s, i) => (
        <Card key={s.title} className="flex flex-col items-start gap-2 p-4">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-4.5">{s.icon}</span>
          <h2 className="text-sm font-semibold">{s.title}</h2>
          <p className="flex-1 text-xs leading-relaxed text-muted-foreground">{s.text}</p>
          <Button variant={i === 0 ? 'default' : 'outline'} onClick={s.onClick}>{s.button}</Button>
        </Card>
      ))}
    </div>
  );
}
