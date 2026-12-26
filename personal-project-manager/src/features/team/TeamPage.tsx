import { RenameInput } from '@/components/common/RenameInput';
import { DeleteButton } from '@/components/common/DeleteButton';
import { askDelete } from '@/lib/deleteActions';
import { toast } from '@/store/toast';
/**
 * Team mode's home: org chart with work on it, people, reports, feedback, meetings, and moving the
 * team in and out of Team OS. Only reachable when Team mode is on in Settings.
 */
import { AddRow } from '@/components/common/AddHere';
import { useEffect, useState } from 'react';
import { CalendarPlus, MessageSquarePlus, Network, RefreshCw, Settings as SettingsIcon, UserPlus } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Segmented } from '@/components/ui/tabs';
import { Input, NativeSelect } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty';
import { Badge } from '@/components/ui/badge';
import { useTeam } from '@/hooks/useTeam';
import { navigate, useRoute } from '@/hooks/useRoute';
import { useWorkspace } from '@/hooks/useData';
import { newPerson, deleteTeamUnit, renameTeamUnit, syncLinkedTasks } from '@/db/teamRepo';
import { updateSettings, useSettings } from '@/store/settings';
import { readTeamOSLocal, planTeamImport } from '@/lib/teamos';
import { responsibleId } from '@/lib/team';
import { pluralize, todayISO } from '@/lib/utils';
import type { Feedback, Meeting, Person } from '@/types/team';
import { OrgChart } from './OrgChart';
import { FlowChart } from './FlowChart';
import { PersonDialog } from './PersonDialog';
import { PersonReport } from './PersonReport';
import { FeedbackDialog, FeedbackList, newFeedback } from './Feedback';
import { MeetingDialog, MeetingList, newMeeting } from './Meetings';
import { Reports } from './Reports';
import { ImportExport, ImportFromFileButton, useImport } from './ImportExport';
import { Avatar, LoadBar } from './ui';

type Tab = 'org' | 'flow' | 'people' | 'reports' | 'feedback' | 'meetings' | 'data';
const TABS: { value: Tab; label: string }[] = [
  { value: 'org', label: 'Org chart' },
  { value: 'flow', label: 'Flowchart' },
  { value: 'people', label: 'People' },
  { value: 'reports', label: 'Reports' },
  { value: 'feedback', label: 'Feedback' },
  { value: 'meetings', label: 'Meetings' },
  { value: 'data', label: 'Import & export' },
];

