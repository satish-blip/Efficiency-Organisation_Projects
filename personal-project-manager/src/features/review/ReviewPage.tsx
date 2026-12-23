import { useState } from 'react';
import { FileText, LineChart } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/tabs';
import { navigate, useRoute } from '@/hooks/useRoute';
import { usePersistentState } from '@/hooks/usePersistentState';
import { useTeam } from '@/hooks/useTeam';
import { useSettings } from '@/store/settings';
import { PeriodReview } from '@/features/reports/ReportsPage';
import { Trends } from '@/features/analytics/AnalyticsPage';
import { Reports as TeamReports } from '@/features/team/Reports';
import { ExecutiveBriefDialog } from './ExecutiveBriefDialog';

type Tab = 'period' | 'trends' | 'team';

/**
 * Review: one unified hub to look back. "Period review" is the weekly, monthly or quarterly summary
 * (with Portfolio RAG health). "Trends" holds the charts. When Team Mode is on, "People & Team"
 * embeds the full People & Project team report right here so all reports live in one place.
 */
export default function ReviewPage() {
  const route = useRoute();
  const teamMode = useSettings((s) => s.teamMode);
  const team = useTeam();
  const [brief, setBrief] = useState(false);
  const [saved, setSaved] = usePersistentState<Tab>('review-tab', 'period');
  const fromLink = route.query.get('tab');
  const rawTab: Tab = fromLink === 'trends' || fromLink === 'period' || fromLink === 'team' ? fromLink : saved;
  const tab: Tab = rawTab === 'team' && !teamMode ? 'period' : rawTab;
  const choose = (t: Tab) => {
    setSaved(t);
    if (fromLink) navigate('review');
  };
  const options: { value: Tab; label: string }[] = [
    { value: 'period', label: 'Period review' },
    { value: 'trends', label: 'Trends' },
    ...(teamMode ? [{ value: 'team' as const, label: 'People & Team' }] : []),
  ];
  return (
    <div>
      <PageHeader
        icon={<LineChart />}
        title="Review"
        description="Look back on what you finished, portfolio health, trends and team workload"
        actions={
          <>
            <Segmented<Tab> value={tab} onChange={choose} options={options} />
            <Button variant="outline" onClick={() => setBrief(true)}>
              <FileText /> Executive Brief
            </Button>
          </>
        }
      />
      {tab === 'period' ? <PeriodReview /> : tab === 'trends' ? <Trends /> : <TeamReports team={team} />}
      {brief && <ExecutiveBriefDialog onClose={() => setBrief(false)} />}
    </div>
  );
}
