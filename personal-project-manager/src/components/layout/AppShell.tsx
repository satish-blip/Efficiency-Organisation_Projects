import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Minimize2, Network, NotebookPen, Workflow } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { TopNav } from './TopNav';
import { BottomDock } from './BottomDock';
import { PictureMenu } from '@/components/common/PictureMenu';
import { Toaster } from './Toaster';
import { CommandPalette } from '@/components/command/CommandPalette';
import { QuickAddDialog } from '@/components/command/QuickAddDialog';
import { KeyHints } from '@/components/command/KeyHints';
import { ShortcutsDialog } from '@/components/command/ShortcutsDialog';
import { TaskDialog } from '@/components/forms/TaskDialog';
import { ProjectDialog } from '@/components/forms/ProjectDialog';
import { GoalDialog } from '@/components/forms/GoalDialog';
import { StartFreshDialog } from '@/components/forms/StartFreshDialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DropDock } from '@/components/common/DropDock';
import { CopyProjectDialog } from '@/components/forms/CopyProjectDialog';
import { HandoverDialog } from '@/components/forms/HandoverDialog';
import { HandoverImportDialog } from '@/components/forms/HandoverImportDialog';
import { MergeDialog } from '@/components/forms/MergeDialog';
import { UpdateDialog } from '@/components/common/UpdateDialog';
import { WelcomeQuoteDialog } from '@/components/common/WelcomeQuoteDialog';
import { CalendarsDialog } from '@/components/common/CalendarsDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SyncDialog } from '@/components/common/SyncDialog';
import { useGlobalShortcuts } from '@/hooks/useShortcuts';
import { navigate, useRoute } from '@/hooks/useRoute';
import { setFullscreenMode, uiStore, useUI } from '@/store/ui';
import { tickPomodoro } from '@/store/timer';
import { useReminders } from '@/lib/reminders';
import { useMinimalisticMode } from '@/lib/minimalMode';
import { useQuickPeopleSync } from '@/hooks/useTeam';
import { useWorkspace } from '@/hooks/useData';
import { cn } from '@/lib/utils';
import { setQuickGoals } from '@/lib/quickParse';
import { useSettings } from '@/store/settings';
import { usesTopNav } from '@/lib/layouts';

/** Tells the page how big the floating bar of full screen is, so nothing ends up under it (see index.css). */
function cornerBar(el: HTMLDivElement) {
  const root = document.documentElement.style;
  const measure = () => {
    root.setProperty('--corner-w', `${Math.ceil(el.offsetWidth)}px`);
    root.setProperty('--corner-h', `${Math.ceil(el.offsetHeight)}px`);
  };
  measure();
  const size = new ResizeObserver(measure);
  size.observe(el, { box: 'border-box' });
  return () => size.disconnect();
}

