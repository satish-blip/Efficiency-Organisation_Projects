/** Feedback: a short form, a list, and follow-up actions that become SS tasks. */
import { AddRow } from '@/components/common/AddHere';
import { useState } from 'react';
import { MessageSquarePlus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty';
import { useWorkspace } from '@/hooks/useData';
import type { TeamData } from '@/hooks/useTeam';
import { navigate } from '@/hooks/useRoute';
import { deleteFeedback, saveFeedback } from '@/db/teamRepo';
import { askDelete } from '@/lib/deleteActions';
import { shortDate, todayISO, uid } from '@/lib/utils';
import { toast } from '@/store/toast';
import { openTask } from '@/store/ui';
import { FEEDBACK_TYPES, FOLLOW_UP, type Feedback, type FeedbackType, type FollowUpStatus } from '@/types/team';

export const newFeedback = (p: Partial<Feedback> = {}): Feedback => ({
  id: uid(), date: todayISO(), employee_id: '', reviewer_id: null, feedback_type: 'manager', comments: '', rating: null,
  follow_up_actions: '', follow_up_status: 'none', project_id: null, taskId: null, ...p,
});

export function FeedbackDialog({ value, team, onClose }: { value: Feedback | null; team: TeamData; onClose: () => void }) {
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      {value && <FeedbackEditor key={value.id} initial={value} team={team} onClose={onClose} />}
    </Dialog>
  );
}

