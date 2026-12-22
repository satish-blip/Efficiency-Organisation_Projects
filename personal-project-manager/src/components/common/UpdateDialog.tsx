import { Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { APP_VERSION, openReleasePage } from '@/lib/desktop';
import { cancelUpdate, closeUpdateDialog, runBackupAndInstallUpdate, useUpdater } from '@/store/updater';

function formatMB(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function UpdateDialog() {
  const open = useUpdater((s) => s.dialogOpen);
  const status = useUpdater((s) => s.status);
  const update = useUpdater((s) => s.update);
  const progress = useUpdater((s) => s.progress);
  const downloadStartedAt = useUpdater((s) => s.downloadStartedAt);
  const error = useUpdater((s) => s.error);

  const busy = status === 'backing-up' || status === 'downloading' || status === 'installing';
  const installing = status === 'installing';
  const elapsedSec = downloadStartedAt ? Math.max(0.5, (Date.now() - downloadStartedAt) / 1000) : 0;
  const speedMBs = progress && progress.downloaded > 0 && elapsedSec > 0 ? progress.downloaded / 1024 / 1024 / elapsedSec : 0;
  const pct =
    progress && progress.total && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : status === 'installing'
        ? 100
        : status === 'backing-up'
          ? 8
          : 0;

  if (!update) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && closeUpdateDialog()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Update Sundial</DialogTitle>
          <DialogDescription>
            Version {APP_VERSION} → {update.version}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 px-5 pb-4 text-xs">
          <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-medium">Your data stays completely intact</p>
              <p className="mt-0.5 text-[0.72rem] opacity-90">
                Before installing, Sundial automatically saves a full backup to disk. All projects, tasks, goals, notes, and history carry straight across.
              </p>
            </div>
          </div>

          {update.notes && (
            <div className="max-h-40 overflow-y-auto rounded-lg border bg-muted/30 p-3 whitespace-pre-wrap leading-relaxed text-muted-foreground">
              {update.notes}
            </div>
          )}

          {busy && (
            <div className="space-y-1.5 rounded-lg border bg-muted/20 p-3">
              <div className="flex items-center justify-between text-[0.74rem] font-medium">
                <span>
                  {status === 'backing-up' && '1/3 Saving safety backup…'}
                  {status === 'downloading' &&
                    (progress && progress.downloaded > 0
                      ? `2/3 Downloading signed update (${formatMB(progress.downloaded)}${progress.total ? ` / ${formatMB(progress.total)}` : ''}${speedMBs > 0.05 ? ` · ${speedMBs.toFixed(1)} MB/s` : ''})`
                      : '2/3 Connecting to download server…')}
                  {status === 'installing' && '3/3 Verifying signature, installing & restarting…'}
                </span>
                {pct > 0 && <span className="tabular-nums text-muted-foreground">{pct}%</span>}
              </div>
              <Progress value={pct} />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-destructive">
              {error}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" size="sm" disabled={installing} onClick={() => void openReleasePage(update.url)}>
            <Download /> Download installer manually
          </Button>
          <div className="flex-1" />
          <Button variant="outline" disabled={installing} onClick={() => (busy ? void cancelUpdate() : closeUpdateDialog())}>
            {busy ? 'Cancel' : 'Later'}
          </Button>
          {update.canAutoInstall ? (
            <Button disabled={busy} onClick={() => void runBackupAndInstallUpdate()}>
              <RefreshCw className={busy ? 'animate-spin' : undefined} />
              {busy ? 'Updating…' : 'Backup & Update now'}
            </Button>
          ) : (
            <Button onClick={() => void openReleasePage(update.url)}>
              <Download /> Download installer
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
