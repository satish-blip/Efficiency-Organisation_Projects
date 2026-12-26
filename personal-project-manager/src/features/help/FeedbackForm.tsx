import { useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { usePersistentState } from '@/hooks/usePersistentState';
import { openWebLink } from '@/lib/desktop';
import { FEEDBACK_LIST_URL, feedbackContext, feedbackIssue, type FeedbackKind } from '@/lib/feedback';
import { toast } from '@/store/toast';

const PLACEHOLDER: Record<FeedbackKind, string> = {
  idea: 'What would make Sundial better for you?',
  problem: 'What did you do, what happened, and what did you expect?',
  other: 'What would you like to say?',
};

const copy = (text: string) => navigator.clipboard.writeText(text).then(() => true, () => false);

/** Write feedback here, then send it on GitHub (see lib/feedback.ts for why it takes two steps). */
export function FeedbackForm() {
  // Kept until the person clears it: Sundial cannot see whether it was sent on GitHub.
  const [draft, setDraft] = usePersistentState<{ kind: FeedbackKind; text: string }>('feedback-draft', { kind: 'idea', text: '' });
  const [opened, setOpened] = useState<null | 'filled' | 'paste' | 'copy-failed'>(null);
  const empty = !draft.text.trim();

  const change = (next: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...next }));
    setOpened(null);
  };

  const send = async () => {
    const issue = feedbackIssue(draft.kind, draft.text);
    const copied = issue.paste && (await copy(issue.body));
    openWebLink(issue.url);
    setOpened(!issue.paste ? 'filled' : copied ? 'paste' : 'copy-failed');
  };

  const copyMessage = async () => {
    const ok = await copy(feedbackIssue(draft.kind, draft.text).body);
    toast(ok ? 'Message copied' : 'Could not copy the message', { tone: ok ? 'success' : 'error' });
  };

  return (
    <div className="space-y-3 rounded-2xl border bg-card p-4 shadow-[var(--shadow-soft)] sm:p-6">
      <Segmented<FeedbackKind>
        value={draft.kind}
        onChange={(kind) => change({ kind })}
        options={[
          { value: 'idea', label: 'Idea' },
          { value: 'problem', label: 'Problem' },
          { value: 'other', label: 'Something else' },
        ]}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="feedback-message">Your message</Label>
        <AutoTextarea id="feedback-message" minRows={4} value={draft.text} onChange={(e) => change({ text: e.target.value })} placeholder={PLACEHOLDER[draft.kind]} />
      </div>
      <p className="text-xs text-muted-foreground">
        Feedback is public: anyone can read it on GitHub, next to your GitHub name. Leave out private or client details. “{feedbackContext()}” is added at the end; nothing else from Sundial is sent.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => void send()} disabled={empty}>
          <ExternalLink /> Continue on GitHub
        </Button>
        <Button variant="outline" onClick={() => void copyMessage()} disabled={empty}>
          <Copy /> Copy message
        </Button>
        <Button variant="ghost" onClick={() => openWebLink(FEEDBACK_LIST_URL)}>
          See earlier feedback
        </Button>
      </div>
      <div role="status">
        {opened && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 basis-64">
              <b>Not sent yet.</b>{' '}
              {opened === 'filled' && 'GitHub is open in your browser with your message filled in. Sign in if it asks, then press Create there.'}
              {opened === 'paste' && 'Your message is long, so it was copied. On the GitHub page, paste it into the description, then press Create.'}
              {opened === 'copy-failed' && 'Your message is too long to fill in. Select and copy it above, paste it into the description on the GitHub page, then press Create.'}
            </span>
            <Button variant="outline" size="sm" onClick={() => change({ text: '' })}>
              I sent it, clear this
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