export function TeamPage() {
  const on = useSettings((s) => s.teamMode);
  const team = useTeam();
  const route = useRoute();
  const [editing, setEditing] = useState<Person | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const tab = (route.query.get('tab') as Tab) || 'org';
  const setTab = (t: Tab) => navigate('team', null, t === 'org' ? undefined : { tab: t });

  // Follow-ups and action items finished in Tasks show as done here.
  useEffect(() => {
    if (on) void syncLinkedTasks();
  }, [on]);

  if (!on) {
    return (
      <div>
        <PageHeader icon={<Network />} title="Team" />
        <Card>
          <EmptyState
            icon={<Network />}
            title="Team mode is off"
            description="Team mode adds an org chart, assigning tasks to people, accountability, feedback and people reports. Your personal pages stay exactly as they are."
            action={
              <div className="flex gap-2">
                <Button onClick={() => updateSettings({ teamMode: true })}>Switch on Team mode</Button>
                <Button variant="outline" onClick={() => navigate('settings')}>
                  <SettingsIcon /> Settings
                </Button>
              </div>
            }
          />
        </Card>
      </div>
    );
  }

  const person = route.param ? team.personById.get(route.param) : undefined;
  const dialogs = (
    <>
      <PersonDialog person={editing} onClose={() => setEditing(null)} />
      <FeedbackDialog value={feedback} team={team} onClose={() => setFeedback(null)} />
      <MeetingDialog value={meeting} team={team} onClose={() => setMeeting(null)} />
    </>
  );

  if (route.param && team.loaded) {
    return (
      <div>
        {dialogs}
        {person ? (
          <PersonReport person={person} team={team} onEdit={() => setEditing(person)} onFeedback={() => setFeedback(newFeedback({ employee_id: person.id }))} />
        ) : (
          <Card>
            <EmptyState icon={<Network />} title="Person not found" description="They may have been removed." action={<Button onClick={() => navigate('team')}>Back to Team</Button>} />
          </Card>
        )}
      </div>
    );
  }

  return (
    <div>
      {dialogs}
      <PageHeader
        icon={<Network />}
        title="Team"
        description={team.people.length ? `${pluralize(team.people.length, 'person', 'people')} · ${pluralize(team.units.length, 'team')}` : undefined}
        guide={team.people.length ? undefined : 'Bring in your org chart or start a new team'}
        actions={
          team.people.length > 0 && (
            // One filled button: the main thing to add on this tab.
            <div className="flex flex-wrap gap-1.5">
              {tab === 'feedback' ? (
                <Button size="sm" onClick={() => setFeedback(newFeedback())}>
                  <MessageSquarePlus /> Add feedback
                </Button>
              ) : tab === 'meetings' ? (
                <Button size="sm" onClick={() => setMeeting(newMeeting())}>
                  <CalendarPlus /> New meeting note
                </Button>
              ) : (
                <>
                  <Button variant="outline" size="sm" onClick={() => setFeedback(newFeedback())}>
                    <MessageSquarePlus /> Feedback
                  </Button>
                  <Button size="sm" onClick={() => setEditing(newPerson({ manager_id: team.meId }))}>
                    <UserPlus /> Add person
                  </Button>
                </>
              )}
            </div>
          )
        }
      />
      {team.loaded && team.people.length === 0 && tab !== 'data' ? (
        <GetStarted onAdd={() => setEditing(newPerson())} />
      ) : (
        <>
          <div className="mb-3 no-print">
            <Segmented value={tab} onChange={setTab} options={TABS} className="max-sm:hidden" />
            <NativeSelect aria-label="Team section" className="w-full sm:hidden" value={tab} onChange={setTab} options={TABS} />
          </div>
          {tab === 'org' && <OrgChart team={team} onAdd={(managerId) => setEditing(newPerson({ manager_id: managerId }))} />}
          {tab === 'flow' && <FlowChart team={team} onAdd={(managerId) => setEditing(newPerson({ manager_id: managerId }))} />}
          {tab === 'people' && <PeopleList team={team} onEdit={setEditing} />}
          {tab === 'reports' && <Reports team={team} />}
          {tab === 'feedback' && <FeedbackList team={team} onEdit={setFeedback} onAdd={() => setFeedback(newFeedback())} />}
          {tab === 'meetings' && <MeetingList team={team} onEdit={setMeeting} onAdd={() => setMeeting(newMeeting())} />}
          {tab === 'data' && <ImportExport hasPeople={team.people.length > 0} />}
        </>
      )}
    </div>
  );
}

/** First visit: three ways in. */
function GetStarted({ onAdd }: { onAdd: () => void }) {
  const { dialog, run } = useImport();
  const local = readTeamOSLocal();
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {dialog}
      <Card className="flex flex-col gap-2 p-4">
        <RefreshCw className="size-5 text-primary" />
        <h2 className="text-sm font-semibold">Pull from Team OS</h2>
        <p className="flex-1 text-[0.78rem] text-muted-foreground">
          {local ? `Team OS on this device has ${pluralize(local.people.length, 'person', 'people')}. Bring them in with their projects, tasks, feedback and meetings.` : 'No Team OS data in this browser yet. Use a backup file instead.'}
        </p>
        <Button disabled={!local} onClick={() => local && void run('Team OS on this device', () => planTeamImport(local))}>
          Pull from Team OS
        </Button>
      </Card>
      <Card className="flex flex-col gap-2 p-4">
        <Network className="size-5 text-primary" />
        <h2 className="text-sm font-semibold">Import a file</h2>
        <p className="flex-1 text-[0.78rem] text-muted-foreground">A Team OS backup (.json) or an Employees sheet (.csv) with Name, Job Title and Manager columns.</p>
        <ImportFromFileButton run={run}>Choose a file</ImportFromFileButton>
      </Card>
      <Card className="flex flex-col gap-2 p-4">
        <UserPlus className="size-5 text-primary" />
        <h2 className="text-sm font-semibold">Start a new team</h2>
        <p className="flex-1 text-[0.78rem] text-muted-foreground">Add yourself first, then your reports. Or paste a list on the Import &amp; export tab.</p>
        <div className="flex gap-2">
          <Button onClick={onAdd}>Add a person</Button>
          <Button variant="outline" onClick={() => navigate('team', null, { tab: 'data' })}>
            Paste a list
          </Button>
        </div>
      </Card>
    </div>
  );
}

