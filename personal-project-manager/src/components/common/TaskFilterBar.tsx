import { useState } from 'react';
import {
  ArrowDownUp,
  Bookmark,
  BookmarkPlus,
  CalendarRange,
  CircleDot,
  Flag,
  Folder,
  Gauge,
  Hash,
  Layers,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { MultiSelect } from './MultiSelect';
import { ProjectDot } from './badges';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useWorkspace } from '@/hooks/useData';
import { activeFilterCount, EMPTY_FILTER, SMART_VIEWS } from '@/lib/filters';
import { PRIORITY_META, TASK_STATUS_META } from '@/lib/constants';
import { PRIORITIES, PROJECT_CATEGORIES, TASK_STATUSES, type TaskFilter, type TaskSort, type TaskSortKey } from '@/types/models';
import { deleteView, saveView } from '@/db/repository';
import { askDelete } from '@/lib/deleteActions';
import { cn, nowISO, uid } from '@/lib/utils';
import { toast } from '@/store/toast';

export const SORT_LABELS: Record<TaskSortKey, string> = {
  priority: 'Priority',
  deadline: 'Deadline',
  risk: 'Risk',
  progress: 'Progress',
  project: 'Project',
  estimated: 'Estimated time',
  actual: 'Actual time',
  created: 'Creation date',
  title: 'Title',
};

import { AdvancedOptions } from '@/lib/minimalMode';

