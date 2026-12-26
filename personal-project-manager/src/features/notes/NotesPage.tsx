import { draggableProps, useDropTarget } from '@/lib/drag';
import { AddRow } from '@/components/common/AddHere';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, FileText, ListTodo, Maximize2, Minimize2, Network, NotebookPen, PanelLeftClose, PanelLeftOpen, Pin, PinOff, Plus, Search, Target, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { ProjectDot } from '@/components/common/badges';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Segmented } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty';
import { TagInput } from '@/components/forms/TagInput';
import { NoteTextEditor } from './NoteTextEditor';
import { MindMapView } from './MindMapView';
import { buildNoteEntities, getNoteLinks, isGoalNote, noteLinkPatch, parseNoteLinks, type NoteEntityKind, type NoteLinks } from '@/lib/noteLinks';
import { newTask, saveTask } from '@/db/repository';
import { openTask, setNoteFullscreen, uiStore, useUI } from '@/store/ui';
import { useSettings } from '@/store/settings';
import { usePersistentState } from '@/hooks/usePersistentState';
import { useWorkspace } from '@/hooks/useData';
import { navigate, useRoute } from '@/hooks/useRoute';
import { db } from '@/db/database';
import { newNote, saveNote } from '@/db/repository';
import { askDeleteNote } from '@/lib/deleteActions';
import { DeleteButton } from '@/components/common/DeleteButton';
import { checklistStats, excerpt } from '@/lib/markdown';
import { plainLine } from '@/lib/plainText';
import { NOTE_TYPE_LABEL } from '@/lib/constants';
import type { Note, NoteType } from '@/types/models';
import { LinkPicker } from './LinkPicker';
import { NoteExportMenu } from './NoteExportMenu';
import { groupHistory } from '@/store/history';
import { fillHeight } from '@/lib/fillHeight';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import { toast } from '@/store/toast';
import { setActiveSelection } from '@/store/clipboard';
import { DAILY_REVIEW_TAG } from '@/lib/shutdown';
import { appendLine, askLine } from '@/lib/asks';
import { AskButton, AskList, useAsks } from './Asks';
import { Avatar } from '@/features/team/ui';

