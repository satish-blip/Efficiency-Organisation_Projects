/**
 * The door in front of an encrypted section: set it up, unlock it, or get back in with the recovery
 * key. What is inside is mounted only while the vault is open, so locking also clears the screen.
 */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty';
import { Field, Input } from '@/components/ui/input';
import { isDesktop } from '@/lib/desktop';
import { inFrame, vaultUsable, WrongSecret, type Vault } from '@/lib/vault';
import { EMPTY_MASTER, MasterFields, useMaster } from './MasterFields';
import { PasswordInput } from './PasswordInput';
import { RecoveryKey } from './RecoveryKey';

const say = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

function Panel({ icon, title, children, onSubmit }: { icon: ReactNode; title: string; children: ReactNode; onSubmit?: (e: FormEvent) => void }) {
  return (
    <div className="flex justify-center pt-[6vh]">
      <Card className="w-full max-w-md p-5" data-lock-gate>
        <div className="mb-4 flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/60 text-primary [&_svg]:size-4.5">{icon}</span>
          <h1 className="text-base font-semibold tracking-tight">{title}</h1>
        </div>
        {onSubmit ? <form onSubmit={onSubmit} className="grid gap-4">{children}</form> : children}
      </Card>
    </div>
  );
}

/** Runs one slow step at a time and keeps its error. */
function useStep() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>, wrong?: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      setError(e instanceof WrongSecret && wrong ? wrong : say(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}
export { useStep };

export const Spinner = () => <Loader2 className="animate-spin" />;

function SetUp({ vault, intro }: { vault: Vault; intro: ReactNode }) {
  const [master, setMaster] = useState(EMPTY_MASTER);
  const { ready } = useMaster(master);
  const { busy, error, run } = useStep();
  return (
    <Panel
      icon={<ShieldCheck />}
      title={`Set up ${vault.name}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) void run(() => vault.create(master.first));
      }}
    >
      <div className="text-[0.82rem] leading-relaxed text-muted-foreground">{intro}</div>
      <MasterFields value={master} onChange={setMaster} autoFocus />
      <p className="text-[0.75rem] leading-relaxed text-muted-foreground">
        Sundial never stores this password, so nobody can look it up for you. Next you get a recovery key, in case you forget it.
        {!isDesktop && ' For the strongest protection, keep private things in the Mac or Windows app: a browser shares its page with extensions.'}
      </p>
      {error && <p role="alert" className="text-[0.78rem] font-medium text-destructive">{error}</p>}
      <Button type="submit" disabled={!ready || busy}>
        {busy ? <Spinner /> : <Lock />} {busy ? 'Locking it up…' : 'Create vault'}
      </Button>
    </Panel>
  );
}

function Unlock({ vault, unsaved, onForgot }: { vault: Vault; unsaved: boolean; onForgot: () => void }) {
  const [password, setPassword] = useState('');
  const { busy, error, setError, run } = useStep();
  const why = vault.use((s) => s.why);
  return (
    <Panel
      icon={<Lock />}
      title={`${vault.name} is locked`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!password) return;
        void run(() => vault.unlock(password), 'That is not the master password.').then((ok) => !ok && setPassword(''));
      }}
    >
      {why === 'idle' && <p className="text-[0.82rem] text-muted-foreground">It locked itself because you were away.</p>}
      {unsaved && <p className="text-[0.82rem] text-muted-foreground">Your recovery key is waiting to be saved. Unlock to see it again.</p>}
      <Field label="Master password" error={error}>
        <PasswordInput autoFocus value={password} onChange={(e) => { setPassword(e.target.value); if (e.target.value) setError(null); }} what="master password" />
      </Field>
      <Button type="submit" disabled={!password || busy}>
        {busy ? <Spinner /> : <KeyRound />} {busy ? 'Opening…' : 'Unlock'}
      </Button>
      <button type="button" onClick={onForgot} className="justify-self-center text-[0.78rem] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline cursor-pointer">
        Forgot it? Use your recovery key
      </button>
    </Panel>
  );
}

function Recover({ vault, onBack }: { vault: Vault; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [master, setMaster] = useState(EMPTY_MASTER);
  const { ready } = useMaster(master);
  const { busy, error, run } = useStep();
  return (
    <Panel
      icon={<KeyRound />}
      title="Use your recovery key"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && code.trim()) void run(() => vault.recover(code, master.first), 'That recovery key does not open this vault.').then((ok) => ok && onBack());
      }}
    >
      <Field label="Recovery key" error={error}>
        <Input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} className="font-mono" />
      </Field>
      <MasterFields value={master} onChange={setMaster} label="New master password" />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" disabled={!ready || !code.trim() || busy}>
          {busy ? <Spinner /> : <KeyRound />} {busy ? 'Opening…' : 'Set password and open'}
        </Button>
      </div>
    </Panel>
  );
}

/** `intro` says, at set-up, what the section keeps and how. */
export function LockGate({ vault, intro, children }: { vault: Vault; intro: ReactNode; children: ReactNode }) {
  const keyrings = useLiveQuery(() => vault.keyrings(), [vault]);
  const current = vault.use((s) => s.current);
  // From the database, not from this component: the key is still here after another page, a lock or a reload.
  const toSave = useLiveQuery(() => vault.keyToSave(), [vault, current]);
  const [recovering, setRecovering] = useState(false);

  if (!vaultUsable())
    return (
      <EmptyState
        icon={<Lock />}
        title={`${vault.name} cannot open here`}
        description={inFrame() ? 'Sundial is showing inside another page. Open it in a window of its own.' : 'This browser cannot encrypt on this page. Use the desktop app, or open Sundial over https.'}
      />
    );
  if (current) {
    if (toSave?.vault !== current) return null;
    if (!toSave.code) return <>{children}</>;
    return (
      <Panel icon={<KeyRound />} title="Save your recovery key">
        {/* If it locked at that moment, the lock screen is up and the key is shown again after it. */}
        <RecoveryKey key={toSave.code} name={vault.name} code={toSave.code} onDone={() => void vault.keySaved().catch(() => undefined)} />
      </Panel>
    );
  }
  if (!keyrings) return null;
  if (!keyrings.length) return <SetUp vault={vault} intro={intro} />;
  if (recovering) return <Recover vault={vault} onBack={() => setRecovering(false)} />;
  return <Unlock vault={vault} unsaved={keyrings.some((r) => r.unsaved)} onForgot={() => setRecovering(true)} />;
}
