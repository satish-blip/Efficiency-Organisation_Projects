import { LineChart } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Segmented } from '@/components/ui/tabs';
import { navigate, useRoute } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { PeriodReview } from '@/features/reports/ReportsPage';
import { Trends } from '@/features/analytics/AnalyticsPage';

type Tab = 'period' | 'trends';

/**
 * Review: one place to look back. "Period review" is the weekly, monthly or quarterly summary
 * (what got done, what slipped, where the time went). "Trends" holds the charts: this week's
 * scores, burndown, velocity, completion and distributions. The old Reports and Analytics pages
 * and the Dashboard's charts all live here now; their links (#/reports, #/analytics) open the
 * matching tab.
 */
export default function ReviewPage() {
  const route = useRoute();
  const [saved, setSaved] = usePersistentState<Tab>('review-tab', 'period');
  const fromLink = route.query.get('tab');
  const tab: Tab = fromLink === 'trends' || fromLink === 'period' ? fromLink : saved;
  const choose = (t: Tab) => {
    setSaved(t);
    if (fromLink) navigate('review');
  };
  return (
    <div>
      <PageHeader
        icon={<LineChart />}
        title="Review"
        description="Look back on what you finished, what slipped and where the time went"
        actions={
          <Segmented<Tab>
            value={tab}
            onChange={choose}
            options={[
              { value: 'period', label: 'Period review' },
              { value: 'trends', label: 'Trends' },
            ]}
          />
        }
      />
      {tab === 'period' ? <PeriodReview /> : <Trends />}
    </div>
  );
}
