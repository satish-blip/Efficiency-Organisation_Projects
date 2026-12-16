/** Assigning by drag and drop (org chart cards and the drop dock's people). */
import type { TeamData } from '@/hooks/useTeam';
import { setTaskField } from '@/lib/dropActions';
import { setManager } from '@/db/teamRepo';
import { toast } from '@/store/toast';

export async function assignTask(team: Pick<TeamData, 'meId' | 'nameOf'>, taskId: string, personId: string) {
  const mine = personId === team.meId;
  await setTaskField(taskId, { assigneeId: mine ? null : personId }, mine ? 'Assigned to you' : `Assigned to ${team.nameOf(personId)}`);
}

/** Change who someone reports to, with Undo. */
export async function moveUnder(team: Pick<TeamData, 'personById' | 'nameOf'>, id: string, managerId: string | null) {
  if (id === managerId) return;
  const before = team.personById.get(id)?.manager_id ?? null;
  if (before === managerId) return;
  const err = await setManager(id, managerId);
  if (err) return toast(err, { tone: 'error' });
  toast(`${team.nameOf(id)} now reports to ${managerId ? team.nameOf(managerId) : 'nobody'}`, { action: { label: 'Undo', onClick: () => void setManager(id, before) } });
}

