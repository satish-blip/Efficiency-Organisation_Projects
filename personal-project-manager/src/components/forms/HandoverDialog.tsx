import { useEffect, useMemo, useState } from 'react';
import { ClipboardCopy, FileOutput, FileSpreadsheet, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { exportHandoverExcel, handoverBlobs, makeHandoverText } from '@/db/handoverRepo';
import { useWorkspace } from '@/hooks/useData';
import { collectHandover, countsText, type HandoverScope } from '@/lib/handover';
import { copyTextLater, downloadFile, pluralize } from '@/lib/utils';
import { createStore, useStore } from '@/store/createStore';
import { toast } from '@/store/toast';

const store = createStore<{ scope: HandoverScope | null }>({ scope: null });
/** Hand over a task (or several), a project or a goal, with everything beneath it. */
export const openHandover = (scope: HandoverScope) => store.set({ scope });
const close = () => store.set({ scope: null });

const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Shows what goes into a handover, lets notes be left out, and saves it as Excel (to import) or text (to read). */
export function HandoverDialog() {
  const scope = useStore(store, (s) => s.scope);
  const { goals, projects, tasks, notes } = useWorkspace();
  const collected = useMemo(() => (scope ? collectHandover({ goals, projects, tasks, notes, people: [] }, scope) : null), [scope, goals, projects, tasks, notes]);
  /** Only the notes someone ticked or unticked; the rest follow the default. */
  const [choice, setChoice] = useState<Record<string, boolean>>({});
  const [withFiles, setWithFiles] = useState(true);
  const [files, setFiles] = useState({ count: 0, bytes: 0 });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setChoice({});
    setWithFiles(true);
  }, [scope]);

  const chosen = useMemo(() => (collected?.notes ?? []).filter((n) => choice[n.note.id] ?? !n.keepBack).map((n) => n.note), [collected, choice]);
  useEffect(() => {
    if (!collected) return;
    let current = true;
    void handoverBlobs({ ...collected, notes: chosen }).then(({ blobs, bytes }) => current && setFiles({ count: blobs.length, bytes }));
    return () => {
      current = false;
    };
  }, [collected, chosen]);

  if (!scope || !collected) return null;

  const run = async (what: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await what();
    } catch (e) {
      console.error(e);
      toast('Could not make the file', { tone: 'error', description: 'Nothing was changed.' });
    } finally {
      setBusy(false);
    }
  };
  const excel = () =>
    run(async () => {
      const name = await exportHandoverExcel(scope.kind, collected, chosen, withFiles);
      close();
      toast('Handover ready', { tone: 'success', description: `Send ${name}. They import it in Settings, under Data & backups.`, duration: 10_000 });
    });
  const saveText = () =>
    run(async () => {
      const { name, text } = await makeHandoverText(scope.kind, collected, chosen);
      downloadFile(name, text, 'text/plain');
    });
  const copyText = () =>
    run(async () => {
      await copyTextLater(makeHandoverText(scope.kind, collected, chosen).then((h) => h.text));
      toast('Handover copied as text', { tone: 'success' });
    });

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            <FileOutput className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 truncate">Hand over “{collected.title}”</span>
          </DialogTitle>
          <DialogDescription>Your own copy stays as it is. The file is made on this device and nothing is sent.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 px-5 pb-4 [&>*]:min-w-0">
          <div className="rounded-lg border bg-primary/5 px-3 py-2.5 text-xs" data-handover-counts>
            <p className="font-medium">{countsText({ ...collected, notes: chosen })}</p>
            <p className="mt-0.5 text-muted-foreground">
              With descriptions, dates, statuses and hours. Reminders and time slots on Today stay with you.
            </p>
          </div>

          {collected.notes.length > 0 && (
            <fieldset>
              <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Notes to include</legend>
              <div className="max-h-44 space-y-px overflow-y-auto rounded-md border">
                {collected.notes.map(({ note, keepBack }) => (
                  <label key={note.id} className="flex cursor-pointer items-center gap-2.5 px-2.5 py-1.5 text-xs odd:bg-muted/30">
                    <Checkbox checked={choice[note.id] ?? !keepBack} onCheckedChange={(v) => setChoice((c) => ({ ...c, [note.id]: v === true }))} />
                    <span className="min-w-0 flex-1 truncate">{note.title || 'Untitled note'}</span>
                    {keepBack && <span className="shrink-0 text-muted-foreground">{keepBack}</span>}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {files.count > 0 && (
            <div className="flex items-center justify-between gap-3 text-xs">
              <span>
                Attached files and pictures <span className="text-muted-foreground">({pluralize(files.count, 'file')}, {fileSize(files.bytes)}, Excel file only)</span>
              </span>
              <Switch checked={withFiles} onCheckedChange={setWithFiles} aria-label="Include attached files and pictures" />
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Excel</span> is the file to import: it opens in Excel to read, and Sundial brings everything back from it. <span className="font-medium text-foreground">Text</span> is only for reading or pasting into an email.
          </p>
        </div>
        <DialogFooter className="flex-wrap">
          <Button variant="ghost" onClick={() => void copyText()} disabled={busy}>
            <ClipboardCopy /> Copy text
          </Button>
          <Button variant="outline" onClick={() => void saveText()} disabled={busy}>
            <FileText /> Text file
          </Button>
          <Button onClick={() => void excel()} disabled={busy}>
            <FileSpreadsheet /> Excel file
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
