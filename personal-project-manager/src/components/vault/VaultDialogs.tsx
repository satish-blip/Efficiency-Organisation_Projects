/** What can be changed about an open vault: its master password, recovery key, other devices' vaults, and deleting it. */
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/input';
import { toast } from '@/store/toast';
import type { Vault } from '@/lib/vault';
import { Spinner, useStep } from './LockGate';
import { EMPTY_MASTER, MasterFields, useMaster } from './MasterFields';
import { PasswordInput } from './PasswordInput';
import { RecoveryKey } from './RecoveryKey';

export type VaultDialog = 'password' | 'recovery' | 'join' | 'destroy' | null;

const WRONG = 'That is not the master password.';

function Shell({ title, text, children, onClose }: { title: string; text: string; children: ReactNode; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Ask({ children, busy, ready, verb, destructive, onClose, onSubmit }: { children: ReactNode; busy: boolean; ready: boolean; verb: string; destructive?: boolean; onClose: () => void; onSubmit: () => void }) {
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (ready && !busy) onSubmit();
      }}
    >
      <div className="grid gap-3 px-5 pb-5">{children}</div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={!ready || busy}>
          {busy && <Spinner />} {verb}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ChangePassword({ vault, onClose }: { vault: Vault; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [master, setMaster] = useState(EMPTY_MASTER);
  const { ready } = useMaster(master);
  const { busy, error, run } = useStep();
  const save = async () => {
    if (!(await run(() => vault.changePassword(current, master.first), WRONG))) return;
    toast('Master password changed', { description: 'Older backups still open with the old one.', tone: 'success' });
    onClose();
  };
  return (
    <Shell title="Change master password" text="Your recovery key stays the same." onClose={onClose}>
      <Ask busy={busy} ready={ready && !!current} verb="Change it" onClose={onClose} onSubmit={() => void save()}>
        <Field label="Current master password" error={error}>
          <PasswordInput autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} what="current password" />
        </Field>
        <MasterFields value={master} onChange={setMaster} label="New master password" />
      </Ask>
    </Shell>
  );
}

function NewRecoveryKey({ vault, onClose }: { vault: Vault; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const { busy, error, run } = useStep();
  if (code)
    return (
      <Shell title="Save your new recovery key" text="The old one no longer works." onClose={() => undefined}>
        <div className="px-5 pb-5">
          <RecoveryKey name={vault.name} code={code} onDone={onClose} />
        </div>
      </Shell>
    );
  return (
    <Shell title="Make a new recovery key" text="Do this if you lost the old one, or someone may have seen it." onClose={onClose}>
      <Ask busy={busy} ready={!!password} verb="Make a new key" onClose={onClose} onSubmit={() => void run(async () => setCode(await vault.changeRecoveryKey(password)), WRONG)}>
        <Field label="Master password" error={error}>
          <PasswordInput autoFocus value={password} onChange={(e) => setPassword(e.target.value)} what="master password" />
        </Field>
      </Ask>
    </Shell>
  );
}

function Join({ vault, onClose }: { vault: Vault; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const { busy, error, run } = useStep();
  const save = async () => {
    if (!(await run(() => vault.join(password), 'That does not open them.'))) return;
    toast('Opened', { description: 'From now on they open with this device’s master password too.', tone: 'success' });
    onClose();
  };
  return (
    <Shell title="Open records from another device" text={`${vault.name} was set up there with a master password of its own. Type that one, once.`} onClose={onClose}>
      <Ask busy={busy} ready={!!password} verb="Open them" onClose={onClose} onSubmit={() => void save()}>
        <Field label="The other device’s master password" error={error}>
          <PasswordInput autoFocus value={password} onChange={(e) => setPassword(e.target.value)} what="master password" />
        </Field>
      </Ask>
    </Shell>
  );
}

function Destroy({ vault, what, onClose }: { vault: Vault; what: string; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const { busy, error, run } = useStep();
  const save = async () => {
    const ok = await run(async () => {
      await vault.confirm(password);
      await vault.destroy();
    }, WRONG);
    if (ok) toast(`${vault.name} deleted`, { description: 'Backups made before now still hold an encrypted copy.' });
  };
  return (
    <Shell title={`Delete ${what}?`} text="This cannot be undone with Ctrl+Z. Backups made before now still hold an encrypted copy." onClose={onClose}>
      <Ask busy={busy} ready={!!password} verb="Delete everything in it" destructive onClose={onClose} onSubmit={() => void save()}>
        <Field label="Master password" error={error}>
          <PasswordInput autoFocus value={password} onChange={(e) => setPassword(e.target.value)} what="master password" />
        </Field>
      </Ask>
    </Shell>
  );
}

/** `what` names the contents, as in "Delete all saved logins?" */
export function VaultDialogs({ vault, what, dialog, onClose }: { vault: Vault; what: string; dialog: VaultDialog; onClose: () => void }) {
  if (dialog === 'password') return <ChangePassword vault={vault} onClose={onClose} />;
  if (dialog === 'recovery') return <NewRecoveryKey vault={vault} onClose={onClose} />;
  if (dialog === 'join') return <Join vault={vault} onClose={onClose} />;
  if (dialog === 'destroy') return <Destroy vault={vault} what={what} onClose={onClose} />;
  return null;
}
