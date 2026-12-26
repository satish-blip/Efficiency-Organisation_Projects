/**
 * "Needs input from" in notes, the UI side (logic in lib/asks.ts). A line in any note that names a
 * person with @ is something to ask them; it is listed on their Team page and in their person note.
 */
import { useMemo, useState } from 'react';
import { MessageCircleQuestion, Plus } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { ProjectDot } from '@/components/common/badges';
import { useWorkspace } from '@/hooks/useData';
import { useTeam } from '@/hooks/useTeam';
import { navigate } from '@/hooks/useRoute';
import { useSettings } from '@/store/settings';
import { db } from '@/db/database';
import { newTask, saveNote, saveTask } from '@/db/repository';
import { findAsks, setAskDone, type Ask } from '@/lib/asks';
import { cn } from '@/lib/utils';
import { toast } from '@/store/toast';
import { Avatar } from '@/features/team/ui';

/** Every ask in every note, while Team mode is on (empty otherwise). */
export function useAsks() {
  const on = useSettings((s) => s.teamMode);
  const { notes } = useWorkspace();
  const team = useTeam();
  const people = on ? team.people : [];
  const asks = useMemo(() => (on ? findAsks(notes, team.people) : []), [on, notes, team.people]);
  const openByPerson = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of asks) if (!a.done) m.set(a.personId, (m.get(a.personId) ?? 0) + 1);
    return m;
  }, [asks]);
  return { on, people, team, asks, openByPerson };
}

/** Tick (or untick) an ask in the note it lives in. */
export async function toggleAsk(a: Ask, done: boolean) {
  const n = await db.notes.get(a.noteId);
  if (!n) return;
  const before = n.content;
  await saveNote({ ...n, content: setAskDone(before, a.line, done) });
  if (done) toast('Marked as answered', { action: { label: 'Undo', onClick: () => void db.notes.get(a.noteId).then((x) => x && saveNote({ ...x, content: before })) } });
}