export function NotesPage({ noteId }: { noteId: string | null }) {
  const { notes, projectById, tasks, goals } = useWorkspace();
  const { on: teamOn, team, asks } = useAsks();
  /** Per note: the people it still waits on. */
  const waitingOn = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const a of asks) if (!a.done) m.set(a.noteId, [...new Set([...(m.get(a.noteId) ?? []), a.personId])]);
    return m;
  }, [asks]);
  const taskTitle = useMemo(() => new Map(tasks.map((t) => [t.id, t.title])), [tasks]);
  /** What each row shows besides the name (Settings > Notes). */
  const show = useSettings((s) => s.notesList);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'notes' | 'mindmap'>('notes');
  const [mapFocus, setMapFocus] = useState<string | null>(null);
  const [type, setType] = useState<NoteType | 'all'>('all');
  // #/notes?goal=<id>, from a goal's card: only that goal's notes, until the filter is taken off.
  const goalParam = useRoute().query.get('goal');
  const onlyGoal = goalParam ? goals.find((g) => g.id === goalParam) : undefined;
  /** Open a note (or, with null, the list) and keep the goal filter. */
  const open = (id: string | null, replace = false) => navigate('notes', id, onlyGoal ? { goal: onlyGoal.id } : undefined, replace);
  const [listCollapsed, setListCollapsed] = usePersistentState('notes-list-collapsed', false);
  // Following a link to another note keeps full screen; leaving Notes ends it.
  useEffect(() => () => {
    if (!/^#\/notes\//.test(window.location.hash)) setNoteFullscreen(false);
  }, []);
  // Arriving from a goal: its notes must be in view, whatever was searched or folded away before.
  useEffect(() => {
    if (!onlyGoal?.id) return;
    setQuery('');
    setType('all');
    setView('notes');
    setListCollapsed(false);
  }, [onlyGoal?.id, setListCollapsed]);
  // A note opened from elsewhere (⌘K, a link) shows the note, not the mind map.
  useEffect(() => setView('notes'), [noteId]);
  const [noteLimit, setNoteLimit] = useState(60);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const list = useMemo(() => {
    const q = query.toLowerCase();
    return notes
      .filter((n) => {
        if (onlyGoal && !isGoalNote(n, onlyGoal)) return false;
        if (type !== 'all') {
          const l = getNoteLinks(n);
          const matchType =
            type === 'project'
              ? l.projectIds.length > 0 || n.type === 'project'
              : type === 'goal'
                ? l.goalIds.length > 0 || n.type === 'goal'
                : type === 'task'
                  ? l.taskIds.length > 0 || n.type === 'task'
                  : type === 'person'
                    ? l.personIds.length > 0 || l.teamUnitIds.length > 0 || n.type === 'person'
                    : // A daily review is personal even though it links the day's projects.
                      n.type === 'personal' && (n.tags.includes(DAILY_REVIEW_TAG) || (!l.projectIds.length && !l.goalIds.length && !l.taskIds.length && !l.personIds.length && !l.teamUnitIds.length));
          if (!matchType) return false;
        }
        return !q || `${n.title} ${n.content} ${n.tags.join(' ')}`.toLowerCase().includes(q);
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [notes, query, type, onlyGoal]);

  useEffect(() => {
    setNoteLimit(60);
  }, [query, type, onlyGoal?.id]);

  const shownNotes = list.length > noteLimit ? list.slice(0, noteLimit) : list;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || shownNotes.length >= list.length || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setNoteLimit((n) => n + 60);
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shownNotes.length, list.length]);

  useEffect(() => {
    if (!noteId && list.length && window.matchMedia('(min-width: 1024px)').matches) open(list[0].id, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId, list]);

  /** A note made while only one goal's notes are shown belongs to that goal. */
  const forGoal = (): Partial<Note> => (onlyGoal ? { type: 'goal', goalId: onlyGoal.id, goalIds: [onlyGoal.id] } : { type: type === 'all' ? 'personal' : type });

  const create = async () => {
    const n = newNote(forGoal());
    await saveNote(n);
    open(n.id);
  };

  const createFromTemplate = async (kind: 'one_on_one' | 'meeting' | 'brief' | 'decision' | 'daily') => {
    const today = formatDate(new Date().toISOString(), 'd MMM yyyy');
    const templates: Record<typeof kind, { title: string; content: string; tags: string[] }> = {
      one_on_one: {
        title: `1:1 Check-in · ${today}`,
        content: `## Wins & highlights\n- \n\n## Blockers & support needed\n- \n\n## Action items\n- [ ] \n`,
        tags: ['1:1'],
      },
      meeting: {
        title: `Meeting Minutes · ${today}`,
        content: `## Agenda\n- \n\n## Key Decisions\n- \n\n## Next Steps\n- [ ] \n`,
        tags: ['meeting'],
      },
      brief: {
        title: `Project Brief · ${today}`,
        content: `## Objective\n\n## Scope & Milestones\n- [ ] \n\n## Risks & Open Questions\n- \n`,
        tags: ['brief'],
      },
      decision: {
        title: `Decision Log · ${today}`,
        content: `## Context\n\n## Decision\n\n## Trade-offs & Follow-ups\n- [ ] \n`,
        tags: ['decision'],
      },
      daily: {
        title: `Daily Note · ${today}`,
        content: `## Top 3 priorities\n- [ ] \n- [ ] \n- [ ] \n\n## Notes & reflections\n- \n`,
        tags: ['daily'],
      },
    };
    const tpl = templates[kind];
    const n = newNote({ title: tpl.title, content: tpl.content, tags: tpl.tags, ...forGoal() });
    await saveNote(n);
    setView('notes');
    open(n.id);
  };

  /** The neighbour in the list, shown after a note is deleted (on phones: back to the list). */
  const nextTo = (id: string): string | null => {
    if (!window.matchMedia('(min-width: 1024px)').matches) return null;
    const i = list.findIndex((n) => n.id === id);
    return (list[i + 1] ?? list[i - 1])?.id ?? null;
  };

  const current = noteId ? notes.find((n) => n.id === noteId) : undefined;

  return (
    <div>
      <PageHeader
        icon={<NotebookPen />}
        title="Notes"
        guide="Write as you would in Word: headings, checklists, tables, pictures, and links to your goals and tasks"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {view === 'notes' && listCollapsed && (
              <Button variant="outline" size="sm" onClick={() => setListCollapsed(false)} title="Show notes search & list">
                <PanelLeftOpen className="size-3.5" /> Notes list
              </Button>
            )}
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: 'notes', label: 'Notes', icon: <NotebookPen /> },
                { value: 'mindmap', label: 'Mind map', icon: <Network /> },
              ]}
            />
            <select
              aria-label="New note from template"
              value=""
              onChange={(e) => {
                if (e.target.value) void createFromTemplate(e.target.value as 'one_on_one' | 'meeting' | 'brief' | 'decision' | 'daily');
              }}
              className="h-8 rounded-md border bg-background px-2 text-xs text-foreground outline-none cursor-pointer"
            >
              <option value="">+ Template…</option>
              <option value="one_on_one">1:1 Check-in</option>
              <option value="meeting">Meeting Minutes</option>
              <option value="brief">Project Brief</option>
              <option value="decision">Decision Log</option>
              <option value="daily">Daily Note</option>
            </select>
            <Button onClick={() => { setView('notes'); void create(); }}>
              <Plus /> New note
            </Button>
          </div>
        }
      />
      {view === 'mindmap' ? (
        <MindMapView focusKey={mapFocus} onOpenNote={() => setView('notes')} />
      ) : (
      <div className={cn('grid gap-3', listCollapsed ? 'grid-cols-1' : show.length ? 'lg:grid-cols-[300px_1fr]' : 'lg:grid-cols-[250px_1fr]')}>
        {!listCollapsed && (
        <Card ref={fillHeight} className={cn('flex flex-col overflow-hidden lg:h-[var(--fill)] lg:min-h-[360px]', current && 'hidden lg:flex')}>
          <div className="space-y-1.5 border-b p-2">
            <div className="flex items-center gap-1">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" aria-label="Search notes" className="pl-7" />
              </div>
              <NativeSelect
                aria-label="Filter notes by type"
                className="w-24 shrink-0 text-xs"
                value={type}
                onChange={(v) => setType(v as NoteType | 'all')}
                options={[
                  { value: 'all', label: 'All notes' },
                  { value: 'project', label: 'Project notes' },
                  { value: 'goal', label: 'Goal notes' },
                  { value: 'task', label: 'Task notes' },
                  ...(teamOn ? [{ value: 'person' as const, label: 'People & team notes' }] : []),
                  { value: 'personal', label: 'Personal notes' },
                ]}
              />
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setListCollapsed(true)}
                title="Minimize notes search & list"
                aria-label="Minimize notes search & list"
              >
                <PanelLeftClose className="size-4" />
              </Button>
            </div>
            {onlyGoal && (
              <div data-notes-goal className="flex items-center gap-1.5 rounded-md bg-primary/10 py-1 pl-2 pr-1 text-xs font-medium text-primary">
                <Target className="size-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate" title={onlyGoal.title}>
                  Only {onlyGoal.title}
                </span>
                <button type="button" onClick={() => navigate('notes', noteId)} className="rounded p-1 hover:bg-primary/15 cursor-pointer" aria-label="Show all notes" title="Show all notes">
                  <X className="size-3.5" />
                </button>
              </div>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-1">
            <AddRow label="New note" onClick={() => void create()} className="h-8 rounded-md px-2.5" />
            {list.length === 0 && <p className="p-4 text-center text-xs text-muted-foreground">{onlyGoal && !query && type === 'all' ? 'No notes for this goal yet.' : 'No notes found.'}</p>}
            {shownNotes.map((n) => {
              const c = checklistStats(n.content);
              const p = n.projectId ? projectById.get(n.projectId) : undefined;
              const goal = !p && n.goalId ? goals.find((g) => g.id === n.goalId) : undefined;
              const who = teamOn && n.personId ? team.personById.get(n.personId) : undefined;
              const waits = teamOn ? waitingOn.get(n.id) ?? [] : [];
              return (
                <div key={n.id} data-note-row className="relative">
                <button {...draggableProps({ kind: 'note', id: n.id, label: n.title || 'Untitled' })} onClick={() => open(n.id)} className={cn('block w-full rounded-md px-2.5 py-1.5 text-left transition-colors pointer-coarse:py-2.5 cursor-pointer', show.length > 0 && 'mb-0.5', n.id === noteId ? 'bg-accent' : 'hover:bg-accent/50')}>
                  <div className="flex items-center gap-1.5 pr-7">
                    {n.pinned && <Pin className="size-3 shrink-0 text-primary" />}
                    <span title={n.title || 'Untitled'} className={cn('flex-1 truncate text-[0.82rem]', (show.length > 0 || n.id === noteId) && 'font-medium')}>{n.title || 'Untitled'}</span>
                    {show.includes('date') && <span className="shrink-0 text-[0.65rem] text-muted-foreground">{timeAgo(n.updatedAt)}</span>}
                  </div>
                  {show.includes('preview') && <p className="mt-0.5 line-clamp-2 text-[0.72rem] text-muted-foreground">{excerpt(n.content, 120) || 'Empty note'}</p>}
                  {(show.includes('links') || (show.includes('progress') && c.total > 0)) && (
                    <div className="mt-1 flex items-center gap-2 text-[0.65rem] text-muted-foreground">
                      {show.includes('links') && (
                        <>
                          <span className="inline-flex items-center gap-1">
                            <FileText className="size-3" /> {NOTE_TYPE_LABEL[n.type].replace(' note', '')}
                          </span>
                          {p && (
                            <span className="inline-flex min-w-0 items-center gap-1">
                              <ProjectDot color={p.color} /> <span className="truncate">{p.name}</span>
                            </span>
                          )}
                          {goal && (
                            <span className="inline-flex min-w-0 items-center gap-1">
                              <ProjectDot color={goal.color} /> <span className="truncate">{goal.title}</span>
                            </span>
                          )}
                          {who && (
                            <span className="inline-flex min-w-0 items-center gap-1">
                              <Avatar name={who.name} size="sm" className="size-3.5 text-[0.4rem]" /> <span className="truncate">{who.name}</span>
                            </span>
                          )}
                          {n.taskId && taskTitle.has(n.taskId) && (
                            <span className="inline-flex min-w-0 items-center gap-1">
                              <ListTodo className="size-3 shrink-0" /> <span className="truncate">{taskTitle.get(n.taskId)}</span>
                            </span>
                          )}
                        </>
                      )}
                      {show.includes('progress') && c.total > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <CheckSquare className="size-3" /> {c.done}/{c.total}
                        </span>
                      )}
                    </div>
                  )}
                  {show.includes('progress') && waits.length > 0 && (
                    <div className="mt-1 truncate text-[0.65rem] text-amber-700 dark:text-amber-400" title="Still waiting on their input">
                      Needs input from {waits.map((id) => team.nameOf(id).split(' ')[0]).join(', ')}
                    </div>
                  )}
                </button>
                <DeleteButton
                  label={`Delete the note ${n.title || 'Untitled'}`}
                  className="absolute right-1 top-0.5 pointer-coarse:top-1.5 [&_svg]:size-3.5"
                  onClick={() => void askDeleteNote(n.id, { after: () => n.id === noteId && open(nextTo(n.id)) })}
                />
                </div>
              );
            })}
            {shownNotes.length < list.length && (
              <div ref={loadMoreRef} className="p-2 text-center">
                <button type="button" onClick={() => setNoteLimit((n) => n + 60)} className="text-xs font-medium text-primary hover:underline cursor-pointer">
                  Load more ({list.length - shownNotes.length} remaining)
                </button>
              </div>
            )}
          </div>
        </Card>
        )}

        {current ? (
          <NoteEditor
            key={current.id}
            note={current}
            nextId={nextTo(current.id)}
            onOpen={open}
            listCollapsed={listCollapsed}
            onToggleList={() => setListCollapsed((c) => !c)}
            onShowInMindMap={() => {
              setMapFocus(`note:${current.id}`);
              setView('mindmap');
            }}
          />
        ) : (
          <Card className="hidden lg:block">
            <EmptyState
              icon={<NotebookPen />}
              title="Select or create a note"
              action={
                <div className="flex items-center gap-2">
                  {listCollapsed && (
                    <Button variant="outline" onClick={() => setListCollapsed(false)}>
                      <PanelLeftOpen /> Show notes list
                    </Button>
                  )}
                  <Button onClick={() => void create()}><Plus /> New note</Button>
                </div>
              }
            />
          </Card>
        )}
      </div>
      )}
    </div>
  );
}

