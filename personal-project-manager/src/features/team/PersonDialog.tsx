import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { useTeam } from '@/hooks/useTeam';
import { deleteLine, newPerson, removePerson, saveLine, savePerson, saveTeamUnit } from '@/db/teamRepo';
import { askDelete } from '@/lib/deleteActions';
import { RELATIONSHIPS, type Person, type Relationship } from '@/types/team';
import { getSettings, updateSettings } from '@/store/settings';
import { toast } from '@/store/toast';
import { pluralize } from '@/lib/utils';
import { wouldLoop } from '@/lib/team';

/** Add or edit a person. `person` null = closed; a person with no name = new. */
export function PersonDialog({ person, onClose }: { person: Person | null; onClose: () => void }) {
  return (
    <Dialog open={!!person} onOpenChange={(o) => !o && onClose()}>
      {person && <PersonEditor key={person.id} initial={person} onClose={onClose} />}
    </Dialog>
  );
}

function PersonEditor({ initial, onClose }: { initial: Person; onClose: () => void }) {
  const team = useTeam();
  const isNew = !team.personById.has(initial.id);
  const [draft, setDraft] = useState(initial);
  const [teamName, setTeamName] = useState(initial.team_id ? team.unitById.get(initial.team_id)?.name ?? '' : '');
  const [skills, setSkills] = useState(initial.skills.join(', '));
  const [isMe, setIsMe] = useState(getSettings().meId === initial.id);
  const [lineTo, setLineTo] = useState('');
  const [lineType, setLineType] = useState<Relationship>('dotted');
  const set = (patch: Partial<Person>) => setDraft((d) => ({ ...d, ...patch }));
  const managers = team.people.filter((p) => p.id !== draft.id && !wouldLoop(draft.id, p.id, team.people));
  const myLines = team.lines.filter((l) => l.employee_id === draft.id);

  const save = async (another = false) => {
    const unit = teamName.trim() ? await saveTeamUnit(teamName) : null;
    const err = await savePerson({ ...draft, team_id: unit?.id ?? null, skills: skills.split(/[;,]/).map((s) => s.trim()).filter(Boolean) });
    if (err) return toast(err, { tone: 'error' });
    if (isMe) updateSettings({ meId: draft.id });
    else if (getSettings().meId === draft.id) updateSettings({ meId: null });
    toast(isNew ? `${draft.name.trim()} added` : 'Saved', { tone: 'success' });
    if (another) {
      setDraft(newPerson({ manager_id: draft.manager_id, team_id: unit?.id ?? null }));
      setSkills('');
      setIsMe(false);
    } else onClose();
  };

  return (
    <DialogContent className="max-w-xl" aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle>{isNew ? 'Add a person' : draft.name || 'Edit person'}</DialogTitle>
      </DialogHeader>
      <form
        className="grid gap-3 px-5 pb-5 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Name">
          <Input autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Asha Rao" />
        </Field>
        <Field label="Job title">
          <Input value={draft.job_title} onChange={(e) => set({ job_title: e.target.value })} placeholder="e.g. Senior Analyst" />
        </Field>
        <Field label="Reports to">
          <NativeSelect value={draft.manager_id ?? ''} onChange={(v) => set({ manager_id: v || null })} placeholder="Nobody (top of the chart)" options={managers.map((p) => ({ value: p.id, label: p.name }))} />
        </Field>
        <Field label="Team">
          <Input list="team-units" value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="e.g. Reserving" />
          <datalist id="team-units">
            {team.units.map((u) => (
              <option key={u.id} value={u.name} />
            ))}
          </datalist>
        </Field>
        <Field label="Weekly capacity (hours)" hint="Used for workload utilization in Team & People reports (default 40h).">
          <Input
            type="number"
            min={1}
            max={80}
            value={draft.weeklyCapacityHours ?? 40}
            onChange={(e) => set({ weeklyCapacityHours: Math.max(1, Math.min(80, Number(e.target.value) || 40)) })}
          />
        </Field>
        <Field label="Skills" hint="Separate with commas.">
          <Input value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Python, Reserving, IFRS 17" />
        </Field>
        <Field label="Areas of responsibility" className="sm:col-span-2">
          <AutoTextarea minRows={2} maxHeight={260} value={draft.responsibilities} onChange={(e) => set({ responsibilities: e.target.value })} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <AutoTextarea minRows={2} maxHeight={260} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        {!isNew && (
          <Field label="Also reports to (dotted line)" className="sm:col-span-2">
            <div className="space-y-1.5">
              {myLines.map((l) => (
                <div key={l.id} className="flex items-center justify-between rounded-md border px-2 py-1 text-[0.8rem]">
                  <span>
                    {team.nameOf(l.manager_id)} <span className="text-muted-foreground">· {RELATIONSHIPS[l.relationship_type]}</span>
                  </span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void askDelete({ title: `Remove the dotted line to ${team.nameOf(l.manager_id)}?`, verb: 'Remove', run: () => deleteLine(l.id), done: 'Dotted line removed' })}>
                    Remove
                  </Button>
                </div>
              ))}
              <div className="flex gap-1.5">
                <NativeSelect aria-label="Second manager" className="flex-1" value={lineTo} onChange={setLineTo} placeholder="Pick a person" options={team.people.filter((p) => p.id !== draft.id && p.id !== draft.manager_id).map((p) => ({ value: p.id, label: p.name }))} />
                <NativeSelect aria-label="Relationship" className="w-32" value={lineType} onChange={setLineType} options={Object.entries(RELATIONSHIPS).map(([value, label]) => ({ value: value as Relationship, label }))} />
                <Button type="button" variant="outline" disabled={!lineTo} onClick={() => void saveLine({ employee_id: draft.id, manager_id: lineTo, relationship_type: lineType }).then(() => setLineTo(''))}>
                  Add
                </Button>
              </div>
            </div>
          </Field>
        )}
        <label className="flex items-center gap-2 text-[0.8rem] sm:col-span-2 cursor-pointer">
          <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={isMe} onChange={(e) => setIsMe(e.target.checked)} />
          This is me <span className="text-muted-foreground">(for "My team" and unassigned team tasks)</span>
        </label>
        <button type="submit" hidden />
      </form>
      <DialogFooter className="justify-between">
        <div>
          {!isNew && (
            <Button
              variant="ghost"
              className="text-red-700 hover:bg-red-500/10 hover:text-red-700 dark:text-red-300 dark:hover:text-red-300"
              onClick={() => {
                const reports = team.people.filter((p) => p.manager_id === draft.id).length;
                void askDelete({
                  title: `Remove ${draft.name} from the team?`,
                  detail: `Their tasks become unassigned${reports ? ` and their ${reports === 1 ? 'report' : pluralize(reports, 'report')} move${reports === 1 ? 's' : ''} up a level` : ''}. Notes about them are kept.`,
                  verb: 'Remove',
                  run: () => removePerson(draft.id),
                  done: `${draft.name} removed`,
                  after: onClose,
                });
              }}
            >
              <Trash2 /> Remove
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          {isNew && (
            <Button variant="outline" onClick={() => void save(true)}>
              Save and add another
            </Button>
          )}
          <Button onClick={() => void save()}>{isNew ? 'Add person' : 'Save'}</Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}
