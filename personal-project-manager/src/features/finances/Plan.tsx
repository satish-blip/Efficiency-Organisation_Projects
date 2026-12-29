/** Finances, fourth tab: how money is split, the safety cushion, saving for things, and the years ahead. */
import { useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { Check, Plus, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Progress, Ring } from '@/components/ui/progress';
import { baseOptions, ChartLegend, useChartTheme } from '@/components/common/charts';
import { DeleteButton } from '@/components/common/DeleteButton';
import { saveFinance, saveOne, savePrefs, useFinance } from '@/db/financeRepo';
import { askDelete } from '@/lib/deleteActions';
import { PROJECT_COLORS } from '@/lib/constants';
import { clamp, formatDate, todayISO } from '@/lib/utils';
import { GROUP_COLOR, OWN_META } from '@/lib/finance/categories';
import { outlook, potStatus, yearReached } from '@/lib/finance/sums';
import type { Pot } from '@/types/finance';
import { AmountInput, Dot, spell, useMoney, type Picture } from './parts';

export function Plan({ p }: { p: Picture }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <Split p={p} />
        <Cushion p={p} />
      </div>
      <Pots />
      <Ahead p={p} />
    </div>
  );
}

/* ------------------------------------------------------------------ needs, wants, savings */

const SPLITS = [
  { value: '50-30-20', label: '50 / 30 / 20 (a common start)' },
  { value: '60-20-20', label: '60 / 20 / 20 (high rent)' },
  { value: '50-20-30', label: '50 / 20 / 30 (saving more)' },
  { value: '40-20-40', label: '40 / 20 / 40 (saving a lot)' },
];

