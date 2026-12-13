import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { Toaster } from './Toaster';
import { CommandPalette } from '@/components/command/CommandPalette';
import { QuickAddDialog } from '@/components/command/QuickAddDialog';
import { ShortcutsDialog } from '@/components/command/ShortcutsDialog';
import { TaskDialog } from '@/components/forms/TaskDialog';
import { ProjectDialog } from '@/components/forms/ProjectDialog';
import { GoalDialog } from '@/components/forms/GoalDialog';
import { StartFreshDialog } from '@/components/forms/StartFreshDialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useGlobalShortcuts } from '@/hooks/useShortcuts';
import { useRoute } from '@/hooks/useRoute';
import { uiStore, useUI } from '@/store/ui';
import { tickPomodoro } from '@/store/timer';
import { useWorkspace } from '@/hooks/useData';
import { notify } from '@/lib/notifications';
import { isOverdue } from '@/lib/metrics';
import { getSettings } from '@/store/settings';
import { todayISO } from '@/lib/utils';
import { useMinimalisticMode } from '@/lib/minimalMode';

/** Remind once a day about tasks due today and overdue work (local notifications). */
function useDueReminders() {
  const { tasks, loaded } = useWorkspace();
  useEffect(() => {
    if (!loaded || !getSettings().notifications) return;
    const key = 'orbit:reminded';
    const today = todayISO();
    if (localStorage.getItem(key) === today) return;
    const dueToday = tasks.filter((t) => t.status !== 'done' && t.dueDate === today).length;
    const overdue = tasks.filter((t) => isOverdue(t)).length;
    if (dueToday + overdue > 0) {
      void notify('Today in Orbit', `${dueToday} due today · ${overdue} overdue`, 'daily-digest');
      localStorage.setItem(key, today);
    }
  }, [tasks, loaded]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const route = useRoute();
  const mobileOpen = useUI((s) => s.mobileNavOpen);
  const focus = route.name === 'focus';
  const [minimal] = useMinimalisticMode();
  useGlobalShortcuts();
  useDueReminders();

  useEffect(() => {
    const id = setInterval(() => void tickPomodoro(), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    // Minimalistic Mode switches all framer-motion off; otherwise follow the OS reduced-motion setting.
    <MotionConfig reducedMotion={minimal ? 'always' : 'user'}>
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh overflow-hidden">
        {!focus && (
          <div className="hidden lg:block no-print">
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
        <div className="flex min-w-0 flex-1 flex-col">
          {!focus && <Topbar />}
          <main className="flex-1 overflow-y-auto">
            <motion.div
              key={`${route.name}/${route.param ?? ''}`}
              data-route={route.name}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className={focus ? 'h-full' : 'mx-auto w-full max-w-[1480px] px-3 py-5 sm:px-6 sm:py-6'}
            >
              {children}
            </motion.div>
          </main>
        </div>
      </div>
      <CommandPalette />
      <QuickAddDialog />
      <ShortcutsDialog />
      <TaskDialog />
      <ProjectDialog />
      <GoalDialog />
      <StartFreshDialog />
      <Toaster />
    </TooltipProvider>
    </MotionConfig>
  );
}