function PeopleList({ team, onEdit }: { team: ReturnType<typeof useTeam>; onEdit: (p: Person) => void }) {
  const { tasks, projectById } = useWorkspace();
  const [q, setQ] = useState('');
  const today = todayISO();
  const load = new Map<string, { open: number; overdue: number }>();
  for (const t of tasks) {
    if (t.status === 'done') continue;
    const r = responsibleId(t, projectById, team.meId);
    if (!r) continue;
    const s = load.get(r) ?? { open: 0, overdue: 0 };
    s.open++;
    if (t.dueDate && t.dueDate < today) s.overdue++;
    load.set(r, s);
  }
  const n = q.trim().toLowerCase();
  const list = team.people.filter((p) => !n || [p.name, p.job_title, p.responsibilities, ...p.skills].some((s) => s.toLowerCase().includes(n)));
  return (
    <div className="space-y-3">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, title, skill or responsibility" className="max-w-sm" aria-label="Search people" />
      <Card className="divide-y">
        {list.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-3 p-3">
            <Avatar name={p.name} />
            <button className="min-w-40 flex-1 text-left cursor-pointer" onClick={() => navigate('team', p.id)}>
              <div className="flex items-center gap-2 text-[0.85rem] font-medium">
                {p.name} {p.id === team.meId && <Badge tone="blue">You</Badge>}
              </div>
              <div className="text-[0.72rem] text-muted-foreground">
                {p.job_title || 'No title'}
                {p.team_id && ` · ${team.unitById.get(p.team_id)?.name}`}
                {p.manager_id && ` · reports to ${team.nameOf(p.manager_id)}`}
              </div>
            </button>
            <div className="hidden max-w-xs flex-wrap gap-1 md:flex">
              {p.skills.slice(0, 4).map((s) => (
                <Badge key={s}>{s}</Badge>
              ))}
            </div>
            <LoadBar open={load.get(p.id)?.open ?? 0} overdue={load.get(p.id)?.overdue ?? 0} />
            <Button variant="ghost" size="sm" onClick={() => onEdit(p)}>
              Edit
            </Button>
          </div>
        ))}
        {list.length === 0 && <p className="p-4 text-[0.8rem] text-muted-foreground">Nobody matches.</p>}
        <AddRow label="Add person" onClick={() => onEdit(newPerson({ manager_id: team.meId }))} />
      </Card>
      <TeamUnits team={team} />
    </div>
  );
}

/** The teams people are in: rename one, or delete it. */
function TeamUnits({ team }: { team: ReturnType<typeof useTeam> }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  if (!team.units.length) return null;
  const size = new Map<string, number>();
  for (const p of team.people) if (p.team_id) size.set(p.team_id, (size.get(p.team_id) ?? 0) + 1);
  return (
    <Card className="p-3" data-team-units>
      <h2 className="mb-2 text-sm font-semibold">Teams</h2>
      <ul className="divide-y">
        {[...team.units].sort((a, b) => a.name.localeCompare(b.name)).map((u) => (
          <li key={u.id} className="flex items-center gap-2 py-1.5 text-[0.8rem]">
            {renaming === u.id ? (
              <RenameInput
                value={u.name}
                label="Rename team"
                className="flex-1 px-1"
                onDone={(name) => {
                  setRenaming(null);
                  if (name) void renameTeamUnit(u.id, name).then((err) => err && toast(err, { tone: 'error' }));
                }}
              />
            ) : (
              <span className="min-w-0 flex-1 truncate font-medium">{u.name}</span>
            )}
            <span className="shrink-0 text-[0.72rem] text-muted-foreground">{pluralize(size.get(u.id) ?? 0, 'person', 'people')}</span>
            <Button variant="ghost" size="sm" onClick={() => setRenaming(u.id)} aria-label={`Rename the team ${u.name}`}>
              Rename
            </Button>
            <DeleteButton
              label={`Delete the team ${u.name}`}
              onClick={() => void askDelete({ title: `Delete the team “${u.name}”?`, detail: 'Its people, projects and notes stay, without this team.', run: () => deleteTeamUnit(u.id), done: 'Team deleted' })}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}
