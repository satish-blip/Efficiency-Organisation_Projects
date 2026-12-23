import { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/checkbox';
import { ProgressControl } from '@/components/common/ProgressControl';
import { saveGoal, updateProject } from '@/db/repository';
import { openGoal } from '@/store/ui';
import { categoryColor, PROJECT_COLORS, PROJECT_STATUS_META } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { PROJECT_CATEGORIES, PROJECT_STATUSES, type Goal, type Project, type ProjectCategory, type ProjectStatus } from '@/types/models';
import { DraftInput } from '@/components/common/DraftFields';

/**
 * Quick edit for a goal card: change the goal's title, target date and category, and update each
 * linked project's status and progress, right on the card. Every change saves straight away.
 */
export function GoalQuickEdit({ goal, linked, progress }: { goal: Goal; linked: Project[]; progress: Map<string, number> }) {
  const [title, setTitle] = useState(goal.title);
  useEffect(() => setTitle(goal.title), [goal.title]);
  const save = (patch: Partial<Goal>) => void saveGoal({ ...goal, ...patch });
  const commitTitle = () => {
    const t = title.trim();
    if (t && t !== goal.title) save({ title: t });
    else setTitle(goal.title);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Edit goal" title="Edit goal">
          <Pencil />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,380px)] space-y-3 p-3">
        <p className="text-xs font-semibold">Quick edit</p>
        <label className="block space-y-1">
          <span className="text-[0.7rem] text-muted-foreground">Goal</span>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={commitTitle} onKeyDown={(e) => e.key === 'Enter' && commitTitle()} aria-label="Goal title" />
        </label>
        <div className="space-y-1">
          <span className="text-[0.7rem] text-muted-foreground">Timeline</span>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              size="sm"
              value={goal.ongoing ? 'ongoing' : 'date'}
              onChange={(v) => save(v === 'ongoing' ? { ongoing: true, targetDate: null } : { ongoing: false })}
              options={[{ value: 'date', label: 'Ends on a date' }, { value: 'ongoing', label: 'Ongoing' }]}
            />
            {!goal.ongoing && <DraftInput key={goal.id} type="date" className="w-[9.5rem]" value={goal.targetDate ?? ''} onCommit={(v) => save({ targetDate: v || null })} aria-label="Target date" />}
          </div>
          {goal.ongoing && <p className="text-[0.7rem] text-muted-foreground">No end date, like a lifelong reading goal.</p>}
        </div>
        <label className="block space-y-1">
          <span className="text-[0.7rem] text-muted-foreground">Category</span>
          <NativeSelect
            value={goal.category}
            onChange={(v: ProjectCategory) =>
              save({
                category: v,
                ...(goal.color === categoryColor(goal.category) ? { color: categoryColor(v) } : {}),
              })
            }
            options={PROJECT_CATEGORIES.map((c) => ({ value: c, label: c }))}
            aria-label="Category"
          />
        </label>
        <div className="space-y-1">
          <span className="text-[0.7rem] text-muted-foreground">Colour</span>
          <div className="flex flex-wrap gap-1.5">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => save({ color: c })}
                className={cn('size-5 rounded-md ring-offset-2 ring-offset-popover cursor-pointer', goal.color === c && 'ring-2 ring-foreground/60')}
                style={{ background: c }}
                aria-label={`Colour ${c}`}
              />
            ))}
          </div>
        </div>
        {linked.length > 0 && (
          <div className="space-y-2 border-t pt-2.5">
            <p className="text-[0.7rem] text-muted-foreground">Linked projects</p>
            {linked.map((p) => {
              const manual = p.progressMode === 'manual';
              const value = manual ? p.progress : progress.get(p.id) ?? 0;
              return (
                <div key={p.id} className="space-y-1.5 rounded-md border p-2">
                  <div className="flex items-center gap-2">
                    <span className="h-4 w-1 shrink-0 rounded-full" style={{ background: p.color }} />
                    <span className="min-w-0 flex-1 truncate text-[0.78rem] font-medium">{p.name}</span>
                    <NativeSelect
                      value={p.status}
                      onChange={(v: ProjectStatus) => void updateProject(p.id, { status: v })}
                      options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_META[s].label }))}
                      className="h-7 w-[7.5rem] text-xs"
                      aria-label={`${p.name} status`}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={manual} onCheckedChange={(c) => void updateProject(p.id, { progressMode: c ? 'manual' : 'auto', progress: c ? progress.get(p.id) ?? 0 : p.progress })} aria-label={`Set ${p.name} progress by hand`} />
                    {manual ? (
                      <div className="min-w-0 flex-1">
                        <ProgressControl
                          compact
                          progress={value}
                          current={p.progressCurrent}
                          target={p.progressTarget}
                          onChange={(patch) => void updateProject(p.id, patch)}
                          ariaLabel={`${p.name} progress`}
                        />
                      </div>
                    ) : (
                      <span className="flex-1 text-[0.7rem] text-muted-foreground">Progress from tasks</span>
                    )}
                    <span className="w-9 text-right text-[0.7rem] tabular-nums text-muted-foreground">{value}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex justify-end border-t pt-2">
          <Button variant="ghost" size="sm" onClick={() => openGoal(goal.id)}>
            All goal settings…
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
