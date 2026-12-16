/** Team report (one row per person under a manager) and project report (team projects). */
import { useMemo, useState } from 'react';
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
import { feedbackFor, loadTone, personStats, raciGaps, subtreeIds } from '@/lib/team';
import { downloadFile, shortDate, todayISO } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { PeriodPicker, periodRange, toCsvRows, type PeriodKey } from './ui';

const TONE_CLASS = { over: 'bg-red-500/10 text-red-800 dark:text-red-300', busy: 'bg-amber-500/10 text-amber-800 dark:text-amber-300', ok: 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' } as const;
const TONE_TEXT = { ok: 'Calm', busy: 'Busy', over: 'Overloaded' } as const;

export function Reports({ team }: { team: TeamData }) {
  const { tasks, projects, progress } = useWorkspace();
  const [periodKey, setPeriodKey] = usePersistentState<PeriodKey>('team-period', 'last30');
  const [rootId, setRootId] = useState(team.meId ?? '');
  const [view, setView] = useState<'people' | 'projects'>('people');
  const period = periodRange(periodKey);
  const today = todayISO();

  const ids = rootId ? [...subtreeIds(rootId, team.people, team.lines)] : team.people.map((p) => p.id);
  const rows = useMemo(
    () =>
      ids
        .map((id) => team.personById.get(id))
        .filter((p): p is NonNullable<typeof p> => !!p)
        .map((p) => ({ p, s: personStats(p.id, tasks, projects, team.meId, period, today), f: feedbackFor(p.id, team.feedback, period) }))
        .sort((a, b) => b.s.overdue - a.s.overdue || b.s.open - a.s.open),
    [ids.join(), tasks, projects, team, period.from, period.to, today], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const teamProjects = projects.filter((p) => p.team && (!rootId || (p.team.accountableId && ids.includes(p.team.accountableId)) || tasks.some((t) => t.projectId === p.id && t.assigneeId && ids.includes(t.assigneeId))));

  const exportCsv = () => {
    const data: unknown[][] =
      view === 'people'
        ? [['Person', 'Job title', 'Open', 'Overdue', 'Done in period', 'On time %', 'Avg days late', 'Avg rating', 'Open follow-ups', 'Load'],
            ...rows.map(({ p, s, f }) => [p.name, p.job_title, s.open, s.overdue, s.done, s.onTimePct ?? '', s.avgDaysLate ?? '', f.avgRating ?? '', f.openFollowUps, TONE_TEXT[loadTone(s.open, s.overdue)]])]
        : [['Project', 'Status', 'Accountable', 'Progress %', 'End date', 'Open tasks', 'Overdue tasks', 'Accountability gaps'],
            ...teamProjects.map((p) => {
              const own = tasks.filter((t) => t.projectId === p.id && t.status !== 'done');
              return [p.name, p.status, team.nameOf(p.team?.accountableId), progress.get(p.id) ?? 0, p.endDate ?? '', own.length, own.filter((t) => t.dueDate && t.dueDate < today).length, raciGaps(p, tasks).join(' ')];
            })];
    downloadFile(`team-${view}-report-${today}.csv`, toCsvRows(data), 'text/csv');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <NativeSelect aria-label="Report" className="w-40" value={view} onChange={setView} options={[{ value: 'people', label: 'People report' }, { value: 'projects', label: 'Project report' }]} />
        <NativeSelect aria-label="Whose team" className="w-52" value={rootId} onChange={setRootId} options={[{ value: '', label: 'Whole organisation' }, ...team.people.filter((p) => team.people.some((x) => x.manager_id === p.id)).map((p) => ({ value: p.id, label: `${p.name}'s team` }))]} />
        <PeriodPicker value={periodKey} onChange={setPeriodKey} />
        <span className="flex-1" />
        <Button variant="outline" size="sm" onClick={exportCsv}>
          <Download /> CSV
        </Button>
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer /> Print / PDF
        </Button>
      </div>

      {view === 'people' ? (
        <>
        {/* Phones: one card per person with the numbers that matter most. */}
        <Card className="divide-y md:hidden">
          {rows.map(({ p, s, f }) => {
            const tone = loadTone(s.open, s.overdue);
            return (
              <button key={p.id} onClick={() => navigate('team', p.id)} className="flex w-full items-center gap-3 p-3 text-left text-[0.8rem] hover:bg-accent/40 cursor-pointer">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-[0.72rem] text-muted-foreground">
                    {s.open} open
                    {s.overdue > 0 && <span className="font-medium text-red-700 dark:text-red-400"> · {s.overdue} late</span>} · {s.done} done
                    {s.onTimePct != null && ` · ${s.onTimePct}% on time`}
                    {f.openFollowUps > 0 && ` · ${f.openFollowUps} follow-ups`}
                  </div>
                </div>
                <span className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-[0.7rem] font-medium', TONE_CLASS[tone])}>{TONE_TEXT[tone]}</span>
              </button>
            );
          })}
        </Card>
        <Card className="overflow-x-auto max-md:hidden" tabIndex={0} role="region" aria-label="People report">
          <table className="w-full min-w-[720px] text-[0.8rem]">
            <thead className="border-b bg-muted/40 text-left text-[0.7rem] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Person</th>
                <th className="px-2 py-2 text-right font-medium">Open</th>
                <th className="px-2 py-2 text-right font-medium">Overdue</th>
                <th className="px-2 py-2 text-right font-medium">Done</th>
                <th className="px-2 py-2 text-right font-medium">On time</th>
                <th className="px-2 py-2 text-right font-medium">Avg late</th>
                <th className="px-2 py-2 text-right font-medium">Rating</th>
                <th className="px-2 py-2 text-right font-medium">Follow-ups</th>
                <th className="px-3 py-2 font-medium">Load</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(({ p, s, f }) => {
                const tone = loadTone(s.open, s.overdue);
                return (
                  <tr key={p.id} className="hover:bg-accent/40 cursor-pointer" onClick={() => navigate('team', p.id)}>
                    <td className="px-3 py-2">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-[0.7rem] text-muted-foreground">{p.job_title}</div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.open}</td>
                    <td className={cn('px-2 py-2 text-right tabular-nums', s.overdue && 'font-semibold text-red-600 dark:text-red-400')}>{s.overdue}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.done}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.onTimePct == null ? '–' : `${s.onTimePct}%`}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{s.avgDaysLate ?? '–'}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.avgRating ?? '–'}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.openFollowUps || '–'}</td>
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
            const gaps = raciGaps(p, tasks);
            const slipped = p.endDate && p.endDate < today && p.status !== 'completed' && p.status !== 'cancelled';
            return (
              <button key={p.id} onClick={() => navigate('projects', p.id)} className="flex w-full flex-wrap items-center gap-3 p-3 text-left text-[0.8rem] hover:bg-accent/40 cursor-pointer">
                <span className="size-2.5 rounded-full" style={{ background: p.color }} />
                <div className="min-w-40 flex-1">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-[0.7rem] text-muted-foreground">
                    Accountable: {team.nameOf(p.team?.accountableId)} · ends {p.endDate ? shortDate(p.endDate) : 'no date'}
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
      <p className="text-[0.7rem] text-muted-foreground">Covers work tracked in Orbit only ({period.label.toLowerCase()}). A work summary, not a performance rating.</p>
    </div>
  );
}
