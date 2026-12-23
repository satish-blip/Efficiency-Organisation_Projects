import type { ReactNode } from 'react';
import { AddRow, AddTile } from '@/components/common/AddHere';
import { draggableProps, useDragging, useDropTarget } from '@/lib/drag';
import { pickHandoverFile } from '@/components/forms/HandoverImportDialog';
import { openMerge } from '@/components/forms/MergeDialog';
import { linkNoteToProject, moveTaskToProject } from '@/lib/dropActions';
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDownUp, CalendarDays, CircleDot, FileInput, Flag, FolderKanban, LayoutGrid, Layers, List, Merge, Pencil, Plus, Search, Workflow } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { MultiSelect } from '@/components/common/MultiSelect';
import { PriorityBadge, ProjectStatusBadge, RepeatBadge, TagList } from '@/components/common/badges';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Progress, Ring } from '@/components/ui/progress';
import { Segmented } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty';
import { useWorkspace } from '@/hooks/useData';
import { navigate, useRoute } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { openProject } from '@/store/ui';
import { updateProject } from '@/db/repository';
import { askDeleteProject } from '@/lib/deleteActions';
import { DeleteButton } from '@/components/common/DeleteButton';
import { setActiveSelection } from '@/store/clipboard';
import { PRIORITY_META, PROJECT_STATUS_META } from '@/lib/constants';
import { PRIORITY_RANK } from '@/lib/priority';
import { PRIORITIES, PROJECT_CATEGORIES, PROJECT_STATUSES, type Priority, type Project, type ProjectCategory, type ProjectStatus } from '@/types/models';
import { cn, daysUntil, pluralize, shortDate } from '@/lib/utils';
import { ACTIVE_PROJECT_STATUSES, isActiveProject, isOverdue } from '@/lib/metrics';

type ProjectSort = 'priority' | 'deadline' | 'progress' | 'name' | 'created' | 'risk';

interface ProjectFilter {
  search: string;
  statuses: ProjectStatus[];
  categories: ProjectCategory[];
  priorities: Priority[];
  tags: string[];
  owners: string[];
}

const EMPTY: ProjectFilter = { search: '', statuses: [], categories: [], priorities: [], tags: [], owners: [] };

/**
 * Projects can be picked up (drop one on a goal, or on the dock to change its status), and take
 * tasks (moved into the project), notes (linked to it) and other projects (merged into it).
 * Projects follow the chosen sort, so there is no order to change by dragging.
 */
function ProjectDrop({ project, row, onClick, children }: { project: Project; row?: boolean; onClick?: () => void; children: ReactNode }) {
  const drop = useDropTarget({
    accept: ['task', 'note', 'project'],
    canDrop: (item) => item.id !== project.id,
    onDrop: (item) => {
      if (item.kind === 'project') openMerge('project', item.id, project.id);
      else void (item.kind === 'task' ? moveTaskToProject(item.id, project.id) : linkNoteToProject(item.id, project.id));
    },
  });
  const merging = useDragging()?.kind === 'project' && drop.over;
  const props = { ...drop.props, ...draggableProps({ kind: 'project', id: project.id, label: project.name }), 'data-drop-project': project.name };
  const ring = cn(drop.active && 'outline-1 outline-dashed outline-primary/40', drop.over && 'outline-2 outline-solid outline-primary bg-primary/5');
  if (row)
    return (
      <tr {...props} onClick={onClick} className={cn('cursor-pointer hover:bg-accent/40', ring)}>
        {children}
      </tr>
    );
  return (
    <div {...props} className={cn('relative min-w-0 rounded-xl transition-all [&>button:first-child]:h-full [&>button:first-child]:w-full', ring, drop.over && 'scale-[1.01]')}>
      {children}
      <DeleteButton label={`Delete ${project.name}`} className="absolute bottom-3.5 right-1.5 z-10" onClick={() => void askDeleteProject(project.id)} />
      {merging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 rounded-xl bg-primary/90 p-3 text-center text-xs font-semibold text-primary-foreground" data-merge-hint>
          <Merge className="size-5" />
          <span className="line-clamp-2">Merge into {project.name}</span>
        </div>
      )}
    </div>
  );
}

function InlineProjectName({ project, className }: { project: Project; className?: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(project.name);
  useEffect(() => setDraft(project.name), [project.name]);
  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== project.name) void updateProject(project.id, { name: trimmed });
    else setDraft(project.name);
  };
  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            setDraft(project.name);
            setEditing(false);
          }
        }}
        className="w-full rounded bg-background px-1 text-[0.9rem] font-semibold outline-none ring-1 ring-primary"
        aria-label="Rename project"
      />
    );
  }
  return (
    <span className={cn('group/pn inline-flex min-w-0 max-w-full items-center gap-1', className)}>
      <span className="truncate">{project.name}</span>
      <span
        role="button"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
        className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover/pn:opacity-100 group-hover:opacity-100 cursor-pointer"
        aria-label={`Rename ${project.name}`}
        title="Rename project"
      >
        <Pencil className="size-3" />
      </span>
    </span>
  );
}