export function AppShell({ children }: { children: ReactNode }) {
  const route = useRoute();
  const mobileOpen = useUI((s) => s.mobileNavOpen);
  const immersive = useUI((s) => s.fullscreenMode);
  const focus = route.name === 'focus';
  const [minimal] = useMinimalisticMode();
  const layout = useSettings((s) => s.layout);
  const teamOn = useSettings((s) => s.teamMode);
  // Bento and Dock put the menu along the top; Minimalistic Mode keeps the calm sidebar.
  const topNav = !minimal && usesTopNav(layout);
  const dock = topNav && layout === 'dock';
  useEffect(() => {
    document.documentElement.setAttribute('data-layout', minimal ? 'classic' : layout);
  }, [layout, minimal]);
  useGlobalShortcuts();
  useReminders();
  useQuickPeopleSync();
  const { goals } = useWorkspace();
  useEffect(() => setQuickGoals(goals.map((g) => ({ id: g.id, title: g.title }))), [goals]);

  // A new page starts at the top: <main> scrolls, not the window, so the browser won't reset it.
  const mainRef = useRef<HTMLElement>(null);
  const pageKey = `${route.name}/${route.param ?? ''}`;
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    // Back, a shortcut or a link can open a page too, not only the menu itself.
    uiStore.set({ mobileNavOpen: false });
  }, [pageKey]);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && uiStore.set({ mobileNavOpen: false });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  useEffect(() => {
    const id = setInterval(() => void tickPomodoro(), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    // Minimalistic Mode switches all framer-motion off; otherwise follow the OS reduced-motion setting.
    <MotionConfig reducedMotion={minimal ? 'always' : 'user'}>
    <TooltipProvider delayDuration={300}>
      <div className="fixed inset-0 flex overflow-hidden" data-immersive={immersive ? 'true' : undefined}>
        {!focus && !immersive && !topNav && (
          <div className="hidden h-full shrink-0 lg:block no-print">
            <Sidebar />
          </div>
        )}
        <AnimatePresence>
          {mobileOpen && !immersive && (
            <>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => uiStore.set({ mobileNavOpen: false })} />
              <motion.div initial={{ x: -260 }} animate={{ x: 0 }} exit={{ x: -260 }} transition={{ type: 'spring', bounce: 0, duration: 0.3 }} className="fixed inset-y-0 left-0 z-50 lg:hidden">
                <Sidebar mobile />
              </motion.div>
            </>
          )}
        </AnimatePresence>
        <div className="flex h-full min-w-0 flex-1 flex-col">
          {!focus && !immersive && (topNav ? <TopNav dock={dock} /> : <Topbar />)}
          {!focus && immersive && (
            <div ref={cornerBar} data-corner-bar className="fixed right-3 top-3 z-40 flex items-center gap-1 rounded-full border bg-card/90 px-2 py-1 text-xs shadow-md backdrop-blur no-print">
              <button
                type="button"
                onClick={() => navigate('planner')}
                data-keys="G B"
                className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-colors cursor-pointer', route.name === 'planner' || route.name === 'today' ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}
                title="Planning"
              >
                <Workflow className="size-3" /> Plan
              </button>
              <button
                type="button"
                onClick={() => navigate('notes')}
                data-keys="G N"
                className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-colors cursor-pointer', route.name === 'notes' ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}
                title="Notes"
              >
                <NotebookPen className="size-3" /> Notes
              </button>
              {teamOn && (
                <button
                  type="button"
                  onClick={() => navigate('team')}
                  data-keys="G M"
                  className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-colors cursor-pointer', route.name === 'team' ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}
                  title="Team"
                >
                  <Network className="size-3" /> Team
                </button>
              )}
              <span className="mx-0.5 h-3.5 w-px bg-border" />
              <button
                type="button"
                onClick={() => setFullscreenMode(false)}
                data-keys="alt F"
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                title="Exit full screen (Alt+F or Esc)"
                aria-label="Exit full screen"
              >
                <Minimize2 className="size-3" /> Exit
              </button>
            </div>
          )}
          <main ref={mainRef} className="flex-1 overflow-y-auto">
            <motion.div
              // Picking another note keeps the list as it is: its search, filter and scroll.
              key={route.name === 'notes' ? 'notes' : pageKey}
              data-route={route.name}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className={focus ? 'h-full' : cn('w-full min-w-0', immersive ? 'min-h-full p-3' : 'px-3 py-2.5 sm:px-4 sm:py-3', dock && !immersive && 'pb-28 sm:pb-28')}
            >
              {children}
            </motion.div>
          </main>
        </div>
      </div>
      {!focus && !immersive && dock && <BottomDock />}
      <CommandPalette />
      <QuickAddDialog />
      <ShortcutsDialog />
      <KeyHints />
      <TaskDialog />
      <ProjectDialog />
      <GoalDialog />
      <StartFreshDialog />
      <ConfirmDialog />
      <Toaster />
      <PictureMenu />
      <DropDock />
      <CopyProjectDialog />
      <MergeDialog />
      <HandoverDialog />
      <HandoverImportDialog />
      <UpdateDialog />
      <WelcomeQuoteDialog />
      <CalendarsDialog />
      <SyncDialog />
    </TooltipProvider>
    </MotionConfig>
  );
}
