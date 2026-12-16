/** Today, Team mode only: one line on what is due or late across the people under you. */
import { Network } from 'lucide-react';
import { useWorkspace } from '@/hooks/useData';
import { useTeam } from '@/hooks/useTeam';
import { navigate } from '@/hooks/useRoute';
import { useSettings } from '@/store/settings';
import { subtreeIds } from '@/lib/team';
import { todayISO } from '@/lib/utils';
import { Avatar } from './ui';

export function MyTeamStrip() {
  const on = useSettings((s) => s.teamMode);
  const team = useTeam();
  const { tasks } = useWorkspace();
  if (!on || !team.people.length) return null;
  const today = todayISO();
  const ids = team.meId ? subtreeIds(team.meId, team.people, team.lines) : new Set(team.people.map((p) => p.id));
  if (team.meId) ids.delete(team.meId);
  const theirs = tasks.filter((t) => t.status !== 'done' && t.assigneeId && ids.has(t.assigneeId));
  const due = theirs.filter((t) => t.dueDate === today).length;
  const late = theirs.filter((t) => t.dueDate && t.dueDate < today);
  const latePeople = [...new Set(late.map((t) => t.assigneeId!))];
  return (
    <button
      onClick={() => navigate('team', null, { tab: 'reports' })}
      className="mb-3 flex w-full flex-wrap items-center gap-3 rounded-xl border bg-card px-3 py-2 text-left text-[0.8rem] shadow-[var(--shadow-soft)] hover:bg-accent/40 cursor-pointer"
    >
      <Network className="size-4 text-primary" />
      <span className="font-medium">My team</span>
      <span className="text-muted-foreground">
        {due} due today · <span className={late.length ? 'font-medium text-red-600 dark:text-red-400' : ''}>{late.length} overdue</span> · {theirs.length} open
      </span>
      <span className="flex -space-x-1.5">
        {latePeople.slice(0, 5).map((id) => (
          <Avatar key={id} name={team.nameOf(id)} size="sm" className="ring-2 ring-card" />
        ))}
      </span>
      <span className="ml-auto text-[0.72rem] text-primary">Team report →</span>
    </button>
  );
}