export function ProjectsPage() {
  const { projects, tasks, progress, tags } = useWorkspace();
  const route = useRoute();
  const [layout, setLayout] = usePersistentState<'grid' | 'list'>('projects-layout', 'grid');
  const [sort, setSort] = usePersistentState<ProjectSort>('projects-sort', 'priority');
  const [filter, setFilter] = usePersistentState<ProjectFilter>('projects-filter', EMPTY);
  // ?status=active-set is the one "active" definition used everywhere (see ACTIVE_PROJECT_STATUSES).
  const statusParam = route.query.get('status');
  const effective = statusParam
    ? { ...filter, statuses: statusParam === 'active-set' ? [...ACTIVE_PROJECT_STATUSES] : [statusParam as ProjectStatus] }
    : filter;
  const set = (patch: Partial<ProjectFilter>) => {
    if (statusParam) navigate('projects');
    setFilter({ ...effective, ...patch });
  };

  const stats = useMemo(() => {
    const m = new Map<string, { open: number; overdue: number; total: number }>();
    projects.forEach((p) => {
      const own = tasks.filter((t) => t.projectId === p.id);
      m.set(p.id, { total: own.length, open: own.filter((t) => t.status !== 'done').length, overdue: own.filter((t) => isOverdue(t)).length });
    });
    return m;
  }, [projects, tasks]);

  const visible = useMemo(() => {
    const q = effective.search.toLowerCase();
    const list = projects.filter(
      (p) =>
        (!q || `${p.name} ${p.description} ${p.tags.join(' ')}`.toLowerCase().includes(q)) &&
        (!effective.statuses.length || effective.statuses.includes(p.status)) &&
        (!effective.categories.length || effective.categories.includes(p.category)) &&
        (!effective.priorities.length || effective.priorities.includes(p.priority)) &&
        (!effective.tags.length || effective.tags.some((t) => p.tags.includes(t))) &&
        (!effective.owners.length || effective.owners.includes(p.owner)),
    );
    const key = (p: Project): number | string => {
      switch (sort) {
        case 'priority':
          return -PRIORITY_RANK[p.priority];
        case 'deadline':
          return p.endDate ?? '9999';
        case 'progress':
          return -(progress.get(p.id) ?? 0);
        case 'name':
          return p.name.toLowerCase();
        case 'created':
          return p.createdAt;
        case 'risk':
          return -(stats.get(p.id)?.overdue ?? 0);
      }
    };
    return [...list].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.name.localeCompare(b.name)));
  }, [projects, effective, sort, progress, stats]);

  return (
    <div>
      <PageHeader
        icon={<FolderKanban />}
        title="Projects"
        description={`${pluralize(projects.length, 'project')} · ${projects.filter(isActiveProject).length} active · drag one onto another to merge`}
        actions={
          <>
            <Segmented
              value={layout}
              onChange={setLayout}
              options={[
                { value: 'grid', label: 'Cards', icon: <LayoutGrid /> },
                { value: 'list', label: 'List', icon: <List /> },
              ]}
            />
            <Button variant="outline" onClick={() => navigate('planner')} title="See goals, projects and tasks on one canvas (G B)">
              <Workflow /> Open Planner
            </Button>
            <Button variant="outline" onClick={pickHandoverFile} title="Import a handover: the Excel file someone sent you">
              <FileInput /> Import handover
            </Button>
            <Button onClick={() => openProject(null)}>
              <Plus /> New project
            </Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={effective.search} onChange={(e) => set({ search: e.target.value })} placeholder="Filter projects…" className="h-7 w-48 pl-7 text-xs" />
        </div>
        <MultiSelect label="Status" icon={<CircleDot />} options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_META[s].label }))} selected={effective.statuses} onChange={(statuses) => set({ statuses })} />
        <MultiSelect label="Category" icon={<Layers />} options={PROJECT_CATEGORIES.map((c) => ({ value: c, label: c }))} selected={effective.categories} onChange={(categories) => set({ categories })} />
        <MultiSelect label="Priority" icon={<Flag />} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} selected={effective.priorities} onChange={(priorities) => set({ priorities })} />
        <MultiSelect label="Tags" options={tags.map((t) => ({ value: t, label: `#${t}` }))} selected={effective.tags} onChange={(t) => set({ tags: t })} />
        <div className="ml-auto flex items-center gap-1">
          <ArrowDownUp className="size-3.5 text-muted-foreground" />
          <NativeSelect
            aria-label="Sort projects"
            className="h-7 w-36 text-xs"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'priority', label: 'Priority' },
              { value: 'deadline', label: 'Deadline' },
              { value: 'progress', label: 'Progress' },
              { value: 'risk', label: 'Risk (overdue)' },
              { value: 'name', label: 'Name' },
              { value: 'created', label: 'Creation date' },
            ]}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <Card>
          <EmptyState icon={<FolderKanban />} title="No projects found" description="Create a project or start from a template." action={<Button onClick={() => openProject(null)}><Plus /> New project</Button>} />
        </Card>
      ) : layout === 'grid' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((p, i) => {
            const s = stats.get(p.id)!;
            const v = progress.get(p.id) ?? 0;
            const d = daysUntil(p.endDate);
            return (
              <ProjectDrop key={p.id} project={p}>
              <motion.button
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.025, 0.3) }}
                onMouseEnter={() => setActiveSelection({ kind: 'project', id: p.id, label: p.name })}
                onClick={() => navigate('projects', p.id)}
                className="group relative flex flex-col overflow-hidden rounded-xl border bg-card p-4 text-left shadow-[var(--shadow-soft)] transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-float)] hover:border-primary/25 cursor-pointer"
              >
                <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: p.color }} />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[0.68rem] font-medium uppercase tracking-wider text-muted-foreground">{p.category}</p>
                    <p className="mt-0.5 text-[0.95rem] font-semibold tracking-tight group-hover:text-primary">
                      <InlineProjectName project={p} />
                    </p>
                  </div>
                  <Ring value={v} size={42} color={p.color} />
                </div>
                <p className="mt-2 line-clamp-2 min-h-[2.5em] text-xs leading-relaxed text-muted-foreground">{p.description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <ProjectStatusBadge status={p.status} />
                  <PriorityBadge priority={p.priority} />
                  <RepeatBadge project={p} />
                  <TagList tags={p.tags} max={2} />
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 border-t pr-5 pt-3 text-[0.7rem]">
                  <div>
                    <p className="text-muted-foreground">Left</p>
                    <p className="font-semibold tabular-nums">
                      {s.open}
                      <span className="font-normal text-muted-foreground"> of {s.total}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Overdue</p>
                    <p className={cn('font-semibold tabular-nums', s.overdue > 0 && 'text-red-600 dark:text-red-400')}>{s.overdue}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Ends</p>
                    <p className={cn('font-semibold', d !== null && d < 0 && p.status !== 'completed' && 'text-red-600 dark:text-red-400')}>{p.endDate ? shortDate(p.endDate) : '—'}</p>
                  </div>
                </div>
              </motion.button>
              </ProjectDrop>
            );
          })}
          <AddTile label="New project" onClick={() => openProject(null)} />
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-[0.8rem]">
              <thead className="border-b bg-muted/40 text-left text-[0.7rem] text-muted-foreground">
                <tr>
                  {['Project', 'Category', 'Status', 'Priority', 'Timeline', 'Progress'].map((h) => (
                    <th key={h} className="px-3 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                  <th className="w-10 px-1 py-2">
                    <span className="sr-only">Delete</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visible.map((p) => (
                  <ProjectDrop key={p.id} project={p} row onClick={() => navigate('projects', p.id)}>
                    <td className="px-3 py-2.5" onMouseEnter={() => setActiveSelection({ kind: 'project', id: p.id, label: p.name })}>
                      <span className="flex items-center gap-2 font-medium">
                        <span className="h-4 w-1 rounded-full" style={{ background: p.color }} />
                        <InlineProjectName project={p} />
                        <RepeatBadge project={p} />
                      </span>
                    </td>
                    <td className="px-3 text-muted-foreground">{p.category}</td>
                    <td className="px-3"><ProjectStatusBadge status={p.status} /></td>
                    <td className="px-3"><PriorityBadge priority={p.priority} /></td>
                    <td className="px-3 text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="size-3" />
                        {shortDate(p.startDate)} → {shortDate(p.endDate)}
                      </span>
                    </td>
                    <td className="w-44 px-3">
                      <div className="flex items-center gap-2">
                        <Progress value={progress.get(p.id) ?? 0} color={p.color} size="sm" label={`${p.name} progress`} />
                        <span className="w-8 text-right tabular-nums text-muted-foreground">{progress.get(p.id) ?? 0}%</span>
                      </div>
                    </td>
                    <td className="px-1">
                      <DeleteButton label={`Delete ${p.name}`} onClick={() => void askDeleteProject(p.id)} />
                    </td>
                  </ProjectDrop>
                ))}
              </tbody>
            </table>
          </div>
          <AddRow label="New project" onClick={() => openProject(null)} className="border-t" />
        </Card>
      )}
    </div>
  );
}
