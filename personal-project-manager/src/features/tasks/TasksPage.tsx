import { useEffect, useMemo } from 'react';
import { CheckSquare, KanbanSquare, Table2 } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { TaskFilterBar } from '@/components/common/TaskFilterBar';
import { NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { TaskTable, type GroupBy } from './TaskTable';
import { KanbanBoard } from './KanbanBoard';
import { useWorkspace } from '@/hooks/useData';
import { navigate, useRoute } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { applyTaskFilter, DEFAULT_SORT, EMPTY_FILTER, SMART_VIEWS, sortTasks } from '@/lib/filters';
import { QuickCaptureBar } from '@/components/common/QuickCaptureBar';
import type { TaskFilter, TaskSort } from '@/types/models';
import { formatHours, pluralize, sum } from '@/lib/utils';

/**
 * All tasks, as a table or a board (one page; the old Board page link, #/board, opens it as a board).
 * New tasks come from the capture bar here or the top bar's New task button.
 */
export function TasksPage() {
  const { tasks, projects } = useWorkspace();
  const route = useRoute();
  const [view, setView] = usePersistentState<'table' | 'kanban'>('tasks-view', 'table');
  const layoutParam = route.query.get('layout');
  useEffect(() => {
    if (layoutParam === 'board') {
      setView('kanban');
      navigate('tasks');
    }
  }, [layoutParam, setView]);
  const [groupBy, setGroupBy] = usePersistentState<GroupBy>('tasks-group', 'project');
  const [filter, setFilter] = usePersistentState<TaskFilter>('tasks-filter', EMPTY_FILTER);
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

  const visible = useMemo(() => sortTasks(applyTaskFilter(tasks, filter, projects), sort, projects), [tasks, filter, sort, projects]);
  const open = visible.filter((t) => t.status !== 'done');

  return (
    <div>
      <PageHeader
        icon={<CheckSquare />}
        title="Tasks"
        description={`${pluralize(visible.length, 'task')} · ${open.length} open · ${formatHours(sum(open.map((t) => t.estimatedHours)))} remaining estimate`}
        actions={
          <>
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: 'table', label: 'Table', icon: <Table2 /> },
                { value: 'kanban', label: 'Board', icon: <KanbanSquare /> },
              ]}
            />
            {view === 'table' && (
              <div className="flex items-center gap-1.5">
                <NativeSelect
                  aria-label="Group by"
                  className="w-40 whitespace-nowrap"
                  value={groupBy}
                  onChange={setGroupBy}
                  options={[
                    { value: 'project', label: 'Group: Project' },
                    { value: 'status', label: 'Group: Status' },
                    { value: 'priority', label: 'Group: Priority' },
                    { value: 'none', label: 'No grouping' },
                  ]}
                />
              </div>
            )}
          </>
        }
      />
      <QuickCaptureBar className="mb-3" />
      <div className="mb-4">
        <TaskFilterBar filter={filter} onFilter={setFilter} sort={sort} onSort={setSort} hideSort={view === 'kanban'} />
      </div>
      {view === 'table' ? <TaskTable tasks={visible} sort={sort} onSort={setSort} groupBy={groupBy} /> : <KanbanBoard tasks={visible} />}
    </div>
  );
}
