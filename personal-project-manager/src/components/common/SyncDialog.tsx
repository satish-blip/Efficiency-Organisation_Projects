import { useState } from 'react';
import { ArrowDownToLine, Eye, EyeOff, GitMerge } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { MIN_PASSPHRASE } from '@/lib/cryptoBox';
import { changedFields, COLLECTION_LABEL, deletionsLookSafe, MAIN_COLLECTIONS, planCounts, rowTitle, type MergePlan, type SyncCollection } from '@/lib/merge';
import { applyMerge, openSync, postponeMerge, setPassphrase, syncedLabel, takeOtherDevice, useSync, type PendingMerge } from '@/lib/syncFolder';
import { cn, pluralize } from '@/lib/utils';
import { toast } from '@/store/toast';

/** Sync Folder: what another device changed, before anything is merged; and the passphrase. */
export function SyncDialog() {
  const dialog = useSync((s) => s.dialog);
  const pending = useSync((s) => s.pending);
  const showReview = dialog === 'review' && pending !== null;
  return (
    <Dialog open={showReview || dialog === 'passphrase'} onOpenChange={(o) => !o && openSync(null)}>
      {showReview ? (
        <DialogContent className="max-w-xl">
          <Review key={pending.file.savedAt} pending={pending} />
        </DialogContent>
      ) : (
        <DialogContent className="max-w-md">{dialog === 'passphrase' && <Passphrase />}</DialogContent>
      )}
    </Dialog>
  );
}

