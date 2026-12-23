import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/tabs';
import { useWorkspace } from '@/hooks/useData';
import { useTeam } from '@/hooks/useTeam';
import { briefToMarkdown, buildExecutiveBrief, loadLabel, RAG_LABEL, summaryLine, UPCOMING_DAYS, type Capped, type ExecutiveBrief } from '@/lib/executiveBrief';
import { renderMarkdown } from '@/lib/markdown';
import type { RagStatus } from '@/lib/portfolioHealth';
import { shortDate } from '@/lib/utils';
import { useSettings } from '@/store/settings';
import { toast } from '@/store/toast';

type BriefPeriod = 'week' | 'month' | 'quarter';

/** Put Markdown on the clipboard, with a formatted copy that Slack, Gmail and Outlook use when pasting. */
async function copyBrief(markdown: string): Promise<void> {
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([markdown], { type: 'text/plain' }),
          'text/html': new Blob([renderMarkdown(markdown)], { type: 'text/html' }),
        }),
      ]);
      return;
    }
  } catch {
    /* rich copy refused: plain text below */
  }
  await navigator.clipboard.writeText(markdown);
}

/** One page on the portfolio: copy it into a message, or print it (or save it as a PDF). */
export function ExecutiveBriefDialog({ onClose }: { onClose: () => void }) {
  const { goals, projects, tasks, timeEntries, progress } = useWorkspace();
  const team = useTeam();
  const teamMode = useSettings((s) => s.teamMode);
  const weekStartsOn = useSettings((s) => s.weekStartsOn);
  const [period, setPeriod] = useState<BriefPeriod>('week');
  const [includePersonal, setIncludePersonal] = useState(false);
  const hasPersonal = projects.some((p) => p.category === 'Personal') || goals.some((g) => g.category === 'Personal') || tasks.some((t) => !t.projectId && !t.goalId);

  const brief = useMemo(
    () => buildExecutiveBrief({ projects, goals, tasks, timeEntries, progress, people: teamMode ? team.people : null, meId: team.meId, period, weekStartsOn, includePersonal, now: new Date() }),
    [projects, goals, tasks, timeEntries, progress, teamMode, team.people, team.meId, period, weekStartsOn, includePersonal],
  );

  // While this is open, printing (also with the keyboard) prints only the page below.
  useEffect(() => {
    document.documentElement.setAttribute('data-print-sheet', '');
    return () => document.documentElement.removeAttribute('data-print-sheet');
  }, []);

  const copy = async () => {
    try {
      await copyBrief(briefToMarkdown(brief));
      toast('Brief copied', { description: 'Paste it into Slack, Teams or an email.', tone: 'success' });
    } catch {
      toast('Could not copy to clipboard', { tone: 'error' });
    }
  };

  const print = () => {
    // The page title becomes the suggested PDF name.
    const title = document.title;
    document.title = `${brief.title}, ${brief.periodLabel}`;
    window.print();
    document.title = title;
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-w-3xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>Executive brief</DialogTitle>
          <DialogDescription>One page to share: health, milestones and risks{teamMode ? ', and team load' : ''}.</DialogDescription>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Segmented<BriefPeriod>
              size="sm"
              value={period}
              onChange={setPeriod}
              options={[
                { value: 'week', label: 'This week' },
                { value: 'month', label: 'This month' },
                { value: 'quarter', label: 'This quarter' },
              ]}
            />
            {hasPersonal && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Switch checked={includePersonal} onCheckedChange={setIncludePersonal} /> Include personal work
              </label>
            )}
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto border-t bg-muted/40 p-3 sm:p-5">
          <div className="mx-auto max-w-[720px] rounded-lg border bg-white p-5 shadow-[var(--shadow-soft)] sm:p-7">
            <BriefSheet brief={brief} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => void copy()}>
            <Copy /> Copy as Markdown
          </Button>
          <Button onClick={print}>
            <Printer /> Print / Save as PDF
          </Button>
        </DialogFooter>
        {createPortal(
          <div className="print-sheet" aria-hidden="true">
            <BriefSheet brief={brief} />
          </div>,
          document.body,
        )}
      </DialogContent>
    </Dialog>
  );
}

/* The sheet is paper: fixed light colors in every theme, on screen and in print. */
const INK = '#111827';
const SOFT = '#4b5563';
const RULE = '#d1d5db';
const RAG_COLOR: Record<RagStatus, string> = { green: '#0f7a4f', amber: '#9a5b00', red: '#b42318' };
const RAG_MARK: Record<RagStatus, string> = { green: '●', amber: '▲', red: '■' };

function Rag({ status }: { status: RagStatus }) {
  return (
    <span style={{ color: RAG_COLOR[status], fontWeight: 600, whiteSpace: 'nowrap' }}>
      <span aria-hidden="true">{RAG_MARK[status]}</span> {RAG_LABEL[status]}
    </span>
  );
}

