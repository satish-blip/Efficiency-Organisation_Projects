/** Bring a team in (Team OS, a file, pasted rows) and send it back out (Team OS backup, CSV, Team OS on this device). */
import { useRef, useState } from 'react';
import { ClipboardPaste, Download, FileUp, RefreshCw, Send, Sparkles, Upload } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { exportBackup, importBackup } from '@/db/backup';
import { clearTeam, syncLinkedTasks } from '@/db/teamRepo';
import { buildTeamOSExport, employeesCSV, exportFileName, isTeamOSData, planPeopleText, planTeamImport, readTeamOSLocal, sendToTeamOSLocal, type ImportPlan, type Kind } from '@/lib/teamos';
import { downloadFile, readFileAsText } from '@/lib/utils';
import { toast } from '@/store/toast';
import { navigate } from '@/hooks/useRoute';

const KIND_LABEL: Record<Kind, string> = { people: 'People', teams: 'Teams', lines: 'Dotted lines', projects: 'Projects', tasks: 'Tasks', feedback: 'Feedback', meetings: 'Meetings' };

/** Runs a planned import with a preview, then applies it with Undo. */
export function useImport() {
  const [plan, setPlan] = useState<{ plan: ImportPlan; source: string } | null>(null);
  const dialog = (
    <Dialog open={!!plan} onOpenChange={(o) => !o && setPlan(null)}>
      {plan && (
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Check before importing</DialogTitle>
            <DialogDescription>From {plan.source}. Records are matched by name, so nothing is duplicated.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 px-4 pb-4">
            <table className="w-full text-[0.8rem]">
              <thead className="text-left text-[0.7rem] text-muted-foreground">
                <tr>
                  <th className="py-1 font-medium" />
                  <th className="py-1 text-right font-medium">New</th>
                  <th className="py-1 text-right font-medium">Changed</th>
                  <th className="py-1 text-right font-medium">Unchanged</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(Object.keys(KIND_LABEL) as Kind[])
                  .filter((k) => plan.plan.counts[k].new + plan.plan.counts[k].changed + plan.plan.counts[k].unchanged > 0)
                  .map((k) => (
                    <tr key={k}>
                      <td className="py-1.5">{KIND_LABEL[k]}</td>
                      <td className="py-1.5 text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-300">{plan.plan.counts[k].new}</td>
                      <td className="py-1.5 text-right tabular-nums">{plan.plan.counts[k].changed}</td>
                      <td className="py-1.5 text-right tabular-nums text-muted-foreground">{plan.plan.counts[k].unchanged}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {plan.plan.errors.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2 text-[0.75rem]">
                <p className="mb-1 font-medium">{plan.plan.errors.length} things to know</p>
                <ul className="list-disc space-y-0.5 pl-4">
                  {plan.plan.errors.slice(0, 8).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            {plan.plan.empty && <p className="text-[0.8rem] text-muted-foreground">Everything is already up to date.</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlan(null)}>
              Cancel
            </Button>
            <Button
              disabled={plan.plan.empty}
              onClick={async () => {
                const before = await exportBackup();
                await plan.plan.apply();
                const made = await syncLinkedTasks();
                setPlan(null);
                toast('Team imported', {
                  tone: 'success',
                  description: made ? `${made} open actions and follow-ups are now tasks.` : undefined,
                  action: { label: 'Undo', onClick: () => void importBackup(before, 'replace') },
                  duration: 10000,
                });
              }}
            >
              Import
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
  const run = async (source: string, make: () => Promise<ImportPlan>) => {
    try {
      setPlan({ plan: await make(), source });
    } catch (e) {
      toast('Could not read that', { tone: 'error', description: e instanceof Error ? e.message : undefined });
    }
  };
  return { dialog, run };
}

export function ImportFromFileButton({ run, children = 'Import a file' }: { run: ReturnType<typeof useImport>['run']; children?: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant="outline" onClick={() => input.current?.click()}>
        <FileUp /> {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".json,.csv,.tsv,.txt,application/json,text/csv"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const text = await readFileAsText(f);
          if (/\.json$/i.test(f.name) || text.trim().startsWith('{')) {
            const data = JSON.parse(text);
            if (!isTeamOSData(data)) return toast('That JSON is not a Team OS backup', { tone: 'error', description: 'Use Team OS → Backup → Download backup, or an Employees CSV.' });
            void run(f.name, () => planTeamImport(data));
          } else void run(f.name, () => planPeopleText(text));
        }}
      />
    </>
  );
}

export function ImportExport({ hasPeople }: { hasPeople: boolean }) {
  const { dialog, run } = useImport();
  const [paste, setPaste] = useState('');
  const local = readTeamOSLocal();
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {dialog}
      <Card className="space-y-3 p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Upload className="size-4" /> Bring a team in
        </h2>
        <div className="space-y-2">
          <Button disabled={!local} onClick={() => local && void run('Team OS on this device', () => planTeamImport(local))}>
            <RefreshCw /> {local ? `Pull from Team OS (${local.people.length} people)` : 'No Team OS data on this device'}
          </Button>
          <p data-guide className="text-[0.72rem] text-muted-foreground">Reads the team saved in Team OS in this browser: people, org chart, projects, tasks, feedback and meetings. Pull again any time to update.</p>
        </div>
        <div className="space-y-2">
          <ImportFromFileButton run={run}>Import a Team OS backup or Employees CSV</ImportFromFileButton>
          <p data-guide className="text-[0.72rem] text-muted-foreground">Same column names as Team OS: Name, Job Title, Manager (or Reports To), Team, Skills, Areas of Responsibility, Notes.</p>
        </div>
        <div className="space-y-2">
          <AutoTextarea minRows={4} maxHeight={280} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Paste people" placeholder={'Paste rows from Excel (with a header row), or one person per line:\nAsha Rao, Senior Analyst, reports to Ben Lee\nBen Lee, Actuarial Manager'} />
          <Button variant="outline" disabled={!paste.trim()} onClick={() => void run('pasted list', () => planPeopleText(paste)).then(() => setPaste(''))}>
            <ClipboardPaste /> Preview pasted people
          </Button>
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Send className="size-4" /> Send the team out
        </h2>
        <p data-guide className="text-[0.72rem] text-muted-foreground">Exports people, the org chart, team projects and their tasks, feedback and meetings. Personal projects and Wellness never leave Sundial.</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!hasPeople} onClick={async () => downloadFile(exportFileName(), JSON.stringify(await buildTeamOSExport(), null, 1))}>
            <Download /> Team OS backup (.json)
          </Button>
          <Button variant="outline" disabled={!hasPeople} onClick={async () => downloadFile('Employees.csv', await employeesCSV(), 'text/csv')}>
            <Download /> Employees sheet (.csv)
          </Button>
        </div>
        <div className="space-y-1.5 border-t pt-3">
          <Button
            variant="outline"
            disabled={!hasPeople}
            onClick={async () => {
              const n = await sendToTeamOSLocal();
              toast(`Sent ${n} people to Team OS on this device`, { tone: 'success', description: "Team OS's previous data is saved as a snapshot in its Backup page." });
            }}
          >
            <Send /> Send to Team OS on this device
          </Button>
          <p className="text-[0.72rem] text-muted-foreground">Replaces the team in Team OS in this browser. Team OS keeps a snapshot of what it had, so it can be restored there.</p>
        </div>
        <div className="space-y-1.5 border-t pt-3">
          <Button
            variant="ghost"
            className="text-red-700 hover:bg-red-500/10 hover:text-red-700 dark:text-red-300 dark:hover:text-red-300"
            disabled={!hasPeople}
            onClick={async () => {
              const before = await exportBackup();
              await clearTeam();
              toast('Started a new team', { description: 'People, feedback and meetings were cleared. Projects and tasks stay.', action: { label: 'Undo', onClick: () => void importBackup(before, 'replace') }, duration: 10000 });
            }}
          >
            <Sparkles /> Start a new team
          </Button>
          <p className="text-[0.72rem] text-muted-foreground">Clears people, feedback and meetings so you can build a different team. A restore point is kept.</p>
        </div>
      </Card>
      <p className="text-[0.72rem] text-muted-foreground lg:col-span-2">
        Backups and restore points for everything (the team, your planner, Wellness and Team OS on this device) are in one place:{' '}
        <button className="font-medium text-primary hover:underline cursor-pointer" onClick={() => navigate('settings')}>
          Settings → Data &amp; backups
        </button>
        .
      </p>
    </div>
  );
}
