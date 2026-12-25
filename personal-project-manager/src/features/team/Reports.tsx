/** Team report (one row per person under a manager) and project report (team projects). */
import { printPage } from '@/lib/desktop';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { ProjectStatusBadge } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import type { TeamData } from '@/hooks/useTeam';
import { navigate } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { useSettings } from '@/store/settings';
import { feedbackFor, loadTone, personStats, raciGaps, responsibleId, subtreeIds } from '@/lib/team';
import { downloadFile, shortDate, todayISO } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { PeriodPicker, periodRange, toCsvRows, type PeriodKey } from './ui';

const TONE_CLASS = { over: 'bg-red-500/10 text-red-800 dark:text-red-300', busy: 'bg-amber-500/10 text-amber-800 dark:text-amber-300', ok: 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' } as const;
const TONE_TEXT = { ok: 'Calm', busy: 'Busy', over: 'Overloaded' } as const;

export function Reports({ team }: { team: TeamData }) {
  const { tasks, projects, projectById, progress } = useWorkspace();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const [periodKey, setPeriodKey] = usePersistentState<PeriodKey>('team-period', 'last30');
  const [rootId, setRootId] = useState(team.meId ?? '');
  const rootTouched = useRef(false);
  useEffect(() => {
    if (!rootTouched.current && team.loaded && team.meId && !rootId) {
      setRootId(team.meId);
    }
  }, [team.loaded, team.meId, rootId]);
  const [view, setView] = useState<'people' | 'projects'>('people');
  const period = periodRange(periodKey);
  const today = todayISO();

  const ids = rootId ? [...subtreeIds(rootId, team.people, team.lines)] : team.people.map((p) => p.id);
  const rows = useMemo(
    () =>
      ids
        .map((id) => team.personById.get(id))
        .filter((p): p is NonNullable<typeof p> => !!p)
        .map((p) => ({
          p,
          s: personStats(p.id, tasks, projects, team.meId, period, today, p, weekStartsOn),
          f: feedbackFor(p.id, team.feedback, period),
          allF: feedbackFor(p.id, team.feedback),
        }))
        .sort((a, b) => b.s.overdue - a.s.overdue || b.s.utilizationPct - a.s.utilizationPct || b.s.open - a.s.open),
    [ids.join(), tasks, projects, team, period.from, period.to, today, weekStartsOn], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const teamProjects = projects.filter(
    (p) =>
      p.team &&
      (!rootId ||
        (p.team.accountableId && ids.includes(p.team.accountableId)) ||
        (p.team.members ?? []).some((m) => ids.includes(m.employee_id)) ||
        tasks.some((t) => t.projectId === p.id && ids.includes(responsibleId(t, projectById, team.meId) ?? ''))),
  );

  const summary = useMemo(() => {
    const totalOpen = rows.reduce((acc, r) => acc + r.s.open, 0);
    const totalOverdue = rows.reduce((acc, r) => acc + r.s.overdue, 0);
    const withOnTime = rows.filter((r) => r.s.onTimePct != null);
    const avgOnTime = withOnTime.length ? Math.round(withOnTime.reduce((acc, r) => acc + (r.s.onTimePct ?? 0), 0) / withOnTime.length) : null;
    const avgUtil = rows.length ? Math.round(rows.reduce((acc, r) => acc + r.s.utilizationPct, 0) / rows.length) : 0;
    const overloaded = rows.filter((r) => loadTone(r.s.open, r.s.overdue, r.s.utilizationPct) === 'over').length;
    return { totalOpen, totalOverdue, avgOnTime, avgUtil, overloaded };
  }, [rows]);

  const exportCsv = () => {
    const data: unknown[][] =
      view === 'people'
        ? [['Person', 'Job title', 'Open', 'Overdue', 'Open hrs', 'Capacity hrs', 'Utilization %', 'Done in period', 'On time %', 'Avg days late', 'Avg rating', 'Open follow-ups', 'Load'],
            ...rows.map(({ p, s, f, allF }) => [p.name, p.job_title, s.open, s.overdue, s.openHours, s.capacityHours, `${s.utilizationPct}%`, s.done, s.onTimePct ?? '', s.avgDaysLate ?? '', f.avgRating ?? '', allF.openFollowUps, TONE_TEXT[loadTone(s.open, s.overdue, s.utilizationPct)]])]
        : [['Project', 'Status', 'Accountable', 'Progress %', 'End date', 'Open tasks', 'Overdue tasks', 'Accountability gaps'],
            ...teamProjects.map((p) => {
              const own = tasks.filter((t) => t.projectId === p.id && t.status !== 'done');
              const accName = p.team?.accountableId ? team.nameOf(p.team.accountableId) : 'Unassigned';
              return [p.name, p.status, accName, progress.get(p.id) ?? 0, p.endDate ?? '', own.length, own.filter((t) => t.dueDate && t.dueDate < today).length, raciGaps(p, tasks, team.meId).join(' ')];
            })];
    downloadFile(`team-${view}-report-${today}.csv`, toCsvRows(data), 'text/csv');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <NativeSelect aria-label="Report" className="w-40" value={view} onChange={setView} options={[{ value: 'people', label: 'People report' }, { value: 'projects', label: 'Project report' }]} />
        <NativeSelect
          aria-label="Whose team"
          className="w-52"
          value={rootId}
          onChange={(v) => {
            rootTouched.current = true;
            setRootId(v);
          }}
          options={[{ value: '', label: 'Whole organisation' }, ...team.people.filter((p) => team.people.some((x) => x.manager_id === p.id)).map((p) => ({ value: p.id, label: `${p.name}'s team` }))]}
        />
        <PeriodPicker value={periodKey} onChange={setPeriodKey} />
        <span className="flex-1" />
        <Button variant="outline" size="sm" onClick={exportCsv}>
          <Download /> CSV
        </Button>
        <Button variant="outline" size="sm" onClick={() => void printPage()}>
          <Printer /> Print / PDF
        </Button>
      </div>

      {view === 'people' ? (
        <>
        {/* Team Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <div className="rounded-lg border bg-card px-3 py-2">
            <div className="text-[0.68rem] text-muted-foreground">People</div>
            <div className="text-lg font-semibold tabular-nums">{rows.length}</div>
          </div>
          <div className="rounded-lg border bg-card px-3 py-2">
            <div className="text-[0.68rem] text-muted-foreground">Open tasks</div>
            <div className="text-lg font-semibold tabular-nums">{summary.totalOpen}</div>
          </div>
          <div className="rounded-lg border bg-card px-3 py-2">
            <div className="text-[0.68rem] text-muted-foreground">Overdue</div>
            <div className={cn('text-lg font-semibold tabular-nums', summary.totalOverdue > 0 && 'text-red-600 dark:text-red-400')}>{summary.totalOverdue}</div>
          </div>
          <div className="rounded-lg border bg-card px-3 py-2">
            <div className="text-[0.68rem] text-muted-foreground">Avg on-time</div>
            <div className="text-lg font-semibold tabular-nums">{summary.avgOnTime == null ? '—' : `${summary.avgOnTime}%`}</div>
          </div>
          <div className="rounded-lg border bg-card px-3 py-2">
            <div className="text-[0.68rem] text-muted-foreground">Avg utilization</div>
            <div className={cn('text-lg font-semibold tabular-nums', summary.overloaded > 0 && 'text-amber-700 dark:text-amber-400')}>
              {summary.avgUtil}%{summary.overloaded > 0 && <span className="ml-1 text-[0.68rem] font-normal text-red-600 dark:text-red-400">({summary.overloaded} over)</span>}
            </div>
          </div>
        </div>
        {/* Phones: one card per person with the numbers that matter most. */}
        <Card className="divide-y md:hidden">
          {rows.map(({ p, s, allF }) => {
            const tone = loadTone(s.open, s.overdue, s.utilizationPct);
            return (
              <button key={p.id} onClick={() => navigate('team', p.id)} className="flex w-full items-center gap-3 p-3 text-left text-[0.8rem] hover:bg-accent/40 cursor-pointer">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-[0.72rem] text-muted-foreground">
                    {s.open} open ({s.openHours}h / {s.capacityHours}h)
                    {s.overdue > 0 && <span className="font-medium text-red-700 dark:text-red-400"> · {s.overdue} late</span>} · {s.done} done
                    {s.onTimePct != null && ` · ${s.onTimePct}% on time`}
                    {allF.openFollowUps > 0 && ` · ${allF.openFollowUps} follow-ups`}
                  </div>
                </div>
                <span className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-[0.7rem] font-medium', TONE_CLASS[tone])}>{TONE_TEXT[tone]}</span>
              </button>
            );
          })}
        </Card>
        <Card className="overflow-x-auto max-md:hidden" tabIndex={0} role="region" aria-label="People report">
          <table className="w-full min-w-[820px] text-[0.8rem]">
            <thead className="border-b bg-muted/40 text-left text-[0.7rem] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Person</th>
                <th className="px-2 py-2 text-right font-medium">Open</th>
                <th className="px-2 py-2 text-right font-medium">Overdue</th>
                <th className="px-2 py-2 font-medium">Capacity / Load</th>
                <th className="px-2 py-2 text-right font-medium">Done</th>
                <th className="px-2 py-2 text-right font-medium">On time</th>
                <th className="px-2 py-2 text-right font-medium">Avg late</th>
                <th className="px-2 py-2 text-right font-medium">Rating</th>
                <th className="px-2 py-2 text-right font-medium">Follow-ups</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(({ p, s, f, allF }) => {
                const tone = loadTone(s.open, s.overdue, s.utilizationPct);
                return (
                  <tr key={p.id} className="hover:bg-accent/40 cursor-pointer" onClick={() => navigate('team', p.id)}>
                    <td className="px-3 py-2">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-[0.7rem] text-muted-foreground">{p.job_title}</div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.open}</td>
                    <td className={cn('px-2 py-2 text-right tabular-nums', s.overdue && 'font-semibold text-red-600 dark:text-red-400')}>{s.overdue}</td>
                    <td className="w-36 px-2 py-2">
                      <div className="flex items-center justify-between text-[0.68rem] tabular-nums text-muted-foreground">
                        <span>{s.openHours}h / {s.capacityHours}h</span>
                        <span className={cn(s.utilizationPct > 100 && 'font-semibold text-red-600 dark:text-red-400')}>{s.utilizationPct}%</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn('h-full rounded-full', s.utilizationPct > 100 ? 'bg-red-500' : s.utilizationPct > 75 ? 'bg-amber-500' : 'bg-emerald-500')}
                          style={{ width: `${Math.min(100, s.utilizationPct)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.done}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.onTimePct == null ? '—' : `${s.onTimePct}%`}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.avgDaysLate == null ? '—' : `${s.avgDaysLate}d`}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.avgRating ?? '—'}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{allF.openFollowUps || '—'}</td>
                    <td className="px-3 py-2">
                      <span className={cn('rounded-md px-1.5 py-0.5 text-[0.7rem] font-medium', TONE_CLASS[tone])}>
                        {TONE_TEXT[tone]}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        </>
      ) : (
        <Card className="divide-y">
          {teamProjects.length === 0 && <p className="p-4 text-[0.8rem] text-muted-foreground">No team projects yet. Tick "Team project" when you create or edit a project.</p>}
          {teamProjects.map((p) => {
            const own = tasks.filter((t) => t.projectId === p.id && t.status !== 'done');
            const late = own.filter((t) => t.dueDate && t.dueDate < today).length;
            const gaps = raciGaps(p, tasks, team.meId);
            const slipped = p.endDate && p.endDate < today && p.status !== 'completed' && p.status !== 'cancelled';
            const accName = p.team?.accountableId ? team.nameOf(p.team.accountableId) : 'Unassigned';
            return (
              <button key={p.id} onClick={() => navigate('projects', p.id)} className="flex w-full flex-wrap items-center gap-3 p-3 text-left text-[0.8rem] hover:bg-accent/40 cursor-pointer">
                <span className="size-2.5 rounded-full" style={{ background: p.color }} />
                <div className="min-w-40 flex-1">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-[0.7rem] text-muted-foreground">
                    Accountable: {accName} · ends {p.endDate ? shortDate(p.endDate) : 'no date'}
                    {slipped && <span className="font-medium text-red-600 dark:text-red-400"> · past its end date</span>}
                  </div>
                  {gaps.length > 0 && <div className="text-[0.7rem] text-amber-800 dark:text-amber-300">{gaps.join(' ')}</div>}
                </div>
                <ProjectStatusBadge status={p.status} />
                <div className="w-32">
                  <Progress value={progress.get(p.id) ?? 0} size="sm" />
                </div>
                <span className="w-28 text-right tabular-nums text-muted-foreground">
                  {own.length} open{late > 0 && <span className="text-red-600 dark:text-red-400"> · {late} late</span>}
                </span>
              </button>
            );
          })}
        </Card>
      )}
      <p className="text-[0.7rem] text-muted-foreground">Covers work tracked in Sundial only ({period.label.toLowerCase()}). A work summary, not a performance rating.</p>
    </div>
  );
}
