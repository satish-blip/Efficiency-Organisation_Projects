/** The few choices of Finances, and its lock. */
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/input';
import { Spinner, useStep } from '@/components/vault/LockGate';
import { EMPTY_MASTER, MasterFields, useMaster } from '@/components/vault/MasterFields';
import { PasswordInput } from '@/components/vault/PasswordInput';
import { RecoveryKey } from '@/components/vault/RecoveryKey';
import { savePrefs, useFinance } from '@/db/financeRepo';
import { CURRENCIES } from '@/lib/finance/money';
import { financeVault } from '@/lib/finance/vault';
import { toast } from '@/store/toast';

type Part = 'main' | 'password' | 'recovery' | 'erase';

export function Choices({ onClose }: { onClose: () => void }) {
  const prefs = useFinance((d) => d.prefs);
  const [part, setPart] = useState<Part>('main');
  const [currency, setCurrency] = useState(prefs.currency);
  const [inflation, setInflation] = useState(String(prefs.inflation));
  const [enough, setEnough] = useState(String(prefs.enoughTimes));
  const [now, setNow] = useState('');
  const [master, setMaster] = useState(EMPTY_MASTER);
  const [code, setCode] = useState<string | null>(null);
  const { ready } = useMaster(master);
  const { busy, error, setError, run } = useStep();

  const rise = Number(inflation.replace(',', '.'));
  const times = Number(enough.replace(',', '.'));
  const badRise = !inflation.trim() || !(rise >= 0 && rise <= 50);
  const badTimes = !(times >= 5 && times <= 100);
  const wrong = 'That is not the master password.';
  const open = (p: Part) => { setPart(p); setNow(''); setMaster(EMPTY_MASTER); setError(null); };

  const submit = async () => {
    if (part === 'main') {
      if (badRise || badTimes) return;
      if (currency !== prefs.currency || rise !== prefs.inflation || times !== prefs.enoughTimes) await savePrefs({ currency, inflation: rise, enoughTimes: times });
      onClose();
    } else if (part === 'password') {
      if (ready && now && (await run(() => financeVault.changePassword(now, master.first), wrong))) {
        toast('Master password changed', { tone: 'success' });
        open('main');
      }
    } else if (part === 'recovery') {
      if (now) await run(async () => setCode(await financeVault.changeRecoveryKey(now)), wrong);
    } else if (now && (await run(async () => { await financeVault.confirm(now); await financeVault.destroy(); }, wrong))) {
      toast('Finances erased from this device');
    }
  };

  const title = { main: 'Finance choices', password: 'Change the master password', recovery: 'New recovery key', erase: 'Erase Finances' }[part];
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && !code && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {part === 'main' && 'A new currency changes the symbol only: amounts are not converted.'}
            {part === 'password' && 'Your recovery key stays the same.'}
            {part === 'recovery' && !code && 'The old recovery key stops working.'}
            {part === 'recovery' && code && 'The old key no longer opens Finances.'}
            {part === 'erase' && 'Every payment, account, goal and choice here goes, with the lock. Undo cannot bring it back; only a backup can.'}
          </DialogDescription>
        </DialogHeader>
        {code ? (
          <div className="px-5 pb-5"><RecoveryKey name={financeVault.name} code={code} onDone={() => { setCode(null); open('main'); }} /></div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            <div className="grid gap-3 px-5 pb-4">
              {part === 'main' ? (
                <>
                  <Field label="Currency">
                    <NativeSelect value={currency} onChange={setCurrency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Prices rise a year, %" error={badRise ? 'A number from 0 to 50' : null} hint="Plan shows the future in today’s money.">
                      <Input inputMode="decimal" value={inflation} onChange={(e) => setInflation(e.target.value)} />
                    </Field>
                    <Field label="Enough to live on, in years of spending" error={badTimes ? 'A number from 5 to 100' : null} hint="25 to 30 is a common rule of thumb.">
                      <Input inputMode="decimal" value={enough} onChange={(e) => setEnough(e.target.value)} />
                    </Field>
                  </div>
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Button type="button" size="sm" variant="outline" onClick={() => open('password')}>Change master password</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => open('recovery')}>New recovery key</Button>
                    <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => open('erase')}>Erase Finances…</Button>
                  </div>
                </>
              ) : (
                <>
                  <Field label={part === 'password' ? 'Master password now' : 'Master password'} error={error}>
                    <PasswordInput autoFocus value={now} onChange={(e) => { setNow(e.target.value); setError(null); }} what="master password" />
                  </Field>
                  {part === 'password' && <MasterFields value={master} onChange={setMaster} label="New master password" />}
                </>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => (part === 'main' ? onClose() : open('main'))}>{part === 'main' ? 'Cancel' : 'Back'}</Button>
              <Button type="submit" variant={part === 'erase' ? 'destructive' : 'default'} disabled={busy || (part === 'main' ? badRise || badTimes : !now || (part === 'password' && !ready))}>
                {busy && <Spinner />} {{ main: 'Save', password: 'Change it', recovery: 'Make a new key', erase: 'Erase everything' }[part]}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
