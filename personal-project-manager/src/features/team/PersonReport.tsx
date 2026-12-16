/** One person's work summary for a period: tasks, on-time rate, load, projects and roles, feedback. */
import { useMemo } from 'react';
import { ArrowLeft, Download, MessageSquarePlus, Pencil, Plus, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { TaskStatusBadge } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import type { TeamData } from '@/hooks/useTeam';
import { navigate } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { feedbackFor, personStats, responsibleId, rolesOn } from '@/lib/team';
import { downloadFile, shortDate, todayISO } from '@/lib/utils';
import { openTask } from '@/store/ui';
import { FEEDBACK_TYPES, FOLLOW_UP, type Person } from '@/types/team';
import { Avatar, MiniBars, PeriodPicker, periodRange, toCsvRows, type PeriodKey } from './ui';

export function PersonReport({ person, team, onEdit, onFeedback }: { person: Person; team: TeamData; onEdit: () => void; onFeedback: () => void }) {
  const { tasks, projects, projectById } = useWorkspace();
  const [periodKey, setPeriodKey] = usePersistentState<PeriodKey>('team-period', 'last30');
  const period = periodRange(periodKey);
  const today = todayISO();
  const stats = useMemo(() => personStats(person.id, tasks, projects, team.meId, period, today), [person.id, tasks, projects, team.meId, period.from, period.to, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const fb = feedbackFor(person.id, team.feedback, period);
  const allFb = feedbackFor(person.id, team.feedback);
  const open = tasks
    .filter((t) => t.status !== 'done' && responsibleId(t, projectById, team.meId) === person.id)
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  const reports = team.people.filter((p) => p.manager_id === person.id);
  const manager = person.manager_id ? team.personById.get(person.manager_id) : undefined;

  const exportCsv = () => {
    const rows: unknown[][] = [
      ['Person', person.name], ['Job title', person.job_title], ['Period', `${period.from} to ${period.to}`],
      ['Open tasks', stats.open], ['Overdue', stats.overdue], ['Done in period', stats.done],
      ['On time %', stats.onTimePct ?? ''], ['Average days late', stats.avgDaysLate ?? ''], ['Average rating', fb.avgRating ?? ''],
      [], ['Open task', 'Project', 'Due', 'Status'],
      ...open.map((t) => [t.title, t.projectId ? projectById.get(t.projectId)?.name : '', t.dueDate ?? '', t.status]),
      [], ['Feedback date', 'Type', 'Rating', 'Comments', 'Follow-up'],
      ...fb.list.map((f) => [f.date, FEEDBACK_TYPES[f.feedback_type], f.rating ?? '', f.comments, f.follow_up_actions]),
    ];
    downloadFile(`${person.name.replace(/\s+/g, '-').toLowerCase()}-report-${today}.csv`, toCsvRows(rows), 'text/csv');
  };

  const stat = (label: string, value: React.ReactNode, tone?: 'red') => (
    <div className="rounded-lg border bg-card px-3 py-2">
      <div className="text-[0.68rem] text-muted-foreground">{label}</div>
      <div className={tone === 'red' ? 'text-lg font-semibold text-red-600 dark:text-red-400' : 'text-lg font-semibold'}>{value}</div>
    </div>
  );

  return (
    <div className="space-y-4 print:space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate('team')} className="print:hidden">
          <ArrowLeft /> Team
        </Button>
        <Avatar name={person.name} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight">{person.name}</h1>
          <p className="text-[0.8rem] text-muted-foreground">
            {person.job_title || 'No title'}
            {person.team_id && ` · ${team.unitById.get(person.team_id)?.name}`}
            {manager && (
              <>
                {' · reports to '}
                <button className="underline-offset-2 hover:underline cursor-pointer" onClick={() => navigate('team', manager.id)}>
                  {manager.name}
                </button>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 print:hidden">
          <PeriodPicker value={periodKey} onChange={setPeriodKey} />
          <Button variant="outline" size="sm" onClick={() => openTask(null, { assigneeId: person.id === team.meId ? null : person.id })}>
            <Plus /> Task
          </Button>
          <Button variant="outline" size="sm" onClick={onFeedback}>
            <MessageSquarePlus /> Feedback
          </Button>
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil /> Edit
          </Button>
          <Button variant="outline" size="icon-sm" onClick={exportCsv} aria-label="Download CSV" title="Download CSV">
            <Download />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => window.print()} aria-label="Print or save as PDF" title="Print or save as PDF">
            <Printer />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {stat('Open now', stats.open)}
        {stat('Overdue', stats.overdue, stats.overdue ? 'red' : undefined)}
        {stat(`Done · ${period.label.toLowerCase()}`, stats.done)}
        {stat('On time', stats.onTimePct == null ? '–' : `${stats.onTimePct}%`)}
        {stat('Avg days late', stats.avgDaysLate ?? '–')}
        {stat('Avg rating', fb.avgRating ? `${fb.avgRating} / 5` : '–')}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold">Load over 8 weeks</h2>
          <MiniBars values={stats.loadByWeek.map((w) => w.open)} labels={stats.loadByWeek.map((w) => w.week)} />
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold">Projects and roles</h2>
          {stats.projectIds.length === 0 && <p className="text-[0.8rem] text-muted-foreground">No team projects yet.</p>}
          <ul className="space-y-1.5">
            {stats.projectIds.map((id) => {
              const p = projectById.get(id);
              if (!p) return null;
              const own = tasks.filter((t) => t.projectId === id);
              const roles = new Set(own.flatMap((t) => rolesOn(t, person.id, projectById, team.meId)));
              if (p.team?.accountableId === person.id) roles.add('A');
              if (p.team?.consulted.includes(person.id)) roles.add('C');
              if (p.team?.informed.includes(person.id)) roles.add('I');
              return (
                <li key={id} className="flex items-center gap-2 text-[0.8rem]">
                  <span className="size-2 rounded-full" style={{ background: p.color }} />
                  <button className="flex-1 truncate text-left hover:underline cursor-pointer" onClick={() => navigate('projects', id)}>
                    {p.name}
                  </button>
                  {(['R', 'A', 'C', 'I'] as const).filter((r) => roles.has(r)).map((r) => (
                    <Badge key={r} tone={r === 'A' ? 'violet' : r === 'R' ? 'blue' : 'gray'} title={{ R: 'Responsible', A: 'Accountable', C: 'Consulted', I: 'Informed' }[r]}>
                      {r}
                    </Badge>
                  ))}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-2 text-sm font-semibold">Open tasks ({open.length})</h2>
        {open.length === 0 ? (
          <p className="text-[0.8rem] text-muted-foreground">Nothing open.</p>
        ) : (
          <ul className="divide-y">
            {open.slice(0, 30).map((t) => (
              <li key={t.id}>
                <button onClick={() => openTask(t.id)} className="flex w-full items-center gap-2 py-1.5 text-left text-[0.8rem] hover:bg-accent/40 cursor-pointer">
                  <span className="flex-1 truncate">{t.title}</span>
                  <span className="hidden text-muted-foreground sm:inline">{t.projectId ? projectById.get(t.projectId)?.name : ''}</span>
                  <span className={t.dueDate && t.dueDate < today ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}>{t.dueDate ? shortDate(t.dueDate) : ''}</span>
                  <TaskStatusBadge status={t.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold">
            Feedback · {period.label.toLowerCase()} <span className="font-normal text-muted-foreground">({allFb.openFollowUps} open follow-ups in total)</span>
          </h2>
          {fb.list.length === 0 && <p className="text-[0.8rem] text-muted-foreground">No feedback in this period.</p>}
          <ul className="space-y-2">
            {fb.list.map((f) => (
              <li key={f.id} className="rounded-lg border p-2 text-[0.8rem]">
                <div className="mb-0.5 flex flex-wrap items-center gap-2 text-[0.7rem] text-muted-foreground">
                  <span>{shortDate(f.date)}</span>
                  <Badge tone="gray">{FEEDBACK_TYPES[f.feedback_type]}</Badge>
                  {f.rating && <span>{'★'.repeat(f.rating)}{'☆'.repeat(5 - f.rating)}</span>}
                  {f.reviewer_id && <span>from {team.nameOf(f.reviewer_id)}</span>}
                </div>
                <p>{f.comments}</p>
                {f.follow_up_actions && (
                  <p className="mt-1 text-[0.72rem] text-muted-foreground">
                    Follow-up: {f.follow_up_actions} · {FOLLOW_UP[f.follow_up_status]}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold">About</h2>
          <dl className="space-y-2 text-[0.8rem]">
            <div>
              <dt className="text-[0.7rem] text-muted-foreground">Skills</dt>
              <dd className="flex flex-wrap gap-1">{person.skills.length ? person.skills.map((s) => <Badge key={s}>{s}</Badge>) : '–'}</dd>
            </div>
            <div>
              <dt className="text-[0.7rem] text-muted-foreground">Areas of responsibility</dt>
              <dd className="whitespace-pre-wrap">{person.responsibilities || '–'}</dd>
            </div>
            {reports.length > 0 && (
              <div>
                <dt className="text-[0.7rem] text-muted-foreground">Direct reports</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {reports.map((r) => (
                    <button key={r.id} onClick={() => navigate('team', r.id)} className="rounded-md bg-muted px-1.5 py-0.5 hover:bg-accent cursor-pointer">
                      {r.name}
                    </button>
                  ))}
                </dd>
              </div>
            )}
            {person.notes && (
              <div>
                <dt className="text-[0.7rem] text-muted-foreground">Notes</dt>
                <dd className="whitespace-pre-wrap">{person.notes}</dd>
              </div>
            )}
          </dl>
        </Card>
      </div>
      <p className="text-[0.7rem] text-muted-foreground">This summary covers work tracked in Orbit only. It is a work summary, not a performance rating.</p>
    </div>
  );
}
