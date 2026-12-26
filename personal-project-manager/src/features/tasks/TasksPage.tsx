import { useEffect, useMemo } from 'react';
import { CheckCheck, CheckSquare, GitFork, KanbanSquare, Table2 } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { TaskFilterBar } from '@/components/common/TaskFilterBar';
import { NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { TaskTable, type GroupBy } from './TaskTable';
import { KanbanBoard } from './KanbanBoard';
import { CompletedTasks } from './CompletedTasks';
import { TaskFlowChart } from './TaskFlowChart';
import { useWorkspace } from '@/hooks/useData';
import { navigate, useRoute } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { applyTaskFilter, DEFAULT_SORT, EMPTY_FILTER, SMART_VIEWS, sortTasks, workScope } from '@/lib/filters';
import { QuickCaptureBar } from '@/components/common/QuickCaptureBar';
import type { TaskFilter, TaskSort } from '@/types/models';
import { formatHours, pluralize, sum } from '@/lib/utils';
import { useSettings } from '@/store/settings';
import { useTeam } from '@/hooks/useTeam';
import { subtreeIds } from '@/lib/team';

/**
 * All tasks, as a table, a board or a flow chart, plus the ones already completed (one page; the old
 * Board page link, #/board, opens it as a board, and #/tasks?layout=completed opens Completed).
 * New tasks come from the capture bar here or the top bar's New task button.
 */
export function TasksPage() {
  const { tasks, projects, goals } = useWorkspace();
  const route = useRoute();
  const [view, setView] = usePersistentState<'table' | 'kanban' | 'flow' | 'completed'>('tasks-view', 'table');
  const layoutParam = route.query.get('layout');
  useEffect(() => {
    if (layoutParam === 'board' || layoutParam === 'completed') {
      setView(layoutParam === 'board' ? 'kanban' : 'completed');
      navigate('tasks');
    }
  }, [layoutParam, setView]);
  const [groupBy, setGroupBy] = usePersistentState<GroupBy>('tasks-group', 'project');
  const [savedFilter, setFilter] = usePersistentState<TaskFilter>('tasks-filter', EMPTY_FILTER);
  // The filter is remembered between visits: projects and goals deleted since are left out of it.
  const filter = useMemo(() => {
    const { goalIds, projectIds } = workScope(savedFilter.goalIds ?? [], savedFilter.projectIds, goals, projects);
    return { ...savedFilter, goalIds, projectIds };
  }, [savedFilter, goals, projects]);
  const [sort, setSort] = usePersistentState<TaskSort>('tasks-sort', DEFAULT_SORT);

  // Deep links from the dashboard: #/tasks?view=smart:overdue or ?project=<id>
  const viewParam = route.query.get('view');
  const projectParam = route.query.get('project');
  useEffect(() => {
    const smart = SMART_VIEWS.find((v) => v.id === viewParam);
    if (smart) {
      const b = smart.build();
      setFilter(b.filter);
      setSort(b.sort);
    } else if (projectParam) {
      setFilter({ ...EMPTY_FILTER, projectIds: [projectParam] });
    }
  }, [viewParam, projectParam, setFilter, setSort]);

  // Team mode: "Who" narrows to me, my team or one person. Personal mode shows every task as before.
  const teamMode = useSettings((s) => s.teamMode);
  const team = useTeam();
  const [who, setWho] = usePersistentState<string>('tasks-who', '');
  const whoIds = useMemo(() => {
    if (!teamMode || !who) return null;
    if (who === 'me') return new Set<string | null>([null, team.meId]);
    if (who === 'team') return team.meId ? new Set<string | null>([...subtreeIds(team.meId, team.people, team.lines)].filter((x) => x !== team.meId)) : new Set<string | null>(team.people.map((p) => p.id));
    return new Set<string | null>([who]);
  }, [teamMode, who, team]);
  const mine = useMemo(() => (whoIds ? tasks.filter((t) => whoIds.has(t.assigneeId ?? null)) : tasks), [tasks, whoIds]);
  const visible = useMemo(
    () => sortTasks(applyTaskFilter(mine, filter, projects, goals), sort, projects, goals),
    [mine, filter, sort, projects, goals],
  );
  const effectiveGroup: GroupBy = !teamMode && groupBy === 'assignee' ? 'project' : groupBy;
  const open = visible.filter((t) => t.status !== 'done');

  return (
    <div>
      <PageHeader
        icon={<CheckSquare />}
        title="Tasks"
        guide={view === 'completed' ? 'Everything ticked off, newest first' : undefined}
        description={view === 'completed' ? undefined : `${pluralize(visible.length, 'task')} · ${open.length} open · ${formatHours(sum(open.map((t) => t.estimatedHours)))} remaining estimate`}
        actions={
          <>
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: 'table', label: 'Table', icon: <Table2 /> },
                { value: 'kanban', label: 'Board', icon: <KanbanSquare /> },
                { value: 'flow', label: 'Flow', icon: <GitFork /> },
                { value: 'completed', label: 'Completed', icon: <CheckCheck /> },
              ]}
            />
            {teamMode && (
              <NativeSelect
                aria-label="Who"
                className="w-40"
                value={who}
                onChange={setWho}
                options={[{ value: '', label: 'Who: Everyone' }, { value: 'me', label: 'Who: Me' }, { value: 'team', label: 'Who: My team' }, ...team.people.filter((p) => p.id !== team.meId).map((p) => ({ value: p.id, label: p.name }))]}
              />
            )}
            {view === 'table' && (
              <div className="flex items-center gap-1.5">
                <NativeSelect
                  aria-label="Group by"
                  className="w-40 whitespace-nowrap"
                  value={effectiveGroup}
                  onChange={setGroupBy}
                  options={[
                    { value: 'project', label: 'Group: Project' },
                    { value: 'status', label: 'Group: Status' },
                    { value: 'priority', label: 'Group: Priority' },
                    ...(teamMode ? [{ value: 'assignee' as const, label: 'Group: Person' }] : []),
                    { value: 'none', label: 'No grouping' },
                  ]}
                />
              </div>
            )}
          </>
        }
      />
      {view !== 'completed' && (
        <>
          <QuickCaptureBar className="mb-3" />
          <div className="mb-3">
            <TaskFilterBar filter={filter} onFilter={setFilter} sort={sort} onSort={setSort} hideSort={view !== 'table'} />
          </div>
        </>
      )}
      {view === 'completed' ? (
        <CompletedTasks tasks={mine} />
      ) : view === 'table' ? (
        <TaskTable tasks={visible} sort={sort} onSort={setSort} groupBy={effectiveGroup} />
      ) : view === 'kanban' ? (
        <KanbanBoard tasks={visible} />
      ) : (
        <TaskFlowChart tasks={visible} />
      )}
    </div>
  );
}
