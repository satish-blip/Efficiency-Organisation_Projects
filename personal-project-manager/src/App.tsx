import { BriefingPage } from '@/features/briefing/BriefingPage';
import { lazy, Suspense } from 'react';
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
import { MyDayPage } from '@/features/day/MyDayPage';
const CalendarPage = lazy(() => import('@/features/calendar/CalendarPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const AnalyticsPage = lazy(() => import('@/features/analytics/AnalyticsPage'));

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

export default function App() {
  const route = useRoute();
  const { loaded } = useWorkspace();

  const page = (() => {
    switch (route.name) {
      case 'projects':
        return route.param ? <ProjectDetailPage id={route.param} /> : <ProjectsPage />;
      case 'briefing':
        return <BriefingPage />;
      case 'day':
        return <MyDayPage />;
      case 'tasks':
        return <TasksPage />;
      case 'board':
        return <TasksPage board />;
      case 'calendar':
        return <CalendarPage />;
      case 'timeline':
        return <TimelinePage />;
      case 'goals':
        return <GoalsPage highlight={route.param} />;
      case 'notes':
        return <NotesPage noteId={route.param} />;
      case 'reports':
        return <ReportsPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'focus':
        return <FocusPage />;
      case 'settings':
        return <SettingsPage />;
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
