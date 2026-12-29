import { BriefingPage } from '@/features/briefing/BriefingPage';
import { lazy, Suspense } from 'react';
import { CalendarClock, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty';
import { updateSettings, useSettings } from '@/store/settings';
import { AppShell } from '@/components/layout/AppShell';
import { useRoute } from '@/hooks/useRoute';
import { useWorkspace } from '@/hooks/useData';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ProjectsPage } from '@/features/projects/ProjectsPage';
import { ProjectDetailPage } from '@/features/projects/ProjectDetailPage';
import { TasksPage } from '@/features/tasks/TasksPage';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { NotesPage } from '@/features/notes/NotesPage';
import { FocusPage } from '@/features/focus/FocusPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { TimelinePage } from '@/features/timeline/TimelinePage';

// Heavier pages (FullCalendar, Chart.js-heavy views) load on demand in the PWA build.
import { ShutdownPage } from '@/features/shutdown/ShutdownPage';
import { MyDayPage } from '@/features/day/MyDayPage';
import { PlannerPage } from '@/features/planner/PlannerPage';
const CalendarPage = lazy(() => import('@/features/calendar/CalendarPage'));
const RoutinesPage = lazy(() => import('@/features/routines/RoutinesPage'));
const ReviewPage = lazy(() => import('@/features/review/ReviewPage'));
const HelpPage = lazy(() => import('@/features/help/HelpPage'));
const FinancesPage = lazy(() => import('@/features/finances/FinancesPage'));
const TeamPage = lazy(() => import('@/features/team/TeamPage').then((m) => ({ default: m.TeamPage })));
const WellnessPage = lazy(() => import('@/features/wellness/WellnessPage').then((m) => ({ default: m.WellnessPage })));

const FlowchartsPage = lazy(() => import('@/features/flowcharts/FlowchartsPage'));
const PasswordsPage = lazy(() => import('@/features/passwords/PasswordsPage'));

function PageSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-8 w-56 rounded-md bg-muted" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-80 rounded-xl bg-muted" />
    </div>
  );
}

/** Routines are switched off in Settings, but the page was opened from a link or shortcut. */
function RoutinesOff() {
  return (
    <EmptyState
      icon={<CalendarClock />}
      title="Routines are switched off"
      description="Your own routines and check-ins are kept."
      action={<Button onClick={() => updateSettings({ routines: true })}>Switch on routines</Button>}
    />
  );
}

function PasswordsOff() {
  return (
    <EmptyState
      icon={<KeyRound />}
      title="Passwords is switched off"
      description="Your saved logins are kept, encrypted."
      action={<Button onClick={() => updateSettings({ passwords: true })}>Switch on Passwords</Button>}
    />
  );
}

export default function App() {
  const route = useRoute();
  const { loaded } = useWorkspace();
  const routinesOn = useSettings((s) => s.routines);
  const passwordsOn = useSettings((s) => s.passwords);

  const page = (() => {
    switch (route.name) {
      case 'projects':
        return route.param ? <ProjectDetailPage id={route.param} /> : <ProjectsPage />;
      case 'briefing':
        return <BriefingPage />;
      case 'shutdown':
        return <ShutdownPage />;
      case 'today':
        return <MyDayPage />;
      case 'routines':
        return routinesOn ? <RoutinesPage /> : <RoutinesOff />;
      case 'planner':
        return <PlannerPage />;
      case 'tasks':
        return <TasksPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'timeline':
        return <TimelinePage />;
      case 'goals':
        return <GoalsPage highlight={route.param} />;
      case 'notes':
        return <NotesPage noteId={route.param} />;
      case 'review':
        return <ReviewPage />;
      case 'focus':
        return <FocusPage />;
      case 'settings':
        return <SettingsPage />;
      case 'help':
        return <HelpPage />;
      case 'team':
        return <TeamPage />;
      case 'wellness':
        return <WellnessPage />;
      case 'finances':
        return <FinancesPage tab={route.param} />;
      case 'flowcharts':
        return <FlowchartsPage openId={route.param} />;
      case 'passwords':
        return passwordsOn ? <PasswordsPage /> : <PasswordsOff />;
      default:
        return <DashboardPage />;
    }
  })();

  return (
    <AppShell>
      <Suspense fallback={<PageSkeleton />}>{loaded ? page : <PageSkeleton />}</Suspense>
    </AppShell>
  );
}
