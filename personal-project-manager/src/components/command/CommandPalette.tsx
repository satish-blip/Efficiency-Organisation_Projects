import { useMemo, useState } from 'react';
import { Command } from 'cmdk';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { CalendarPlus,
  CheckSquare,
  Download,
  FolderKanban,
  FolderPlus,
  Keyboard,
  LayoutTemplate,
  Lock,
  Moon,
  NotebookPen,
  PanelLeft,
  Play,
  Plus,
  Search,
  Sparkles,
  Target,
  Upload,
  Waypoints,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { EXTRA_ITEMS, orderedNav, useNavItems } from '@/components/layout/nav';
import { ProjectDot, TaskStatusBadge } from '@/components/common/badges';
import { pickHandoverFile } from '@/components/forms/HandoverImportDialog';
import { useWorkspace } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { toggleTheme } from '@/hooks/useShortcuts';
import { openCalendars, openGoal, openProject, openQuickAdd, openStartFresh, openTask, openWelcomeQuote, uiStore, useUI } from '@/store/ui';
import { getSettings, updateSettings } from '@/store/settings';
import { downloadJSONBackup } from '@/db/backup';
import { newNote, saveNote } from '@/db/repository';
import { PROJECT_TEMPLATES } from '@/lib/templates';
import { excerpt } from '@/lib/markdown';
import { startTracking } from '@/store/timer';
import { loginsVault } from '@/lib/vault/logins';

const itemCls =
  'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[0.82rem] aria-selected:bg-accent [&_svg]:size-4 [&_svg]:text-muted-foreground';
const groupCls = '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:text-[0.66rem] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground';

/** Ctrl/⌘ K: global search across projects, tasks, notes and goals, plus every app command. */
export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen);
  const NAV_ITEMS = orderedNav(useNavItems());
  const { projects, tasks, notes, goals, homeOf } = useWorkspace();
  const flowcharts = useLiveQuery(() => db.flows.toArray(), []);
  const vaultOpen = loginsVault.use((s) => s.current !== null);
  const [query, setQuery] = useState('');
  const close = () => {
    uiStore.set({ paletteOpen: false });
    setQuery('');
  };
  const run = (fn: () => void) => () => {
    close();
    setTimeout(fn, 10);
  };
  const q = query.trim().toLowerCase();
  const match = (s: string) => !q || s.toLowerCase().includes(q);

  const results = useMemo(() => {
    if (!q) return { projects: projects.slice(0, 5), tasks: [], notes: [], goals: [], flowcharts: [] };
    return {
      projects: projects.filter((p) => match(`${p.name} ${p.description} ${p.tags.join(' ')} ${p.category}`)).slice(0, 6),
      tasks: tasks.filter((t) => match(`${t.title} ${t.description} ${t.tags.join(' ')}`)).slice(0, 8),
      notes: notes.filter((n) => match(`${n.title} ${n.content}`)).slice(0, 5),
      goals: goals.filter((g) => match(`${g.title} ${g.description}`)).slice(0, 4),
      flowcharts: (flowcharts ?? []).filter((f) => match(f.name)).slice(0, 4),
    };
  }, [q, projects, tasks, notes, goals, flowcharts]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => (o ? uiStore.set({ paletteOpen: true }) : close())}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content aria-describedby={undefined} className="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-1.5rem)] max-w-[620px] -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-[var(--shadow-float)] data-[state=open]:animate-in">
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <Command shouldFilter={false} loop className="flex flex-col">
            <div className="flex items-center gap-2 border-b px-3.5">
              <Search className="size-4 text-muted-foreground" />
              <Command.Input autoFocus value={query} onValueChange={setQuery} placeholder="Search or type a command…" className="h-12 flex-1 bg-transparent px-1.5 text-[0.9rem] outline-none placeholder:text-muted-foreground/70" />
              <kbd className="rounded border bg-muted px-1.5 text-[0.65rem] text-muted-foreground">ESC</kbd>
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-1.5">
              <Command.Empty className="py-10 text-center text-sm text-muted-foreground">No results for “{query}”.</Command.Empty>

              {results.tasks.length > 0 && (
                <Command.Group heading="Tasks" className={groupCls}>
                  {results.tasks.map((t) => (
                    <Command.Item key={t.id} value={`task-${t.id}`} onSelect={run(() => openTask(t.id))} className={itemCls}>
                      <CheckSquare />
                      <span className="flex-1 truncate">{t.title}</span>
                      {homeOf(t) && <span className="max-w-[140px] truncate text-xs text-muted-foreground">{homeOf(t)!.label}</span>}
                      <TaskStatusBadge status={t.status} />
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {results.projects.length > 0 && (
                <Command.Group heading={q ? 'Projects' : 'Jump to project'} className={groupCls}>
                  {results.projects.map((p) => (
                    <Command.Item key={p.id} value={`project-${p.id}`} onSelect={run(() => navigate('projects', p.id))} className={itemCls}>
                      <FolderKanban />
                      <ProjectDot color={p.color} />
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-xs text-muted-foreground">{p.category}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {results.goals.length > 0 && (
                <Command.Group heading="Goals" className={groupCls}>
                  {results.goals.map((g) => (
                    <Command.Item key={g.id} value={`goal-${g.id}`} onSelect={run(() => navigate('goals', g.id))} className={itemCls}>
                      <Target />
                      <span className="flex-1 truncate">{g.title}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {results.flowcharts.length > 0 && (
                <Command.Group heading="Flowcharts" className={groupCls}>
                  {results.flowcharts.map((f) => (
                    <Command.Item key={f.id} value={`flowchart-${f.id}`} onSelect={run(() => navigate('flowcharts', f.id))} className={itemCls}>
                      <Waypoints />
                      <span className="flex-1 truncate">{f.name}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {results.notes.length > 0 && (
                <Command.Group heading="Notes" className={groupCls}>
                  {results.notes.map((n) => (
                    <Command.Item key={n.id} value={`note-${n.id}`} onSelect={run(() => navigate('notes', n.id))} className={itemCls}>
                      <NotebookPen />
                      <span className="truncate">{n.title}</span>
                      <span className="flex-1 truncate text-xs text-muted-foreground">{excerpt(n.content, 60)}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {[
                { heading: 'Create', items: [
                  { id: 'new-task', label: 'New task', icon: Plus, hint: 'N', fn: () => openQuickAdd() },
                  { id: 'new-task-full', label: 'New task (full editor)', icon: CheckSquare, fn: () => openTask(null) },
                  { id: 'new-project', label: 'New project', icon: FolderPlus, fn: () => openProject(null) },
                  { id: 'new-goal', label: 'New goal', icon: Target, fn: () => openGoal(null) },
                  { id: 'new-note', label: 'New note', icon: NotebookPen, fn: () => { const n = newNote(); void saveNote(n).then(() => navigate('notes', n.id)); } },
                  ...PROJECT_TEMPLATES.map((t) => ({ id: `tpl-${t.id}`, label: `New project from template: ${t.name}`, icon: LayoutTemplate, fn: () => openProject(null, t.id) })),
                ] },
                { heading: 'Navigate', items: [...NAV_ITEMS, ...EXTRA_ITEMS].map((n) => ({ id: `go-${n.name}`, label: `Go to ${n.label}`, icon: n.icon, hint: n.shortcut, fn: () => navigate(n.name) })) },
                { heading: 'Actions', items: [
                  { id: 'completed', label: 'Completed tasks (reporting, Excel)', icon: CheckSquare, fn: () => navigate('tasks', null, { layout: 'completed' }) },
                  { id: 'timer', label: 'Start timer (unassigned)', icon: Play, fn: () => startTracking(null) },
                  ...(vaultOpen ? [{ id: 'lock-passwords', label: 'Lock Passwords now', icon: Lock, fn: () => loginsVault.lock() }] : []),
                  { id: 'theme', label: 'Toggle dark mode', icon: Moon, hint: '⇧D', fn: toggleTheme },
                  { id: 'sidebar', label: 'Toggle sidebar', icon: PanelLeft, hint: '[', fn: () => updateSettings({ sidebarCollapsed: !getSettings().sidebarCollapsed }) },
                  { id: 'export', label: 'Export backup (JSON)', icon: Download, fn: () => void downloadJSONBackup() },
                  { id: 'import', label: 'Import data…', icon: Upload, fn: () => navigate('settings') },
                  { id: 'handover', label: 'Import a handover (Excel)', icon: Upload, fn: pickHandoverFile },
                  { id: 'wisdom', label: 'Daily wisdom (welcome quote)', icon: Sparkles, fn: () => openWelcomeQuote() },
                  { id: 'ics', label: 'Import or export a calendar (.ics)', icon: CalendarPlus, fn: openCalendars },
                  { id: 'fresh', label: 'Start fresh (clear sample data)', icon: Sparkles, fn: openStartFresh },
                  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: Keyboard, hint: '?', fn: () => uiStore.set({ shortcutsOpen: true }) },
                ] },
              ].map((group) => {
                const items = group.items.filter((i) => match(i.label));
                if (!items.length) return null;
                return (
                  <Command.Group key={group.heading} heading={group.heading} className={groupCls}>
                    {items.map((i) => (
                      <Command.Item key={i.id} value={i.id} onSelect={run(i.fn)} className={itemCls}>
                        <i.icon />
                        <span className="flex-1">{i.label}</span>
                        {'hint' in i && i.hint && <span className="text-[0.68rem] text-muted-foreground">{i.hint}</span>}
                      </Command.Item>
                    ))}
                  </Command.Group>
                );
              })}
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