function Block({ title, children, more }: { title: string; children: ReactNode; more: number }) {
  return (
    <section style={{ breakInside: 'avoid', minWidth: 0 }}>
      <h3 style={{ fontSize: 12.5, fontWeight: 700, borderBottom: `1px solid ${RULE}`, paddingBottom: 3, marginBottom: 5 }}>{title}</h3>
      {children}
      {more > 0 && <p style={{ color: SOFT, marginTop: 3 }}>+{more} more</p>}
    </section>
  );
}

const None = ({ children }: { children: ReactNode }) => <p style={{ color: SOFT }}>{children}</p>;
const cell = { padding: '3px 8px 3px 0', verticalAlign: 'top', overflowWrap: 'anywhere' } as const;
const num = { ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const;
const head = { ...cell, color: SOFT, fontWeight: 500, textAlign: 'left', whiteSpace: 'nowrap' } as const;

function Dated({ list, empty }: { list: Capped<{ title: string; project: string | null; date: string }>; empty: string }) {
  if (!list.rows.length) return <None>{empty}</None>;
  return (
    <ul style={{ display: 'grid', gap: 3 }}>
      {list.rows.map((r, i) => (
        <li key={i} style={{ display: 'grid', gridTemplateColumns: '46px minmax(0,1fr)', gap: 6 }}>
          <span style={{ color: SOFT, fontVariantNumeric: 'tabular-nums' }}>{shortDate(r.date)}</span>
          <span style={{ overflowWrap: 'anywhere' }}>
            {r.title}
            {r.project && <span style={{ color: SOFT }}> · {r.project}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function BriefSheet({ brief: b }: { brief: ExecutiveBrief }) {
  return (
    <article style={{ color: INK, fontSize: 11.5, lineHeight: 1.4, display: 'grid', gap: 14 }}>
      <div>
        <h2 style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.01em' }}>{b.title}</h2>
        <p style={{ color: SOFT }}>
          {b.periodLabel} · as of {b.asOf}
        </p>
        <p style={{ marginTop: 6, fontSize: 12.5 }}>{summaryLine(b)}</p>
      </div>

      <Block title="Portfolio health" more={b.health.more}>
        {b.health.rows.length ? (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={head}>Project</th>
                <th style={head}>Status</th>
                <th style={{ ...head, textAlign: 'right' }}>Done</th>
                <th style={{ ...head, textAlign: 'right' }}>Due</th>
                <th className="max-sm:hidden" style={{ ...head, paddingLeft: 8 }}>Next milestone</th>
              </tr>
            </thead>
            <tbody>
              {b.health.rows.map((r, i) => (
                <tr key={i} style={{ borderTop: `1px solid ${RULE}` }}>
                  <td style={{ ...cell, fontWeight: 600 }}>{r.name}</td>
                  <td style={cell}>
                    <Rag status={r.rag} />
                  </td>
                  <td style={num}>{r.progress}%</td>
                  <td style={num}>{r.due ? shortDate(r.due) : 'None'}</td>
                  <td className="max-sm:hidden" style={{ ...cell, paddingLeft: 8, color: r.next ? INK : SOFT }}>{r.next ?? 'None set'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <None>No active projects.</None>
        )}
      </Block>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 18 }}>
        <Block title="Completed milestones" more={b.completed.more}>
          <Dated list={b.completed} empty="None this period." />
        </Block>
        <Block title={`Next ${UPCOMING_DAYS} days`} more={b.upcoming.more}>
          <Dated list={b.upcoming} empty="No milestones due." />
        </Block>
      </div>

      <Block title="Top risks and blockers" more={b.risks.more}>
        {b.risks.rows.length ? (
          <ul style={{ display: 'grid', gap: 3 }}>
            {b.risks.rows.map((r, i) => (
              <li key={i} style={{ display: 'grid', gridTemplateColumns: '12px minmax(0,1fr)', gap: 6 }}>
                <span aria-hidden="true" style={{ color: RAG_COLOR[r.level] }}>
                  {RAG_MARK[r.level]}
                </span>
                <span style={{ overflowWrap: 'anywhere' }}>
                  <strong>{r.title}</strong> <span style={{ color: SOFT }}>{r.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <None>None right now.</None>
        )}
      </Block>

      {b.team && (
        <Block title="Team load, next 7 days" more={b.team.more}>
          {b.team.rows.length ? (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {b.team.rows.map((r, i) => (
                  <tr key={i} style={{ borderTop: i ? `1px solid ${RULE}` : undefined }}>
                    <td style={{ ...cell, fontWeight: 600 }}>{r.name}</td>
                    <td style={cell}>{loadLabel(r.tone)}</td>
                    <td style={num}>
                      {r.hours}h of {r.capacity}h
                    </td>
                    <td style={{ ...num, fontWeight: 600 }}>{r.utilization}%</td>
                    <td style={{ ...num, color: r.overdue ? RAG_COLOR.red : SOFT }}>{r.overdue} overdue</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <None>No people yet.</None>
          )}
        </Block>
      )}
    </article>
  );
}