function Split({ p }: { p: Picture }) {
  const { split } = useFinance((d) => d.prefs);
  const m = useMoney();
  const u = p.usual;
  const key = `${split.needs}-${split.wants}-${split.savings}`;
  const rows =
    u && u.income > 0
      ? ([
          { id: 'needs', label: 'Needs', about: 'rent, food, bills, loans', value: u.needs, aim: split.needs, over: true },
          { id: 'wants', label: 'Wants', about: 'eating out, shopping, fun', value: u.wants + u.unsorted, aim: split.wants, over: true },
          { id: 'savings', label: 'Kept', about: 'saved, invested or left over', value: u.left, aim: split.savings, over: false },
        ] as const)
      : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>How your money is split</CardTitle>
        <NativeSelect
          className="h-7 w-auto text-xs"
          aria-label="The split you aim for"
          value={key}
          options={SPLITS.some((s) => s.value === key) ? SPLITS : [{ value: key, label: key.replaceAll('-', ' / ') }, ...SPLITS]}
          onChange={(v) => {
            const [needs, wants, savings] = v.split('-').map(Number);
            void savePrefs({ split: { needs, wants, savings } });
          }}
        />
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <div className="space-y-3 pt-1">
            {rows.map((r) => {
              const share = Math.round((r.value / u!.income) * 100);
              const good = r.over ? share <= r.aim : share >= r.aim;
              return (
                <div key={r.id}>
                  <div className="flex items-baseline gap-2 text-[0.8rem]">
                    <Dot color={GROUP_COLOR[r.id]} />
                    <span className="font-medium">{r.label}</span>
                    <span className="hidden text-[0.72rem] text-muted-foreground sm:inline">{r.about}</span>
                    <span className="ml-auto tabular-nums">{m.short(r.value)}</span>
                    <span className="w-24 text-right text-[0.72rem] tabular-nums text-muted-foreground">
                      {good && <Check className="mr-1 inline size-3 text-emerald-600 dark:text-emerald-400" aria-label="Within your aim" />}
                      {share}% <span>of {r.aim}%</span>
                    </span>
                  </div>
                  <div className="relative mt-1.5">
                    <Progress value={clamp(share, 0, 100)} color={GROUP_COLOR[r.id]} size="lg" label={`${r.label}: ${share}% of money in, aim ${r.aim}%`} />
                    <span aria-hidden className="absolute -top-0.5 h-3.5 w-0.5 rounded bg-foreground" style={{ left: `calc(${r.aim}% - 1px)` }} />
                  </div>
                </div>
              );
            })}
            <p className="text-[0.75rem] text-muted-foreground">
              {u!.left < 0
                ? `You spend ${m.short(-u!.left)} more than comes in each month.`
                : u!.left >= (split.savings / 100) * u!.income
                  ? `You keep ${m.short(u!.left)} a month, which meets your aim.`
                  : `Keeping ${m.short((split.savings / 100) * u!.income - u!.left)} more a month would meet your aim.`}
              {u!.unsorted > 0 && ' Payments not sorted yet are counted as wants.'}
            </p>
          </div>
        ) : (
          <p className="py-6 text-center text-xs text-muted-foreground">Import a statement with your income in it to see your split.</p>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ safety cushion */

function Cushion({ p }: { p: Picture }) {
  const { cushionMonths } = useFinance((d) => d.prefs);
  const m = useMoney();
  const ready = p.now.parts.find((x) => x.part === 'ready')!.total;
  const spent = p.usual?.spent ?? 0;
  const aim = spent * cushionMonths;
  const have = spent > 0 ? ready / spent : 0;
  const left = Math.max(0, aim - ready);
  const kept = p.usual?.left ?? 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Safety cushion</CardTitle>
        <NativeSelect className="h-7 w-auto text-xs" aria-label="Months of spending to keep ready" value={String(cushionMonths)} onChange={(v) => void savePrefs({ cushionMonths: Number(v) })} options={[3, 4, 6, 9, 12].map((n) => ({ value: String(n), label: `Aim: ${n} months` }))} />
      </CardHeader>
      <CardContent>
        {spent > 0 ? (
          <div className="flex items-center gap-4 py-1">
            <Ring value={Math.min(100, Math.floor((ready / aim) * 100))} size={92} stroke={9} color={left ? 'var(--primary)' : '#2b9a66'}>
              <span className="text-center text-[0.95rem] leading-tight">{have >= 100 ? '99+' : have.toFixed(1)}<span className="block text-[0.62rem] font-normal text-muted-foreground">months</span></span>
            </Ring>
            <div className="min-w-0 space-y-1 text-[0.8rem]">
              <p>{m.short(ready)} is ready to use, and a usual month costs {m.short(spent)}.</p>
              <p className="text-muted-foreground">
                {left === 0 ? 'Your cushion is full. New savings can go to your goals.' : kept > 0 ? `${m.short(left)} to go. Keeping ${m.short(kept)} a month, that takes ${spell(Math.ceil(left / kept))}.` : `${m.short(left)} to go.`}
              </p>
            </div>
          </div>
        ) : (
          <p className="py-6 text-center text-xs text-muted-foreground">A cushion is money you can reach at once when something breaks or a job ends. Import a statement and Sundial works out how long yours would last.</p>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ saving for things */

const STATE = {
  done: { text: 'Done', tone: 'text-emerald-700 dark:text-emerald-400' },
  'on-track': { text: 'On track', tone: 'text-emerald-700 dark:text-emerald-400' },
  behind: { text: 'Behind', tone: 'text-amber-700 dark:text-amber-400' },
  late: { text: 'Date has passed', tone: 'text-amber-700 dark:text-amber-400' },
  'no-plan': { text: 'Nothing added yet', tone: 'text-muted-foreground' },
} as const;

function Pots() {
  const pots = useFinance((d) => d.pots);
  const m = useMoney();
  const [editing, setEditing] = useState<Pot | 'new' | null>(null);
  const today = todayISO();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Saving for {pots.length > 0 && <span className="ml-1 font-normal tabular-nums text-muted-foreground">{m.short(pots.reduce((n, x) => n + x.saved, 0))} set aside</span>}</CardTitle>
        <Button size="sm" variant="outline" aria-label="Add a savings goal" onClick={() => setEditing('new')}><Plus /> Add a goal</Button>
      </CardHeader>
      <CardContent>
        {pots.length === 0 && <p className="py-5 text-center text-xs text-muted-foreground">A home, a wedding, a holiday, school fees. Say how much and by when, and Sundial works out the monthly amount.</p>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {pots.map((x) => {
            const s = potStatus(x, today);
            return (
              <div key={x.id} className="relative rounded-lg border p-3 hover:border-primary/30">
                <button type="button" onClick={() => setEditing(x)} aria-label={`Change ${x.name}`} className="absolute inset-0 cursor-pointer rounded-lg" />
                <div className="flex items-center gap-2">
                  <Dot color={x.color} />
                  <span className="min-w-0 flex-1 truncate text-[0.82rem] font-semibold" title={x.name}>{x.name}</span>
                  <span className={`text-[0.72rem] font-medium ${STATE[s.state].tone}`}>{STATE[s.state].text}</span>
                  <DeleteButton className="relative -my-1 -mr-1.5" label={`Delete ${x.name}`} onClick={() => void askDelete({ title: `Delete the savings goal “${x.name}”?`, detail: 'The money itself stays under Own and owe.', run: () => saveFinance('delete a savings goal', [], [x.id]), done: `Deleted “${x.name}”` })} />
                </div>
                <Progress value={s.percent} color={x.color} className="my-2" label={`${x.name}: ${s.percent}%`} />
                <p className="text-[0.76rem] tabular-nums">{m.short(x.saved)} <span className="text-muted-foreground">of {m.short(x.target)}{x.by ? ` by ${formatDate(x.by, 'MMM yyyy')}` : ''}</span></p>
                <p className="mt-0.5 text-[0.72rem] text-muted-foreground">
                  {s.state === 'done' ? 'You have it all.' : s.state === 'behind' ? `Needs ${m.short(s.needed!)} a month, you add ${m.short(x.monthly)}.` : s.state === 'no-plan' ? (s.needed ? `Needs ${m.short(s.needed)} a month.` : 'Add a monthly amount to see when.') : `${m.short(x.monthly)} a month${s.months ? `, there in ${spell(s.months)}` : ''}.`}
                </p>
              </div>
            );
          })}
        </div>
      </CardContent>
      {editing && <PotDialog pot={editing === 'new' ? null : editing} count={pots.length} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function PotDialog({ pot, count, onClose }: { pot: Pot | null; count: number; onClose: () => void }) {
  const m = useMoney();
  const [name, setName] = useState(pot?.name ?? '');
  const [target, setTarget] = useState<number | null>(pot?.target ?? null);
  const [saved, setSaved] = useState<number | null>(pot?.saved || null);
  const [monthly, setMonthly] = useState<number | null>(pot?.monthly || null);
  const [by, setBy] = useState(pot?.by ?? '');
  const ok = !!name.trim() && !!target && target > 0;
  const next: Omit<Pot, 'id' | 'createdAt'> = { kind: 'pot', name: name.trim(), target: target ?? 0, saved: Math.max(0, saved ?? 0), monthly: Math.max(0, monthly ?? 0), by: by || null, color: pot?.color ?? PROJECT_COLORS[count % PROJECT_COLORS.length] };
  const s = potStatus({ ...next, id: '', createdAt: '' }, todayISO());
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); if (ok) void saveOne(pot ? 'change a savings goal' : 'add a savings goal', { ...next, id: pot?.id, createdAt: pot?.createdAt }).then(onClose); }}>
          <DialogHeader>
            <DialogTitle>{pot ? pot.name : 'Add a savings goal'}</DialogTitle>
            <DialogDescription>What it would cost in today’s money.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 px-5 pb-4 sm:grid-cols-2">
            <Field label="Saving for" className="sm:col-span-2"><Input autoFocus={!pot} value={name} onChange={(e) => setName(e.target.value)} placeholder="Such as a home deposit" maxLength={80} /></Field>
            <Field label="How much"><AmountInput value={target} onChange={setTarget} placeholder="0" /></Field>
            <Field label="By when"><Input type="date" value={by} onChange={(e) => setBy(e.target.value)} /></Field>
            <Field label="Set aside so far"><AmountInput value={saved} onChange={setSaved} placeholder="0" /></Field>
            <Field label="Added every month"><AmountInput value={monthly} onChange={setMonthly} placeholder={s.needed ? String(Math.ceil(s.needed)) : '0'} /></Field>
            {ok && s.needed !== null && (
              <p className="flex flex-wrap items-center gap-2 text-[0.78rem] sm:col-span-2">
                <Target className="size-4 text-primary" /> {m.full(s.needed)} a month gets you there in time.
                {s.state !== 'on-track' && <Button type="button" size="sm" variant="outline" onClick={() => setMonthly(Math.ceil(s.needed!))}>Use it</Button>}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!ok}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ the years ahead */

function Ahead({ p }: { p: Picture }) {
  const { own, prefs } = useFinance((d) => d);
  const theme = useChartTheme();
  const m = useMoney();
  const planned = own.filter((i) => OWN_META[i.type].part !== null).reduce((n, i) => n + i.monthly, 0);
  const [draftYears, setDraftYears] = useState<number | null>(null);
  const [draftSaving, setDraftSaving] = useState<number | null | undefined>(undefined);
  const years = draftYears ?? prefs.years;
  const saving = (draftSaving === undefined ? prefs.monthlySaving : draftSaving) ?? planned;
  // Drawn to 45 years, so "enough" can be found beyond the years on screen.
  const all = useMemo(() => outlook(own, saving, prefs.inflation, 45), [own, saving, prefs.inflation]);
  const yearly = (p.usual?.spent ?? 0) * 12;
  const enough = yearly * prefs.enoughTimes;
  const reached = enough > 0 ? yearReached(all.expected, enough) : null;
  const start = new Date().getFullYear();
  const cut = (l: number[]) => l.slice(0, years + 1);
  const end = all.expected[years];
  if (all.expected[0] <= 0 && saving <= 0)
    return (
      <Card>
        <CardHeader><CardTitle>The years ahead</CardTitle></CardHeader>
        <CardContent><p className="py-6 text-center text-xs text-muted-foreground">Add your savings under Own and owe, with what goes in each month, to see where they lead.</p></CardContent>
      </Card>
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle>The years ahead <span className="ml-1 font-normal text-muted-foreground">in today’s money</span></CardTitle>
        <ChartLegend items={[{ label: 'Expected', color: theme.primary }, { label: 'What you put in', color: GROUP_COLOR.move }]} />
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="h-64" role="img" aria-label={`Savings in ${years} years: about ${m.short(end)}, between ${m.short(all.careful[years])} and ${m.short(all.hopeful[years])}.`}>
          <Line
            data={{
              labels: cut(all.expected).map((_, i) => String(start + i)),
              datasets: [
                { label: 'If things go well', data: cut(all.hopeful), borderColor: 'transparent', backgroundColor: `${theme.primary}1f`, fill: '+1', pointRadius: 0, pointHoverRadius: 0, tension: 0.25 },
                { label: 'If they go badly', data: cut(all.careful), borderColor: 'transparent', backgroundColor: 'transparent', pointRadius: 0, pointHoverRadius: 0, tension: 0.25 },
                { label: 'Expected', data: cut(all.expected), borderColor: theme.primary, backgroundColor: theme.primary, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.25 },
                { label: 'What you put in', data: cut(all.putIn), borderColor: GROUP_COLOR.move, backgroundColor: GROUP_COLOR.move, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4 },
              ],
            }}
            options={baseOptions<'line'>(theme, { plugins: { tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${m.short(c.parsed.y ?? 0)}` } } }, scales: { y: { ticks: { callback: (v) => m.short(Number(v)), maxTicksLimit: 6 } } } })}
          />
        </div>
        <div className="space-y-3 text-[0.8rem]">
          <div>
            <p className="text-xs text-muted-foreground">In {years} years, about</p>
            <p className="text-2xl font-semibold tabular-nums">{m.short(end)}</p>
            <p className="text-[0.74rem] text-muted-foreground">Between {m.short(all.careful[years])} and {m.short(all.hopeful[years])}{yearly > 0 && `. About ${pluralYears(end / yearly)} of your spending today`}.</p>
          </div>
          <label className="block space-y-1">
            <span className="flex justify-between text-xs font-medium text-muted-foreground"><span>Look ahead</span><span className="tabular-nums">{years} years</span></span>
            <input type="range" min={1} max={40} value={years} aria-label="Years to look ahead" className="w-full accent-[var(--primary)] dark:[color-scheme:dark]" onChange={(e) => setDraftYears(Number(e.target.value))} onPointerUp={() => draftYears !== null && void savePrefs({ years: draftYears })} onBlur={() => draftYears !== null && draftYears !== prefs.years && void savePrefs({ years: draftYears })} />
          </label>
          <Field label="Saved every month" result={saving !== planned && planned > 0 ? `${m.short(planned)} under Own and owe` : undefined}>
            <AmountInput value={saving || null} placeholder="0" onChange={(n) => setDraftSaving(n)} onBlurCapture={() => { if (draftSaving !== undefined && draftSaving !== prefs.monthlySaving) void savePrefs({ monthlySaving: draftSaving }); setDraftSaving(undefined); }} />
          </Field>
          {enough > 0 && (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-[0.76rem] leading-relaxed">
              {reached === 0 ? <><b className="font-semibold">You are there.</b> Your savings are more than {prefs.enoughTimes} times a year’s spending.</> : reached !== null ? <>Around <b className="font-semibold">{start + reached}</b> your savings reach {m.short(enough)}, {prefs.enoughTimes} times a year’s spending. Many planners take that as the point where you could live on them.</> : <>Living on savings alone would take about {m.short(enough)}, {prefs.enoughTimes} times a year’s spending. At this pace that is more than 45 years away.</>}
            </p>
          )}
        </div>
        <p className="text-[0.7rem] text-muted-foreground lg:col-span-2">A sum, not a promise or advice: {all.growth.toFixed(1)}% growth a year before {prefs.inflation}% inflation, and your monthly amount rising with prices. The band is 3 points less and 2 points more. Taxes and loans are left out.</p>
      </CardContent>
    </Card>
  );
}

const pluralYears = (n: number) => (n >= 100 ? 'over 100 years' : n < 1.5 ? `${Math.max(1, Math.round(n * 12))} months` : `${Math.round(n)} years`);
