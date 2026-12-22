import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { TopNav } from './TopNav';
import { BottomDock } from './BottomDock';
import { Toaster } from './Toaster';
import { CommandPalette } from '@/components/command/CommandPalette';
import { QuickAddDialog } from '@/components/command/QuickAddDialog';
import { ShortcutsDialog } from '@/components/command/ShortcutsDialog';
import { TaskDialog } from '@/components/forms/TaskDialog';
import { ProjectDialog } from '@/components/forms/ProjectDialog';
import { GoalDialog } from '@/components/forms/GoalDialog';
import { StartFreshDialog } from '@/components/forms/StartFreshDialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DropDock } from '@/components/common/DropDock';
import { CopyProjectDialog } from '@/components/forms/CopyProjectDialog';
import { UpdateDialog } from '@/components/common/UpdateDialog';
import { useGlobalShortcuts } from '@/hooks/useShortcuts';
import { useRoute } from '@/hooks/useRoute';
import { uiStore, useUI } from '@/store/ui';
import { tickPomodoro } from '@/store/timer';
import { useReminders } from '@/lib/reminders';
import { useMinimalisticMode } from '@/lib/minimalMode';
import { useQuickPeopleSync } from '@/hooks/useTeam';
import { useWorkspace } from '@/hooks/useData';
import { cn } from '@/lib/utils';
import { setQuickGoals } from '@/lib/quickParse';
import { useSettings } from '@/store/settings';
import { usesTopNav } from '@/lib/layouts';

export function AppShell({ children }: { children: ReactNode }) {
  const route = useRoute();
  const mobileOpen = useUI((s) => s.mobileNavOpen);
  const focus = route.name === 'focus';
  const [minimal] = useMinimalisticMode();
  const layout = useSettings((s) => s.layout);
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
  }, [pageKey]);

  useEffect(() => {
    const id = setInterval(() => void tickPomodoro(), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    // Minimalistic Mode switches all framer-motion off; otherwise follow the OS reduced-motion setting.
    <MotionConfig reducedMotion={minimal ? 'always' : 'user'}>
    <TooltipProvider delayDuration={300}>
      <div className="fixed inset-0 flex overflow-hidden">
        {!focus && !topNav && (
          <div className="hidden h-full shrink-0 lg:block no-print">
            <Sidebar />
          </div>
        )}
        <AnimatePresence>
          {mobileOpen && (
            <>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => uiStore.set({ mobileNavOpen: false })} />
              <motion.div initial={{ x: -260 }} animate={{ x: 0 }} exit={{ x: -260 }} transition={{ type: 'spring', bounce: 0, duration: 0.3 }} className="fixed inset-y-0 left-0 z-50 lg:hidden">
                <Sidebar mobile />
              </motion.div>
            </>
          )}
        </AnimatePresence>
        <div className="flex h-full min-w-0 flex-1 flex-col">
          {!focus && (topNav ? <TopNav dock={dock} /> : <Topbar />)}
          <main ref={mainRef} className="flex-1 overflow-y-auto">
            <motion.div
              key={`${route.name}/${route.param ?? ''}`}
              data-route={route.name}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className={focus ? 'h-full' : cn('w-full min-w-0 px-3 py-4 sm:px-6 sm:py-5', dock && 'pb-28 sm:pb-28')}
            >
              {children}
            </motion.div>
          </main>
        </div>
      </div>
      {!focus && dock && <BottomDock />}
      <CommandPalette />
      <QuickAddDialog />
      <ShortcutsDialog />
      <TaskDialog />
      <ProjectDialog />
      <GoalDialog />
      <StartFreshDialog />
      <Toaster />
      <DropDock />
      <CopyProjectDialog />
      <UpdateDialog />
    </TooltipProvider>
    </MotionConfig>
  );
}