/** A list of asks, each with a tick box and the note it comes from (click to open the note). */
export function AskList({ asks, showPerson, empty }: { asks: Ask[]; showPerson?: boolean; empty?: string }) {
  const { notes, projectById, goals, taskById } = useWorkspace();
  const team = useTeam();
  const noteById = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  if (!asks.length) return <p className="text-[0.8rem] text-muted-foreground">{empty ?? 'Nothing to ask.'}</p>;
  return (
    <ul className="space-y-1">
      {asks.map((a) => {
        const n = noteById.get(a.noteId);
        if (!n) return null;
        const p = n.projectId ? projectById.get(n.projectId) : undefined;
        const g = !p && n.goalId ? goals.find((x) => x.id === n.goalId) : undefined;
        const t = n.taskId ? taskById.get(n.taskId) : undefined;
        const about = n.personId ? team.personById.get(n.personId)?.name : undefined;
        const where = [p?.name ?? (g && `Goal · ${g.title}`) ?? about, t?.title].filter(Boolean).join(' › ');
        return (
          <li key={`${a.noteId}:${a.line}:${a.personId}`} className="flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-accent/50" data-ask>
            <input
              type="checkbox"
              checked={a.done}
              onChange={(e) => void toggleAsk(a, e.target.checked)}
              className="mt-1 size-3.5 shrink-0 cursor-pointer accent-[var(--primary)]"
              aria-label={`${a.done ? 'Answered' : 'Mark answered'}: ${a.text}`}
            />
            {showPerson && <Avatar name={team.nameOf(a.personId)} size="sm" />}
            <button className="min-w-0 flex-1 text-left cursor-pointer" onClick={() => navigate('notes', a.noteId)} title="Open the note">
              <span className={cn('block text-[0.8rem]', a.done && 'text-muted-foreground line-through')}>{showPerson ? a.text : withoutMention(a.text, team.nameOf(a.personId))}</span>
              <span className="flex min-w-0 items-center gap-1 text-[0.68rem] text-muted-foreground">
                {(p || g) && <ProjectDot color={(p ?? g)!.color} />}
                <span className="truncate">
                  {n.title || 'Untitled'}
                  {where && ` · ${where}`}
                </span>
              </span>
            </button>
            {!a.done && (
              <button
                type="button"
                title="Promote this ask into a tracked Task"
                onClick={async () => {
                  const t = newTask({
                    title: withoutMention(a.text, team.nameOf(a.personId)).slice(0, 200) || a.text.slice(0, 200),
                    projectId: n.projectId ?? null,
                    goalId: n.projectId ? null : n.goalId ?? null,
                    assigneeId: a.personId === team.meId ? null : a.personId,
                    tags: ['ask'],
                  });
                  await saveTask(t);
                  toast(`Task created for ${team.nameOf(a.personId)}`, { tone: 'success' });
                }}
                className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded border px-1.5 py-0.5 text-[0.66rem] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
              >
                <Plus className="size-2.5" /> Task
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "Needs input from…": pick a person, type the question, and a checklist line is added to the note. */
export function AskButton({ onAsk, size = 'sm' }: { onAsk: (name: string, question: string) => void; size?: 'sm' | 'icon-sm' }) {
  const team = useTeam();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [question, setQuestion] = useState('');
  const n = q.trim().toLowerCase();
  const list = team.people.filter((p) => !n || p.name.toLowerCase().includes(n) || p.job_title.toLowerCase().includes(n));
  const person = who ? team.personById.get(who) : undefined;
  const add = () => {
    if (!person) return;
    onAsk(person.name, question);
    setOpen(false);
    setWho(null);
    setQ('');
    setQuestion('');
  };
  if (!team.people.length) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size={size} aria-label="Needs input from someone" title="Needs input from someone">
          <MessageCircleQuestion /> {size === 'sm' && 'Needs input'}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,340px)] p-2">
        {!person ? (
          <>
            <p data-guide className="mb-1.5 px-1 text-[0.72rem] text-muted-foreground">Who do you need input from?</p>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person" aria-label="Find a person" className="mb-1 h-8 w-full rounded-md border bg-background px-2 text-xs outline-none focus:ring-2 focus:ring-primary/20" />
            <div className="max-h-64 overflow-y-auto" role="listbox" aria-label="People">
              {list.map((p) => (
                <button key={p.id} role="option" aria-selected={false} onClick={() => setWho(p.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.8rem] hover:bg-accent cursor-pointer">
                  <Avatar name={p.name} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="truncate text-[0.68rem] text-muted-foreground">{p.job_title}</span>
                </button>
              ))}
              {list.length === 0 && <p className="px-2 py-3 text-center text-xs text-muted-foreground">Nobody matches.</p>}
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
            className="space-y-2"
          >
            <div className="flex items-center gap-2 px-1">
              <Avatar name={person.name} size="sm" />
              <span className="flex-1 text-[0.8rem] font-medium">{person.name}</span>
              <button type="button" onClick={() => setWho(null)} className="text-[0.7rem] text-muted-foreground hover:text-foreground cursor-pointer">
                Change
              </button>
            </div>
            <input autoFocus value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What do you need from them?" aria-label="What do you need from them?" className="h-8 w-full rounded-md border bg-background px-2 text-xs outline-none focus:ring-2 focus:ring-primary/20" />
            <p className="px-1 text-[0.68rem] text-muted-foreground">It shows on {person.name.split(' ')[0]}'s page and in their person note. Tick it when they answer.</p>
            <Button type="submit" size="sm" className="w-full">
              Add to note
            </Button>
          </form>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** On a person's own list their name is implied: "@Asha Rao: confirm X" reads "confirm X". */
function withoutMention(text: string, name: string): string {
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const first = name.split(' ')[0];
  const out = text.replace(new RegExp(`^@(?:${esc(name)}|${esc(first)})(?![\\w])[\\s:,–-]*`, 'i'), '');
  return out || text;
}
