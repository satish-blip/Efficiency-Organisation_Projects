import { useMemo } from 'react';
import { Folder, GanttChartSquare, CircleDot } from 'lucide-react';
import { Segmented } from '@/components/ui/tabs';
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
  const [show, setShow] = usePersistentState<'both' | 'projects'>('timeline-show', 'both');
  const visibleProjects = useMemo(() => projects.filter((p) => !projectIds.length || projectIds.includes(p.id)), [projects, projectIds]);
  const visible = useMemo(
    () => tasks.filter((t) => (!projectIds.length || projectIds.includes(t.projectId ?? 'none')) && (!statuses.length || statuses.includes(t.status))),
    [tasks, projectIds, statuses],
  );
  return (
    <div>
      <PageHeader icon={<GanttChartSquare />} title="Timeline" description="Gantt view of your projects and their tasks, milestones and dependencies" />
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <Segmented
          value={show}
          onChange={setShow}
          options={[
            { value: 'both', label: 'Projects and tasks' },
            { value: 'projects', label: 'Projects only' },
          ]}
        />
        <MultiSelect
          label="Projects"
          icon={<Folder />}
          options={projects.map((p) => ({ value: p.id, label: <span className="inline-flex items-center gap-2"><ProjectDot color={p.color} />{p.name}</span> }))}
          selected={projectIds}
          onChange={setProjectIds}
        />
        <MultiSelect label="Status" icon={<CircleDot />} options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_META[s].label }))} selected={statuses} onChange={setStatuses} />
      </div>
      <GanttChart tasks={visible} groupByProject projects={visibleProjects} projectsOnly={show === 'projects'} />
    </div>
  );
}