export function TaskFilterBar({
  filter,
  onFilter,
  sort,
  onSort,
  hideSort,
}: {
  filter: TaskFilter;
  onFilter: (f: TaskFilter) => void;
  sort: TaskSort;
  onSort: (s: TaskSort) => void;
  hideSort?: boolean;
}) {
  const { projects, goals, tags, savedViews } = useWorkspace();
  const [viewName, setViewName] = useState('');
  // Saved views live in the database (and in backups), so they are there after a reload.
  const saveCurrentView = async () => {
    const name = viewName.trim();
    if (!name) return;
    try {
      await saveView({ id: uid(), name, filter, sort, createdAt: nowISO() });
      toast('View saved', { description: name, tone: 'success' });
      setViewName('');
    } catch {
      toast('Could not save the view', { tone: 'error', description: 'This browser is not letting Sundial store data.' });
    }
  };
  const set = (patch: Partial<TaskFilter>) => onFilter({ ...filter, ...patch });
  const count = activeFilterCount(filter);
  // Rarely used filters stay out of the way until asked for (or already in use).
  const extraActive = filter.categories.length + filter.tags.length + filter.owners.length + (filter.dateFrom || filter.dateTo ? 1 : 0) + (filter.minProgress > 0 || filter.maxProgress < 100 ? 1 : 0);
  const [more, setMore] = useState(false);
  const showMore = more || extraActive > 0;
  // Phones: the filter chips and sort fold behind one "Filters" button so they do not take three rows.
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="relative max-sm:flex-1">
        <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input value={filter.search} onChange={(e) => set({ search: e.target.value })} placeholder="Filter tasks…" className="h-7 w-44 pl-7 text-xs max-sm:h-9 max-sm:w-full" aria-label="Filter tasks" />
      </div>
      <AdvancedOptions label="Filters and sorting" summary={count ? `${count} filter${count > 1 ? 's' : ''} on` : undefined}>
      <Button variant="outline" size="sm" className={cn('h-9 sm:hidden', count > 0 && 'border-primary/40 text-primary')} onClick={() => setMobileOpen((o) => !o)} aria-expanded={mobileOpen}>
        <SlidersHorizontal /> Filters{count > 0 ? ` (${count})` : ''}
      </Button>
      <div className={cn('contents', !mobileOpen && 'max-sm:hidden')}>
      <MultiSelect
        label="Status"
        icon={<CircleDot />}
        options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_META[s].label }))}
        selected={filter.statuses}
        onChange={(statuses) => set({ statuses })}
      />
      <MultiSelect
        label="Priority"
        icon={<Flag />}
        options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))}
        selected={filter.priorities}
        onChange={(priorities) => set({ priorities })}
      />
      <MultiSelect
        label="Project"
        icon={<Folder />}
        options={[
          ...projects.map((p) => ({
            value: p.id,
            label: (
              <span className="inline-flex items-center gap-2">
                <ProjectDot color={p.color} />
                {p.name}
              </span>
            ),
          })),
          { value: 'none', label: 'No project' },
        ]}
        selected={filter.projectIds}
        onChange={(projectIds) => set({ projectIds })}
      />
      {goals.length > 0 && (
        <MultiSelect
          label="Goal"
          icon={<Target />}
          options={goals.map((g) => ({
            value: g.id,
            label: (
              <span className="inline-flex items-center gap-2">
                <ProjectDot color={g.color} />
                {g.title}
              </span>
            ),
          }))}
          selected={filter.goalIds ?? []}
          onChange={(goalIds) => set({ goalIds })}
        />
      )}
      {!showMore && (
        <button type="button" onClick={() => setMore(true)} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[0.75rem] font-medium text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer">
          <SlidersHorizontal className="size-3.5" /> More filters
        </button>
      )}
      {showMore && (<>
      <MultiSelect
        label="Category"
        icon={<Layers />}
        options={PROJECT_CATEGORIES.map((c) => ({ value: c, label: c }))}
        selected={filter.categories}
        onChange={(categories) => set({ categories })}
      />
      <MultiSelect label="Tags" icon={<Hash />} options={tags.map((t) => ({ value: t, label: `#${t}` }))} selected={filter.tags} onChange={(t) => set({ tags: t })} />

      <Popover>
        <PopoverTrigger asChild>
          <button
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[0.75rem] font-medium cursor-pointer [&_svg]:size-3.5',
              filter.dateFrom || filter.dateTo ? 'border-primary/40 bg-primary/8 text-primary' : 'border-dashed text-muted-foreground hover:bg-accent',
            )}
          >
            <CalendarRange /> Due date
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-64 space-y-2">
          <p className="text-xs font-medium">Due between</p>
          <Input type="date" value={filter.dateFrom ?? ''} onChange={(e) => set({ dateFrom: e.target.value || null })} aria-label="From" />
          <Input type="date" value={filter.dateTo ?? ''} onChange={(e) => set({ dateTo: e.target.value || null })} aria-label="To" />
          <Button variant="ghost" size="sm" className="w-full" onClick={() => set({ dateFrom: null, dateTo: null })}>
            Clear dates
          </Button>
        </PopoverContent>
      </Popover>

      <Popover>
        <PopoverTrigger asChild>
          <button
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[0.75rem] font-medium cursor-pointer [&_svg]:size-3.5',
              filter.minProgress > 0 || filter.maxProgress < 100 ? 'border-primary/40 bg-primary/8 text-primary' : 'border-dashed text-muted-foreground hover:bg-accent',
            )}
          >
            <Gauge /> {filter.minProgress > 0 || filter.maxProgress < 100 ? `${filter.minProgress}–${filter.maxProgress}%` : 'Completion'}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-64 space-y-3">
          <p className="text-xs font-medium">Completion between</p>
          <label className="flex items-center gap-2 text-xs">
            <span className="w-8 text-muted-foreground">Min</span>
            <input type="range" min={0} max={100} step={5} value={filter.minProgress} onChange={(e) => set({ minProgress: Math.min(Number(e.target.value), filter.maxProgress) })} className="flex-1 accent-[var(--primary)]" />
            <span className="w-9 text-right tabular-nums">{filter.minProgress}%</span>
          </label>
          <label className="flex items-center gap-2 text-xs">
            <span className="w-8 text-muted-foreground">Max</span>
            <input type="range" min={0} max={100} step={5} value={filter.maxProgress} onChange={(e) => set({ maxProgress: Math.max(Number(e.target.value), filter.minProgress) })} className="flex-1 accent-[var(--primary)]" />
            <span className="w-9 text-right tabular-nums">{filter.maxProgress}%</span>
          </label>
        </PopoverContent>
      </Popover>

      {extraActive === 0 && (
        <button type="button" onClick={() => setMore(false)} className="inline-flex h-7 items-center rounded-md px-2 text-[0.75rem] text-muted-foreground hover:bg-accent cursor-pointer">
          Fewer filters
        </button>
      )}
      </>)}

      {count > 0 && (
        <Button variant="ghost" size="sm" onClick={() => onFilter(EMPTY_FILTER)} className="h-7">
          <X /> Clear {count}
        </Button>
      )}
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        {!hideSort && (
          <div className={cn('flex items-center gap-1', !mobileOpen && 'max-sm:hidden')}>
            <ArrowDownUp className="size-3.5 text-muted-foreground" />
            <NativeSelect
              aria-label="Sort by"
              className="h-7 w-36 text-xs"
              value={sort.key}
              onChange={(key) => onSort({ ...sort, key })}
              options={(Object.keys(SORT_LABELS) as TaskSortKey[]).map((k) => ({ value: k, label: SORT_LABELS[k] }))}
            />
            <Button variant="outline" size="icon-sm" onClick={() => onSort({ ...sort, direction: sort.direction === 'asc' ? 'desc' : 'asc' })} aria-label="Toggle sort direction">
              <span className="text-[0.7rem] font-semibold">{sort.direction === 'asc' ? '↑' : '↓'}</span>
            </Button>
          </div>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 max-sm:h-9">
              <Bookmark /> Views
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel>Smart views</DropdownMenuLabel>
            {SMART_VIEWS.map((v) => (
              <DropdownMenuItem
                key={v.id}
                onSelect={() => {
                  const b = v.build();
                  onFilter(b.filter);
                  onSort(b.sort);
                }}
              >
                <Sparkles />
                <span className="flex-1">{v.name}</span>
                <span className="text-[0.68rem] text-muted-foreground">{v.description}</span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Saved filters</DropdownMenuLabel>
            {savedViews.length === 0 && <div className="px-2 pb-1.5 text-xs text-muted-foreground">Save the current filters for one-click access.</div>}
            {savedViews.map((v) => (
              <DropdownMenuItem
                key={v.id}
                onSelect={() => {
                  onFilter({ ...EMPTY_FILTER, ...v.filter });
                  onSort(v.sort);
                }}
              >
                <Bookmark />
                <span className="flex-1 truncate">{v.name}</span>
                <span
                  role="button"
                  tabIndex={-1}
                  aria-label={`Delete ${v.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    void askDelete({ title: `Delete the saved filter “${v.name}”?`, detail: 'Your tasks are not touched.', run: () => deleteView(v.id), done: `Deleted the filter “${v.name}”` });
                  }}
                  className="rounded p-0.5 hover:bg-destructive/10"
                >
                  <Trash2 className="!size-3" />
                </span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <div className="flex gap-1.5 p-1.5" onKeyDown={(e) => e.stopPropagation()}>
              <Input
                value={viewName}
                onChange={(e) => setViewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void saveCurrentView();
                  }
                }}
                placeholder="Name current view"
                className="h-7 text-xs"
                aria-label="Name for the current view"
              />
              <Button size="sm" className="h-7" disabled={!viewName.trim()} onClick={() => void saveCurrentView()} aria-label="Save current view" title="Save current view">
                <BookmarkPlus />
              </Button>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      </AdvancedOptions>
    </div>
  );
}
