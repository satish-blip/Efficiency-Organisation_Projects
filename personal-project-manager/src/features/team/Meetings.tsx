/** Meeting notes: attendees, notes, decisions and action items that become SS tasks. */
import { AddRow } from '@/components/common/AddHere';
import { useState } from 'react';
import { CalendarPlus, Plus, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty';
import { MultiSelect } from '@/components/common/MultiSelect';
import { useWorkspace } from '@/hooks/useData';
import type { TeamData } from '@/hooks/useTeam';
import { deleteMeeting, saveMeeting } from '@/db/teamRepo';
import { askDelete, useDraftDelete } from '@/lib/deleteActions';
import { putBack, shortDate, todayISO, uid } from '@/lib/utils';
import { toast } from '@/store/toast';
import { DateChips } from './ui';
import { MEETING_TYPES, type ActionItem, type Meeting, type MeetingType } from '@/types/team';

export const newMeeting = (p: Partial<Meeting> = {}): Meeting => ({
  id: uid(), date: todayISO(), meeting_type: 'one_on_one', title: '', project_id: null, attendee_ids: [], notes: '', decisions: '', action_items: [], ...p,
});

export function MeetingDialog({ value, team, onClose }: { value: Meeting | null; team: TeamData; onClose: () => void }) {
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      {value && <MeetingEditor key={value.id} initial={value} team={team} onClose={onClose} />}
    </Dialog>
  );
}

