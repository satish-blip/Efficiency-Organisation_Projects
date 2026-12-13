import { useMemo } from 'react';
import { Folder, GanttChartSquare, CircleDot } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { MultiSelect } from '@/components/common/MultiSelect';
import { ProjectDot } from '@/components/common/badges';
import { GanttChart } from './GanttChart';
import { useWorkspace } from '@/hooks/useData';
import { usePersistentState } from '@/hooks/usePersistentState';
import { TASK_STATUS_META } from '@/lib/constants';
import { TASK_STATUSES, type TaskStatus } from '@/types/models';

export function TimelinePage() {
  const { tasks, projects } = useWorkspace();
  const [projectIds, setProjectIds] = usePersistentState<string[]>('timeline-projects', []);
  const [statuses, setStatuses] = usePersistentState<TaskStatus[]>('timeline-statuses', []);
  const visible = useMemo(
    () => tasks.filter((t) => (!projectIds.length || projectIds.includes(t.projectId ?? 'none')) && (!statuses.length || statuses.includes(t.status))),
    [tasks, projectIds, statuses],
  );
  return (
    <div>
      <PageHeader icon={<GanttChartSquare />} title="Timeline" description="Gantt view of every scheduled task, milestone and dependency" />
      <div className="mb-3 flex flex-wrap gap-1.5">
        <MultiSelect
          label="Projects"
          icon={<Folder />}
          options={projects.map((p) => ({ value: p.id, label: <span className="inline-flex items-center gap-2"><ProjectDot color={p.color} />{p.name}</span> }))}
          selected={projectIds}
          onChange={setProjectIds}
        />
        <MultiSelect label="Status" icon={<CircleDot />} options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_META[s].label }))} selected={statuses} onChange={setStatuses} />
      </div>
      <GanttChart tasks={visible} groupByProject />
    </div>
  );
}
