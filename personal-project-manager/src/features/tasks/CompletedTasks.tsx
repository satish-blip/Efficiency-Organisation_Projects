import { useMemo, useState } from 'react';
import { CheckCheck, FileSpreadsheet, Search } from 'lucide-react';
import { PriorityBadge, ProjectDot } from '@/components/common/badges';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty';
import { Input, NativeSelect } from '@/components/ui/input';
import { useWorkspace } from '@/hooks/useData';
import { usePersistentState } from '@/hooks/usePersistentState';
import { useTeam } from '@/hooks/useTeam';
import { COMPLETED_RANGES, completedItems, completedRange, completedSheet, onTimeLabel, type CompletedRangeKey, type DayRange } from '@/lib/completed';
import { EXCEL_BOM, toCSV } from '@/lib/csv';
import { cn, downloadFile, formatDate, formatHours, pluralize, sum, toISODate } from '@/lib/utils';
import { useSettings } from '@/store/settings';
import { openTask } from '@/store/ui';
import type { Task } from '@/types/models';

const PAGE_SIZE = 100;

/** Everything ticked off in a period, newest first, with an export for Excel. */
export function CompletedTasks({ tasks }: { tasks: Task[] }) {
  const { projects, goals, projectById } = useWorkspace();
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const teamMode = useSettings((s) => s.teamMode);
  const team = useTeam();
  const [rangeKey, setRangeKey] = usePersistentState<CompletedRangeKey>('tasks-completed-range', 'this-month');
  const [custom, setCustom] = usePersistentState<DayRange>('tasks-completed-dates', { from: null, to: null });
  const [projectId, setProjectId] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const today = toISODate(new Date());
  const range = useMemo(() => completedRange(rangeKey, custom, weekStartsOn), [rangeKey, custom, weekStartsOn, today]);
  const items = useMemo(() => completedItems(tasks, range, { search, projectId }), [tasks, range, search, projectId]);
  const dated = items.filter((i) => i.lateDays !== null);
  const onTime = dated.filter((i) => i.lateDays === 0).length;
  const span =
    range.from && range.to
      ? `${formatDate(range.from)} – ${formatDate(range.to)}`
      : range.from
        ? `Since ${formatDate(range.from)}`
        : range.to
          ? `Up to ${formatDate(range.to)}`
          : 'All time';

  const pickRange = (key: CompletedRangeKey) => {
    // Start the date boxes from what is on screen, so changing one end is enough.
    if (key === 'custom' && !custom.from && !custom.to) setCustom(range);
    setRangeKey(key);
    setLimit(PAGE_SIZE);
  };
  const exportExcel = () => {
    const { columns, rows } = completedSheet(items, projects, goals, teamMode ? team.nameOf : undefined);
    const name = range.from || range.to ? [range.from, range.to].filter(Boolean).join('-to-') : `all-time-${today}`;
    downloadFile(`sundial-completed-${name}.csv`, EXCEL_BOM + toCSV(rows, columns), 'text/csv');
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 no-print">
        <NativeSelect aria-label="Completed in" className="w-36 max-sm:h-9 max-sm:flex-1" value={rangeKey} onChange={pickRange} options={COMPLETED_RANGES} />
        {rangeKey === 'custom' && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground max-sm:w-full">
            <Input type="date" className="h-8 w-36 max-sm:h-9 max-sm:min-w-0 max-sm:flex-1" aria-label="Completed from" value={custom.from ?? ''} onChange={(e) => setCustom({ ...custom, from: e.target.value || null })} />
            to
            <Input type="date" className="h-8 w-36 max-sm:h-9 max-sm:min-w-0 max-sm:flex-1" aria-label="Completed to" value={custom.to ?? ''} onChange={(e) => setCustom({ ...custom, to: e.target.value || null })} />
          </div>
        )}
        <NativeSelect
          aria-label="Project"
          className="w-44 max-sm:h-9 max-sm:flex-1"
          value={projectId}
          onChange={setProjectId}
          options={[{ value: '', label: 'All projects' }, ...projects.map((p) => ({ value: p.id, label: p.name })), { value: 'none', label: 'No project' }]}
        />
        <div className="relative max-sm:w-full">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search completed…" className="h-8 w-48 pl-7 max-sm:h-9 max-sm:w-full" aria-label="Search completed tasks" />
        </div>
        <Button variant="outline" className="sm:ml-auto max-sm:w-full" disabled={items.length === 0} onClick={exportExcel} title="Download this list as a spreadsheet (CSV) that opens in Excel">
          <FileSpreadsheet /> Export to Excel
        </Button>
      </div>

      <p className="mb-2 text-[0.8rem] text-muted-foreground tabular-nums" role="status">
        <span className="font-medium text-foreground">{span}</span> · {pluralize(items.length, 'task')} completed
        {dated.length > 0 && ` · ${onTime} of ${dated.length} on time`}
        {items.length > 0 && ` · ${formatHours(sum(items.map((i) => i.task.estimatedHours)))} estimated`}
      </p>

      {items.length === 0 ? (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon={<CheckCheck />}
            title="Nothing completed here"
            description={search || projectId ? 'Try another project or search, or a longer period.' : 'Tasks you tick off in this period will be listed here.'}
            action={
              rangeKey !== 'all' && (
                <Button variant="outline" onClick={() => pickRange('all')}>
                  Show all time
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-[var(--shadow-soft)]">
          <table className="w-full text-[0.8rem]">
            <thead className="bg-muted/40 text-left text-[0.7rem] text-muted-foreground">
              <tr>
                <th className="w-32 px-4 py-2 font-medium max-sm:w-24 max-sm:px-3">Completed</th>
                <th className="px-3 py-2 font-medium">Task</th>
                <th className="px-3 py-2 font-medium max-sm:hidden">Project</th>
                <th className="px-3 py-2 font-medium max-md:hidden">Priority</th>
                <th className="px-3 py-2 font-medium max-sm:hidden">Due</th>
                <th className="px-4 py-2 font-medium max-sm:hidden">On time</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.slice(0, limit).map(({ task: t, day, lateDays }) => {
                const project = t.projectId ? projectById.get(t.projectId) : undefined;
                const late = lateDays !== null && lateDays > 0;
                return (
                  <tr key={t.id} className="hover:bg-accent/40">
                    <td className="whitespace-nowrap px-4 py-2 align-top tabular-nums text-muted-foreground max-sm:px-3">{day ? formatDate(day) : 'No date'}</td>
                    <td className="px-3 py-2 align-top">
                      <button type="button" onClick={() => openTask(t.id)} className="text-left font-medium break-words hover:underline cursor-pointer">
                        {t.title}
                      </button>
                      <div className="mt-0.5 text-[0.72rem] text-muted-foreground sm:hidden">
                        {[project?.name, onTimeLabel(lateDays)].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td className="px-3 py-2 align-top max-sm:hidden">
                      {project && (
                        <span className="inline-flex items-center gap-2">
                          <ProjectDot color={project.color} /> {project.name}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 align-top max-md:hidden">
                      <PriorityBadge priority={t.priority} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums text-muted-foreground max-sm:hidden">{formatDate(t.dueDate)}</td>
                    <td className={cn('whitespace-nowrap px-4 py-2 align-top max-sm:hidden', late ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground')}>{onTimeLabel(lateDays)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {items.length > limit && (
            <button type="button" onClick={() => setLimit(limit + PAGE_SIZE)} className="flex h-9 w-full items-center justify-center border-t bg-muted/20 text-xs font-medium text-primary hover:bg-accent/40 cursor-pointer">
              Show {Math.min(PAGE_SIZE, items.length - limit)} more ({items.length - limit} remaining)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