function MeetingEditor({ initial, team, onClose }: { initial: Meeting; team: TeamData; onClose: () => void }) {
  const { projects } = useWorkspace();
  const [d, setD] = useState(initial);
  const set = (p: Partial<Meeting>) => setD((x) => ({ ...x, ...p }));
  const setItem = (i: number, p: Partial<ActionItem>) => set({ action_items: d.action_items.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  const isNew = !team.meetings.some((m) => m.id === d.id);
  const draftDelete = useDraftDelete();
  const removeItem = (item: ActionItem, i: number) => {
    const remove = () => setD((x) => ({ ...x, action_items: x.action_items.filter((_, j) => j !== i) }));
    // An empty line holds nothing to lose.
    if (!item.description.trim()) return remove();
    void draftDelete({
      title: `Delete the action “${item.description.trim()}”?`,
      detail: item.taskId ? 'Its task stays in Tasks.' : undefined,
      done: 'Action deleted',
      remove,
      restore: () => setD((x) => ({ ...x, action_items: putBack(x.action_items, item, i) })),
    });
  };
  const people = team.people.map((p) => ({ value: p.id, label: p.name }));
  return (
    <DialogContent className="max-w-2xl" aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle>{isNew ? 'New meeting note' : d.title || 'Meeting'}</DialogTitle>
      </DialogHeader>
      <div className="grid max-h-[70vh] gap-3 overflow-y-auto px-4 pb-4 sm:grid-cols-3">
        <Field label="Title" className="sm:col-span-3">
          <AutoTextarea autoFocus minRows={1} maxHeight={120} value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. 1:1 with Asha" />
        </Field>
        <Field label="Type">
          <NativeSelect value={d.meeting_type} onChange={(v: MeetingType) => set({ meeting_type: v })} options={Object.entries(MEETING_TYPES).map(([value, label]) => ({ value: value as MeetingType, label }))} />
        </Field>
        <Field label="Date">
          <Input type="date" value={d.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
        </Field>
        <Field label="Project (optional)">
          <NativeSelect value={d.project_id ?? ''} onChange={(v) => set({ project_id: v || null })} placeholder="None" options={projects.map((p) => ({ value: p.id, label: p.name }))} />
        </Field>
        <Field label="Attendees" className="sm:col-span-3">
          <MultiSelect label="People" options={people} selected={d.attendee_ids} onChange={(attendee_ids) => set({ attendee_ids })} />
        </Field>
        <Field label="Notes" className="sm:col-span-3">
          <AutoTextarea minRows={3} maxHeight={300} value={d.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <Field label="Decisions" className="sm:col-span-3">
          <AutoTextarea minRows={2} maxHeight={260} value={d.decisions} onChange={(e) => set({ decisions: e.target.value })} />
        </Field>
        <Field label="Action items" className="sm:col-span-3" hint="Each open action becomes a task for its owner.">
          <div className="space-y-1.5">
            {d.action_items.map((a, i) => (
              <div key={i} className="flex flex-wrap items-center gap-1.5 rounded-lg border p-1.5">
                <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={a.done} onChange={(e) => setItem(i, { done: e.target.checked })} aria-label="Done" />
                <AutoTextarea minRows={1} maxHeight={120} className="min-w-40 flex-1" value={a.description} onChange={(e) => setItem(i, { description: e.target.value })} placeholder="What needs doing" aria-label="Action" />
                <NativeSelect aria-label="Owner" className="w-36" value={a.owner_id ?? ''} onChange={(v) => setItem(i, { owner_id: v || null })} options={[{ value: '', label: 'Me' }, ...people.filter((p) => p.value !== team.meId)]} />
                <Button variant="ghost" size="icon-sm" aria-label="Remove action" onClick={() => removeItem(a, i)}>
                  <X />
                </Button>
                <div className="basis-full pl-5">
                  <DateChips label="Due" value={a.due_date} onChange={(due_date) => setItem(i, { due_date })} />
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => set({ action_items: [...d.action_items, { description: '', owner_id: null, due_date: null, done: false, taskId: null }] })}>
              <Plus /> Add action
            </Button>
          </div>
        </Field>
      </div>
      <DialogFooter className="justify-between">
        <div>
          {!isNew && (
            <Button
              variant="ghost"
              className="text-red-700 hover:bg-red-500/10 hover:text-red-700 dark:text-red-300 dark:hover:text-red-300"
              onClick={() => void askDelete({ title: `Delete the meeting “${initial.title}”?`, detail: 'Its notes and decisions go too. Tasks made from its actions stay in Tasks.', run: () => deleteMeeting(d.id), done: 'Meeting deleted', after: onClose })}
            >
              <Trash2 /> Delete
            </Button>
          )}
        </div>
        <Button
          onClick={async () => {
            if (!d.title.trim()) return toast('A meeting needs a title', { tone: 'error' });
            await saveMeeting({ ...d, title: d.title.trim(), action_items: d.action_items.filter((a) => a.description.trim()).map((a) => ({ ...a, owner_id: a.owner_id || null })) });
            toast('Meeting saved', { tone: 'success' });
            onClose();
          }}
        >
          Save
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function MeetingList({ team, onEdit, onAdd }: { team: TeamData; onEdit: (m: Meeting) => void; onAdd: () => void }) {
  const [q, setQ] = useState('');
  const [who, setWho] = useState('');
  const [kind, setKind] = useState('');
  const needle = q.trim().toLowerCase();
  const list = team.meetings
    .filter(
      (m) =>
        (!who || m.attendee_ids.includes(who)) &&
        (!kind || m.meeting_type === kind) &&
        (!needle || `${m.title} ${m.notes} ${m.decisions}`.toLowerCase().includes(needle)),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search meetings…" className="h-8 w-44 text-xs" aria-label="Search meetings" />
        <NativeSelect aria-label="Attendee" className="w-44" value={who} onChange={setWho} options={[{ value: '', label: 'All attendees' }, ...team.people.map((p) => ({ value: p.id, label: p.name }))]} />
        <NativeSelect aria-label="Meeting type" className="w-36" value={kind} onChange={setKind} options={[{ value: '', label: 'All types' }, ...Object.entries(MEETING_TYPES).map(([value, label]) => ({ value, label }))]} />
      </div>
      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarPlus />} title="No meeting notes yet" description="Keep 1:1s and project reviews here. Action items become tasks." />
        </Card>
      ) : (
        <Card className="divide-y">
          {list.map((m) => {
            const open = m.action_items.filter((a) => !a.done).length;
            return (
              <button key={m.id} onClick={() => onEdit(m)} className="flex w-full items-start gap-3 p-3 text-left text-[0.8rem] hover:bg-accent/40 cursor-pointer">
                <div className="w-16 shrink-0 text-[0.72rem] text-muted-foreground">{shortDate(m.date)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{m.title}</span>
                    <Badge tone="gray">{MEETING_TYPES[m.meeting_type]}</Badge>
                    {open > 0 && <Badge tone="amber">{open} open actions</Badge>}
                  </div>
                  <p className="truncate text-[0.72rem] text-muted-foreground">{m.attendee_ids.map((a) => team.nameOf(a)).join(', ') || 'No attendees'}</p>
                  {m.decisions && <p className="mt-0.5 line-clamp-1">Decided: {m.decisions}</p>}
                </div>
              </button>
            );
          })}
          <AddRow label="New meeting note" onClick={onAdd} />
        </Card>
      )}
    </div>
  );
}