function NoteEditor({
  note,
  nextId,
  onOpen,
  listCollapsed,
  onToggleList,
  onShowInMindMap,
}: {
  note: Note;
  /** The note to show once this one is deleted. */
  nextId: string | null;
  /** Open a note, or the list, keeping the filter it was opened with. */
  onOpen: (id: string | null) => void;
  listCollapsed: boolean;
  onToggleList: () => void;
  onShowInMindMap: () => void;
}) {
  const { tasks, tags, goals, projects, notes } = useWorkspace();
  const { on: teamOn, team, people, asks } = useAsks();
  const entities = useMemo(
    () => buildNoteEntities(goals, projects, tasks, notes, teamOn ? team.people : [], teamOn ? team.units : []),
    [goals, projects, tasks, notes, teamOn, team.people, team.units],
  );
  const openEntityLink = (kind: NoteEntityKind, id: string) => {
    if (kind === 'goal') navigate('goals', id);
    else if (kind === 'project') navigate('projects', id);
    else if (kind === 'note') navigate('notes', id);
    else if (kind === 'task') openTask(id);
    else if (kind === 'person') navigate('team', id);
    else if (kind === 'team') navigate('team');
  };
  const fullscreen = useUI((s) => s.noteFullscreen);
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      // A dialog, menu or picture open on top takes Esc first.
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      setNoteFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);
  const [draft, setDraft] = useState(note);
  const [saved, setSaved] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(draft);
  const dirty = useRef(false);
  latest.current = draft;

  // Debounced autosave; flush on unmount.
  useEffect(() => () => {
    clearTimeout(timer.current);
    if (dirty.current) void db.notes.get(note.id).then((n) => n && saveNote(latest.current));
  }, [note.id]);

  // Sync draft when the note changes externally (e.g. app-level Ctrl/⌘+Z Undo / Redo).
  useEffect(() => {
    if (!dirty.current && (note.content !== draft.content || note.title !== draft.title || note.updatedAt !== draft.updatedAt)) {
      setDraft(note);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.content, note.title, note.updatedAt]);

  // Register open note for universal Ctrl/⌘+C and Ctrl/⌘+V duplication when no text is selected.
  useEffect(() => {
    setActiveSelection({ kind: 'note', id: note.id, label: note.title || 'Untitled' });
  }, [note.id, note.title]);

  const set = (patch: Partial<Note>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setSaved(false);
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      dirty.current = false;
      void saveNote(latest.current).then(() => setSaved(true));
    }, 600);
  };

  /** Link the note to any combination of projects, goals, tasks, people, and teams. */
  const setLinks = (l: NoteLinks) => set(noteLinkPatch(l));

  // Drop a project, goal, or task onto the bar to add it to this note's links without wiping existing links.
  const drop = useDropTarget({
    accept: ['project', 'task', 'goal'],
    onDrop: (item) => {
      const cur = getNoteLinks(draft);
      if (item.kind === 'project') setLinks({ ...cur, projectIds: [...cur.projectIds, item.id] });
      else if (item.kind === 'goal') setLinks({ ...cur, goalIds: [...cur.goalIds, item.id] });
      else setLinks({ ...cur, taskIds: [...cur.taskIds, item.id] });
    },
  });

  /** Unticked checklist lines that are not a task yet: pressing the button again never adds the same task twice. */
  const toPromote = useMemo(() => {
    const linked = new Set(getNoteLinks(draft).taskIds);
    const have = new Set(tasks.filter((t) => linked.has(t.id)).map((t) => t.title.trim().toLowerCase()));
    const out: string[] = [];
    for (const line of draft.content.split(/\r?\n/)) {
      const title = plainLine(/^\s*[-*+]\s*\[\s\]\s+(.+)$/.exec(line)?.[1]?.trim() ?? '').slice(0, 200).trim();
      if (!title || have.has(title.toLowerCase())) continue;
      have.add(title.toLowerCase());
      out.push(title);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.content, draft.taskId, draft.taskIds, tasks]);

  const promoteChecklist = async () => {
    const links = getNoteLinks(draft);
    const made = toPromote.map((title) =>
      newTask({
        title,
        projectId: links.projectIds[0] ?? null,
        goalId: links.projectIds.length ? null : links.goalIds[0] ?? null,
        assigneeId: links.personIds[0] && links.personIds[0] !== team.meId ? links.personIds[0] : null,
      }),
    );
    if (!made.length) return;
    clearTimeout(timer.current);
    dirty.current = false;
    // The links and the tasks are one step, so Undo never leaves the note linked to tasks that are gone.
    const next = { ...latest.current, ...noteLinkPatch({ ...links, taskIds: [...links.taskIds, ...made.map((t) => t.id)] }) };
    setDraft(next);
    await groupHistory(`create ${made.length} ${made.length === 1 ? 'task' : 'tasks'} from a checklist`, async () => {
      for (const t of made) await saveTask(t);
      await saveNote(next);
    });
    setSaved(true);
    toast(`Created ${made.length} ${made.length === 1 ? 'task' : 'tasks'} from checklist`, { tone: 'success' });
  };

  const outgoingLinks = useMemo(
    () => parseNoteLinks(draft.content, entities).filter((l) => l.target !== null),
    [draft.content, entities],
  );
  const backlinks = useMemo(() => {
    const out: { note: Note; lineText: string }[] = [];
    for (const other of notes) {
      if (other.id === note.id) continue;
      for (const l of parseNoteLinks(other.content, entities)) {
        if (l.target?.kind === 'note' && l.target.id === note.id) {
          out.push({ note: other, lineText: l.lineText });
        }
      }
    }
    return out;
  }, [notes, note.id, entities]);

  const about = teamOn && draft.personId ? team.personById.get(draft.personId) : undefined;

  return (
    <Card
      ref={fillHeight}
      data-note-fullscreen={fullscreen || undefined}
      className={cn(
        'flex min-w-0 flex-col overflow-hidden',
        // Under dialogs, menus and messages, over everything else.
        fullscreen ? 'fixed inset-0 z-45 rounded-none border-0 print:static' : 'min-h-[520px] lg:h-[var(--fill)] lg:min-h-[360px]',
      )}
    >
      <div {...drop.props} data-drop-note-link className={cn('shrink-0 space-y-1 border-b px-2.5 py-1.5 transition-colors', drop.active && 'bg-primary/[0.04]', drop.over && 'bg-primary/10 outline-2 -outline-offset-2 outline-dashed outline-primary')}>
        <div className="flex flex-wrap items-center gap-1">
          {!fullscreen && (
            <>
              <button onClick={() => onOpen(null)} className="text-xs text-muted-foreground hover:text-foreground lg:hidden cursor-pointer">
                ← Notes
              </button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onToggleList}
                title={listCollapsed ? 'Show notes search & list' : 'Minimize notes search & list'}
                aria-label={listCollapsed ? 'Show notes search & list' : 'Minimize notes search & list'}
              >
                {listCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
              </Button>
            </>
          )}
          <AutoTextarea
            value={draft.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="Untitled"
            minRows={1}
            maxHeight={84}
            className="min-w-0 flex-1 border-0 bg-transparent px-1 py-0 text-lg font-semibold leading-7 tracking-tight shadow-none focus-visible:ring-0 placeholder:text-muted-foreground/40 max-sm:order-last max-sm:basis-full"
            aria-label="Note title"
          />
          <span className="ml-auto px-1 text-[0.68rem] text-muted-foreground">{saved ? 'Saved' : 'Saving…'}</span>
          {toPromote.length > 0 && (
            <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => void promoteChecklist()} title="Create tasks from the unticked checklist lines in this note">
              <ListTodo className="size-3.5" /> Promote tasks
            </Button>
          )}
          {teamOn && <AskButton onAsk={(name, q) => set({ content: appendLine(latest.current.content, askLine(name, q)) })} />}
          <NoteExportMenu read={() => latest.current} />
          <Button variant="ghost" size="icon-sm" onClick={() => set({ pinned: !draft.pinned })} aria-label={draft.pinned ? 'Unpin' : 'Pin'}>
            {draft.pinned ? <PinOff /> : <Pin />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            aria-label="Delete note"
            title="Delete note"
            onClick={async () => {
              // Save what was just typed first, so Undo brings back all of it.
              clearTimeout(timer.current);
              if (dirty.current) {
                dirty.current = false;
                await saveNote(latest.current);
                setSaved(true);
              }
              await askDeleteNote(note.id, { after: () => onOpen(nextId), onUndo: () => onOpen(note.id) });
            }}
          >
            <Trash2 />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            // The cursor stays in the text.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setNoteFullscreen(!uiStore.get().noteFullscreen)}
            aria-label={fullscreen ? 'Exit full screen' : 'Full screen note'}
            title={fullscreen ? 'Exit full screen (Esc)' : 'Full screen'}
          >
            {fullscreen ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1">
          <span data-guide className="text-[0.7rem] text-muted-foreground">About</span>
          <LinkPicker
            value={{
              projectId: draft.projectId,
              goalId: draft.goalId ?? null,
              taskId: draft.taskId,
              personId: draft.personId ?? null,
              projectIds: draft.projectIds,
              goalIds: draft.goalIds,
              taskIds: draft.taskIds,
              personIds: draft.personIds,
              teamUnitIds: draft.teamUnitIds,
            }}
            onChange={setLinks}
          />
          <TagInput value={draft.tags} onChange={(t) => set({ tags: t })} suggestions={tags} className="min-h-6 min-w-32 max-w-md flex-1 border-transparent bg-transparent py-0 hover:border-input focus-within:border-input" />
          <p className="ml-auto text-[0.68rem] text-muted-foreground max-sm:hidden">
            {NOTE_TYPE_LABEL[draft.type]} · created {formatDate(note.createdAt)} · edited {timeAgo(draft.updatedAt)}
          </p>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {about && (
          <div className="shrink-0 border-b p-2">
            <PersonAsks personId={about.id} name={about.name} asks={asks.filter((a) => a.personId === about.id && a.noteId !== note.id)} />
          </div>
        )}
        <NoteTextEditor
          value={draft.content}
          onChange={(content) => set({ content })}
          fillHeight
          lineNumbers
          onEscape={fullscreen ? () => setNoteFullscreen(false) : undefined}
          className="min-h-0 flex-1 rounded-none border-0"
          title={draft.title}
          people={people}
          entities={entities}
          onOpenLink={openEntityLink}
        />
        {(outgoingLinks.length > 0 || backlinks.length > 0) && (
          <div className="max-h-40 shrink-0 space-y-1.5 overflow-y-auto border-t bg-muted/25 px-3 py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Network className="size-3.5 text-primary" /> Connections ({outgoingLinks.length + backlinks.length})
              </span>
              <button type="button" onClick={onShowInMindMap} className="text-[0.72rem] font-medium text-primary hover:underline cursor-pointer">
                View in Mind map →
              </button>
            </div>
            {outgoingLinks.length > 0 && (
              <div className="space-y-1">
                {outgoingLinks.map((l, idx) => (
                  <button
                    key={`${l.target!.kind}:${l.target!.id}:${idx}`}
                    type="button"
                    onClick={() => openEntityLink(l.target!.kind, l.target!.id)}
                    className="flex w-full items-center gap-2 rounded-md bg-card px-2 py-1 text-left hover:bg-accent cursor-pointer"
                  >
                    <span className="size-2 shrink-0 rounded-full" style={{ background: l.target!.color }} />
                    <span className="shrink-0 font-medium">{l.target!.label}</span>
                    <span className="truncate text-[0.7rem] text-muted-foreground">· {plainLine(l.lineText)}</span>
                    <span className="ml-auto shrink-0 rounded bg-muted px-1 py-0.5 text-[0.6rem] capitalize text-muted-foreground">{l.target!.kind}</span>
                  </button>
                ))}
              </div>
            )}
            {backlinks.length > 0 && (
              <div className="space-y-1 border-t pt-1.5">
                <p className="text-[0.68rem] font-medium text-muted-foreground">Referenced by other notes</p>
                {backlinks.map((b, idx) => (
                  <button
                    key={`${b.note.id}:${idx}`}
                    type="button"
                    onClick={() => navigate('notes', b.note.id)}
                    className="flex w-full items-center gap-2 rounded-md bg-card px-2 py-1 text-left hover:bg-accent cursor-pointer"
                  >
                    <FileText className="size-3 shrink-0 text-muted-foreground" />
                    <span className="shrink-0 font-medium">{b.note.title || 'Untitled'}</span>
                    <span className="truncate text-[0.7rem] text-muted-foreground">· {plainLine(b.lineText)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

/** In a person's note: what other notes are waiting on them for, so it is all in one place when you talk. */
function PersonAsks({ personId, name, asks }: { personId: string; name: string; asks: import('@/lib/asks').Ask[] }) {
  const open = asks.filter((a) => !a.done);
  const done = asks.length - open.length;
  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.06] p-3" data-person-asks>
      <div className="mb-1.5 flex items-center gap-2">
        <h2 className="flex-1 text-[0.8rem] font-semibold">To ask {name.split(' ')[0]} · from other notes</h2>
        <button onClick={() => navigate('team', personId)} className="text-[0.7rem] text-primary hover:underline cursor-pointer">
          {name.split(' ')[0]}'s page
        </button>
      </div>
      <AskList asks={open} empty={`Nothing waiting on ${name.split(' ')[0]}. In any note, press Needs input or type @${name} on a line.`} />
      {done > 0 && <p className="mt-1 px-1.5 text-[0.68rem] text-muted-foreground">{done} answered</p>}
    </div>
  );
}