const SHOWN = 30;
const KIND = {
  added: { label: 'New', className: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300' },
  updated: { label: 'Changed', className: 'bg-sky-500/12 text-sky-800 dark:text-sky-300' },
  deleted: { label: 'Deleted', className: 'bg-rose-500/12 text-rose-800 dark:text-rose-300' },
} as const;

interface Line {
  key: string;
  kind: keyof typeof KIND;
  title: string;
  detail: string;
}

function linesOf(plan: MergePlan, c: SyncCollection): Line[] {
  return [
    ...plan.updated.filter((x) => x.collection === c).map((x): Line => ({ key: x.key, kind: 'updated', title: rowTitle(c, x.row), detail: x.local ? changedFields(x.local, x.row).join(' · ') : '' })),
    ...plan.added.filter((x) => x.collection === c).map((x): Line => ({ key: x.key, kind: 'added', title: rowTitle(c, x.row), detail: '' })),
    ...plan.deleted.filter((x) => x.collection === c).map((x): Line => ({ key: x.key, kind: 'deleted', title: rowTitle(c, x.row), detail: '' })),
  ];
}

function Review({ pending }: { pending: PendingMerge }) {
  const { file, plan, sampleHere, records } = pending;
  const [deletions, setDeletions] = useState(() => deletionsLookSafe(plan, records));
  const [busy, setBusy] = useState(false);
  const counts = planCounts(plan);
  const rest = counts.filter((c) => !MAIN_COLLECTIONS.includes(c.collection));
  const checkinDays = Object.keys(plan.checkins).length;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      toast('Nothing was merged', { description: e instanceof Error ? e.message : String(e), tone: 'error', duration: 9000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Newer changes from {file.deviceName}</DialogTitle>
        <DialogDescription>
          Saved {syncedLabel(file.savedAt)}. {sampleHere ? 'This device only has the sample data.' : 'Nothing changes here until you choose Smart Merge.'}
        </DialogDescription>
      </DialogHeader>
      <div className="max-h-[52dvh] space-y-4 overflow-y-auto px-5 pb-4">
        {MAIN_COLLECTIONS.map((c) => {
          const lines = linesOf(plan, c);
          if (!lines.length) return null;
          return (
            <section key={c} aria-label={COLLECTION_LABEL[c][1]}>
              <h3 className="mb-1 text-xs font-semibold capitalize">
                {COLLECTION_LABEL[c][1]} <span className="font-normal tabular-nums text-muted-foreground">{lines.length}</span>
              </h3>
              <ul className="divide-y rounded-lg border">
                {lines.slice(0, SHOWN).map((l) => (
                  <li key={`${l.kind}:${l.key}`} className="flex items-start gap-2.5 px-3 py-2 text-xs">
                    <span className={cn('mt-px w-16 shrink-0 rounded-full px-2 py-0.5 text-center text-[0.68rem] font-medium', KIND[l.kind].className)}>{KIND[l.kind].label}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block break-words font-medium', l.kind === 'deleted' && !deletions && 'text-muted-foreground')}>{l.title}</span>
                      {l.detail && <span className="block break-words text-muted-foreground">{l.detail}</span>}
                    </span>
                  </li>
                ))}
                {lines.length > SHOWN && <li className="px-3 py-2 text-xs text-muted-foreground">and {lines.length - SHOWN} more</li>}
              </ul>
            </section>
          );
        })}
        {(rest.length > 0 || checkinDays > 0) && (
          <p className="text-xs text-muted-foreground">
            Also{' '}
            {[...rest.map((r) => { const n = r.added + r.updated + r.deleted; return `${n} ${COLLECTION_LABEL[r.collection][n === 1 ? 0 : 1]}`; }), ...(checkinDays ? [`routine check-ins for ${pluralize(checkinDays, 'day')}`] : [])].join(', ')}
            .
          </p>
        )}
        {plan.keptLocal > 0 && !sampleHere && (
          <p className="text-xs text-muted-foreground">{pluralize(plan.keptLocal, 'record')} changed more recently here and will stay as {plan.keptLocal === 1 ? 'it is' : 'they are'}.</p>
        )}
        {plan.deleted.length > 0 && !sampleHere && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs">
            <Checkbox className="mt-0.5" checked={deletions} onCheckedChange={(v) => setDeletions(v === true)} />
            <span className="min-w-0">
              <span className="font-medium">Also delete {pluralize(plan.deleted.length, 'record')} here</span>
              <span className="block text-muted-foreground">Deleted on {file.deviceName}. Untick to keep {plan.deleted.length === 1 ? 'it' : 'them'} on this device.</span>
            </span>
          </label>
        )}
      </div>
      <DialogFooter>
        <span className="mr-auto self-center text-xs text-muted-foreground">A restore point is saved first.</span>
        <Button variant="ghost" size="sm" disabled={busy} onClick={postponeMerge}>
          Not now
        </Button>
        {sampleHere ? (
          <>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(() => applyMerge(false))}>
              Add to sample data
            </Button>
            <Button size="sm" disabled={busy} onClick={() => void run(takeOtherDevice)}>
              <ArrowDownToLine /> Use this data
            </Button>
          </>
        ) : (
          <Button size="sm" disabled={busy} onClick={() => void run(() => applyMerge(deletions))}>
            <GitMerge /> Smart Merge
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

function Passphrase() {
  const locked = useSync((s) => s.locked);
  const [text, setText] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await setPassphrase(text);
      toast('Passphrase set', { description: 'New files in the sync folder are encrypted.', tone: 'success' });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (text.length >= MIN_PASSPHRASE && !busy) void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>{locked ? 'Enter your sync passphrase' : 'Choose a passphrase'}</DialogTitle>
        <DialogDescription>
          {locked ? 'The files in your sync folder are encrypted.' : 'Use the same one on every device. Write it down somewhere safe: it is never stored, so it can’t be recovered.'}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2 px-5 pb-4">
        <div className="flex items-center gap-2">
          <Input
            type={shown ? 'text' : 'password'}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder={`At least ${MIN_PASSPHRASE} characters`}
            aria-label="Sync passphrase"
            aria-invalid={error !== null}
            aria-describedby="sync-pass-error"
          />
          <Button type="button" variant="ghost" size="icon" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide passphrase' : 'Show passphrase'} aria-pressed={shown}>
            {shown ? <EyeOff /> : <Eye />}
          </Button>
        </div>
        <p id="sync-pass-error" role="alert" className="min-h-4 text-xs text-destructive">
          {error}
        </p>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" size="sm" onClick={() => openSync(null)}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={busy || text.length < MIN_PASSPHRASE}>
          {busy ? 'Checking' : 'Save'}
        </Button>
      </DialogFooter>
    </form>
  );
}
