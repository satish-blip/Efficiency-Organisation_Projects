import { Workflow } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import { navigate, useRoute } from '@/hooks/useRoute';
import { cn } from '@/lib/utils';

/** The way into planning, in the top bar on every page, layout and screen size. */
export function PlannerButton({ className }: { className?: string }) {
  const on = useRoute().name === 'planner';
  return (
    <Tooltip content="Plan goals, projects and tasks on one canvas (G B)">
      <button
        type="button"
        onClick={() => navigate('planner')}
        aria-label="Planner"
        data-keys="G B"
        aria-current={on ? 'page' : undefined}
        className={cn(
          'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 sm:px-2.5 text-[0.82rem] font-semibold ring-1 transition-colors cursor-pointer',
          on ? 'bg-primary text-primary-foreground ring-primary' : 'bg-primary/10 text-primary ring-primary/30 hover:bg-primary/20',
          className,
        )}
      >
        <Workflow className="size-4" />
        <span className="hidden sm:inline">Planner</span>
      </button>
    </Tooltip>
  );
}