function FeedbackEditor({ initial, team, onClose }: { initial: Feedback; team: TeamData; onClose: () => void }) {
  const { projects } = useWorkspace();
  const [d, setD] = useState(initial);
  const set = (p: Partial<Feedback>) => setD((x) => ({ ...x, ...p }));
  const isNew = !team.feedback.some((f) => f.id === d.id);
  const people = team.people.map((p) => ({ value: p.id, label: p.name }));
  return (
    <DialogContent className="max-w-lg" aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle>{isNew ? 'Add feedback' : 'Edit feedback'}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
        <Field label="About">
          <NativeSelect autoFocus={!d.employee_id} value={d.employee_id} onChange={(v) => set({ employee_id: v })} placeholder="Pick a person" options={people} />
        </Field>
        <Field label="Type">
          <NativeSelect value={d.feedback_type} onChange={(v: FeedbackType) => set({ feedback_type: v })} options={Object.entries(FEEDBACK_TYPES).map(([value, label]) => ({ value: value as FeedbackType, label }))} />
        </Field>
        <Field label="Comments" className="sm:col-span-2">
          <AutoTextarea autoFocus={!!d.employee_id} minRows={3} maxHeight={300} value={d.comments} onChange={(e) => set({ comments: e.target.value })} placeholder="What went well, what to change" />
        </Field>
        <Field label="Rating (optional)">
          <div className="flex h-8 items-center gap-0.5" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={d.rating === n} aria-label={`${n} of 5`} onClick={() => set({ rating: d.rating === n ? null : n })} className="px-0.5 text-lg leading-none text-amber-500 cursor-pointer">
                {d.rating && n <= d.rating ? '★' : '☆'}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Date">
          <Input type="date" value={d.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
        </Field>
        <Field label="Follow-up action (optional)" className="sm:col-span-2" hint="Becomes a task for the reviewer, so it shows on Today.">
          <AutoTextarea minRows={1} maxHeight={160} value={d.follow_up_actions} onChange={(e) => set({ follow_up_actions: e.target.value, follow_up_status: e.target.value.trim() ? (d.follow_up_status === 'none' ? 'open' : d.follow_up_status) : 'none' })} placeholder="e.g. Agree a study plan" />
        </Field>
        {d.follow_up_actions.trim() && (
          <Field label="Follow-up status">
            <NativeSelect value={d.follow_up_status} onChange={(v: FollowUpStatus) => set({ follow_up_status: v })} options={Object.entries(FOLLOW_UP).map(([value, label]) => ({ value: value as FollowUpStatus, label }))} />
          </Field>
        )}
        <Field label="Reviewer">
          <NativeSelect value={d.reviewer_id ?? ''} onChange={(v) => set({ reviewer_id: v || null })} options={[{ value: '', label: 'Me' }, ...people.filter((p) => p.value !== team.meId)]} />
        </Field>
        <Field label="Project (optional)">
          <NativeSelect value={d.project_id ?? ''} onChange={(v) => set({ project_id: v || null })} placeholder="None" options={projects.map((p) => ({ value: p.id, label: p.name }))} />
        </Field>
      </div>
      <DialogFooter className="justify-between">
        <div className="flex flex-wrap gap-1">
          {!isNew && d.employee_id && (
            <Button variant="ghost" onClick={() => { onClose(); navigate('team', d.employee_id); }}>
              Open report
            </Button>
          )}
          {!isNew && d.taskId && (
            <Button variant="ghost" onClick={() => { onClose(); openTask(d.taskId!); }}>
              Open task
            </Button>
          )}
          {!isNew && (
            <Button
              variant="ghost"
              className="text-red-700 hover:bg-red-500/10 hover:text-red-700 dark:text-red-300 dark:hover:text-red-300"
              onClick={() => void askDelete({ title: 'Delete this feedback?', detail: d.taskId ? 'Its follow-up task stays in Tasks.' : undefined, run: () => deleteFeedback(d.id), done: 'Feedback deleted', after: onClose })}
            >
              <Trash2 /> Delete
            </Button>
          )}
        </div>
        <Button
          onClick={async () => {
            if (!d.employee_id) return toast('Pick who the feedback is about', { tone: 'error' });
            if (!d.comments.trim()) return toast('Add a comment', { tone: 'error' });
            await saveFeedback({ ...d, reviewer_id: d.reviewer_id || null });
            toast('Feedback saved', { tone: 'success', description: d.follow_up_actions.trim() && !d.taskId ? 'The follow-up is now a task.' : undefined });
            onClose();
          }}
        >
          Save
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

const PAGE = 10;

export function FeedbackList({ team, onEdit, onAdd }: { team: TeamData; onEdit: (f: Feedback) => void; onAdd: () => void }) {
  const [who, setWho] = useState('');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const needle = q.trim().toLowerCase();
  const all = team.feedback
    .filter((f) => (!who || f.employee_id === who) && (!kind || f.feedback_type === kind) && (!needle || `${f.comments} ${f.follow_up_actions} ${team.nameOf(f.employee_id)}`.toLowerCase().includes(needle)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const list = all.slice(0, shown);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search feedback…" className="h-8 w-44 text-xs" aria-label="Search feedback" />
        <NativeSelect aria-label="Person" className="w-44" value={who} onChange={setWho} options={[{ value: '', label: 'Everyone' }, ...team.people.map((p) => ({ value: p.id, label: p.name }))]} />
        <NativeSelect aria-label="Type" className="w-36" value={kind} onChange={setKind} options={[{ value: '', label: 'All types' }, ...Object.entries(FEEDBACK_TYPES).map(([value, label]) => ({ value, label }))]} />
      </div>
      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<MessageSquarePlus />} title="No feedback yet" description="Log praise, coaching notes and 1:1 points. Follow-ups become tasks." />
        </Card>
      ) : (
        <Card className="divide-y">
          {list.map((f) => (
            <button key={f.id} onClick={() => onEdit(f)} className="flex w-full items-start gap-3 p-3 text-left text-[0.8rem] hover:bg-accent/40 cursor-pointer">
              <div className="w-14 shrink-0 text-[0.72rem] text-muted-foreground">{shortDate(f.date)}</div>
              <div className="min-w-0 flex-1">
                <div className="mb-0.5 flex flex-wrap items-center gap-2">
                  <span className="font-medium">{team.nameOf(f.employee_id)}</span>
                  <Badge tone="gray">{FEEDBACK_TYPES[f.feedback_type]}</Badge>
                  {f.rating && <span className="text-amber-500" aria-label={`${f.rating} of 5`}>{'★'.repeat(f.rating)}</span>}
                </div>
                <p className="line-clamp-2">{f.comments}</p>
                {f.follow_up_actions && (
                  <p className="mt-0.5 line-clamp-1 text-[0.72rem] text-muted-foreground">
                    Follow-up: {f.follow_up_actions} · <span className={f.follow_up_status === 'done' ? '' : 'font-medium text-amber-800 dark:text-amber-300'}>{FOLLOW_UP[f.follow_up_status]}</span>
                  </p>
                )}
              </div>
            </button>
          ))}
          <AddRow label="Add feedback" onClick={onAdd} />
          {all.length > shown && (
            <div className="p-2 text-center">
              <Button variant="ghost" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                Show {Math.min(PAGE, all.length - shown)} more
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
