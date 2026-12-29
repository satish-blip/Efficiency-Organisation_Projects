/**
 * Finances: statements in, sorted payments, what is owned and owed, and a plan. Everything sits behind
 * its own lock (lib/finance/vault.ts); what is on screen exists only while that is open.
 */
import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Eye, EyeOff, Lock, PiggyBank, SlidersHorizontal, Upload } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty';
import { Segmented } from '@/components/ui/tabs';
import { LockGate, Spinner, useStep } from '@/components/vault/LockGate';
import { PasswordInput } from '@/components/vault/PasswordInput';
import { clearFinance, financeRecord, getFinance, openFinance, saveFinance, useFinance } from '@/db/financeRepo';
import { navigate } from '@/hooks/useRoute';
import { askDelete } from '@/lib/deleteActions';
import { exampleRecords } from '@/lib/finance/example';
import { financeVault } from '@/lib/finance/vault';
import { cn, formatDate, pluralize } from '@/lib/utils';
import { updateSettings, useSettings } from '@/store/settings';
import { createStore, useStore } from '@/store/createStore';
import { toast } from '@/store/toast';
import { Choices } from './Choices';
import { ImportDialog } from './ImportDialog';
import { Overview } from './Overview';
import { ItemDialog, OwnAndOwe, type Editing } from './OwnAndOwe';
import { toggleHidden, useHidden, usePicture } from './parts';
import { Payments, type PaymentFilter } from './Payments';
import { Plan } from './Plan';
import { Reports } from './Reports';

export type FinanceTab = 'overview' | 'payments' | 'reports' | 'own' | 'plan';
const TABS: { value: FinanceTab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'payments', label: 'Payments' },
  { value: 'reports', label: 'Reports' },
  { value: 'own', label: 'Own and owe' },
  { value: 'plan', label: 'Plan' },
];

export default function FinancesPage({ tab }: { tab: string | null }) {
  const on = useSettings((s) => s.finances);
  if (!on)
    return (
      <div>
        <PageHeader icon={<PiggyBank />} title="Finances" />
        <Card>
          <EmptyState
            icon={<PiggyBank />}
            title="Finances is off"
            description="Import bank statements, sort payments in a click, see what you own and owe, and plan ahead. Encrypted on this device with a password only you know."
            action={
              <div className="flex gap-2">
                <Button onClick={() => updateSettings({ finances: true })}>Switch on Finances</Button>
                <Button variant="outline" onClick={() => navigate('settings')}>Settings</Button>
              </div>
            }
          />
        </Card>
      </div>
    );
  return (
    <LockGate vault={financeVault} intro="Your statements, accounts and plans are encrypted on this device before they are saved. Choose a master password for them. It is apart from the one for Passwords, so you can share a screen of one without opening the other.">
      <Inside tab={TABS.some((t) => t.value === tab) ? (tab as FinanceTab) : 'overview'} />
    </LockGate>
  );
}

const go = (t: FinanceTab) => navigate('finances', t === 'overview' ? null : t);

/** What a button on another tab asked to see: some payments, or one category's months. Kept here because every tab is a page of its own; only ids and months, never an amount or a name. */
const looking = createStore<{ payments: PaymentFilter; category: string }>({ payments: {}, category: '' });

function Inside({ tab }: { tab: FinanceTab }) {
  const vaults = financeVault.use((s) => s.open.length);
  // Again after another device's vault is joined: its records can be opened now.
  useEffect(() => openFinance(), [vaults]);
  const loaded = useFinance((d) => d.loaded);
  return loaded ? <Open tab={tab} /> : null;
}

function Open({ tab }: { tab: FinanceTab }) {
  const p = usePicture();
  const hidden = useHidden();
  const { prefs, txns, unreadable } = useFinance((d) => d);
  const [importing, setImporting] = useState<{ file: File | null } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [choosing, setChoosing] = useState(false);
  const look = useStore(looking, (l) => l);
  const seePayments = (payments: PaymentFilter) => {
    looking.set({ payments });
    go('payments');
  };
  const seeCategory = (category: string) => {
    looking.set({ category });
    go('reports');
  };
  const [over, setOver] = useState(false);
  const last = useMemo(() => txns.reduce((a, t) => (t.date > a ? t.date : a), ''), [txns]);
  const onImport = (file?: File) => setImporting({ file: file ?? null });

  const isFile = (e: DragEvent) => e.dataTransfer.types.includes('Files');
  return (
    <div
      data-finances
      className={cn('min-h-[70vh] rounded-lg', over && 'outline-2 outline-dashed outline-offset-4 outline-primary')}
      onDragOver={(e) => {
        if (!isFile(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!isFile(e)) return;
        e.preventDefault();
        if (e.dataTransfer.files[0]) onImport(e.dataTransfer.files[0]);
      }}
    >
      <PageHeader
        icon={<PiggyBank />}
        title="Finances"
        description={txns.length ? `${pluralize(txns.length, 'payment')} up to ${formatDate(last)}` : undefined}
        guide="Drop a bank statement anywhere on this page to import it. Everything here is encrypted on this device."
        actions={
          <>
            <Segmented value={tab} onChange={(t) => { looking.set({ payments: {}, category: '' }); go(t); }} options={TABS} />
            <Button size="sm" variant={tab === 'payments' && txns.length ? 'default' : 'outline'} onClick={() => onImport()}><Upload /> Import</Button>
            <Button size="icon-sm" variant="outline" aria-pressed={hidden} aria-label={hidden ? 'Show amounts' : 'Hide amounts'} title={hidden ? 'Show amounts' : 'Hide amounts'} onClick={toggleHidden}>{hidden ? <EyeOff /> : <Eye />}</Button>
            <Button size="icon-sm" variant="outline" aria-label="Finance choices" title="Finance choices" onClick={() => setChoosing(true)}><SlidersHorizontal /></Button>
            <Button size="icon-sm" variant="outline" aria-label="Lock Finances" title="Lock Finances" onClick={() => financeVault.lock()}><Lock /></Button>
          </>
        }
      />
      <div className="space-y-3">
        {prefs.example && (
          <Card className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
            <p className="min-w-0 flex-1 text-[0.8rem]"><b className="font-semibold">This is an example.</b> <span className="text-muted-foreground">Every name and amount is made up.</span></p>
            <Button size="sm" variant="outline" onClick={() => void askDelete({ title: 'Clear the example?', verb: 'Clear', detail: 'Everything on this page is removed, so you can start with your own.', run: () => clearFinance('clear the example'), done: 'Example cleared', after: () => go('overview') })}>Clear and start with mine</Button>
          </Card>
        )}
        {unreadable > 0 && <OtherVault rows={unreadable} />}
        {tab === 'overview' && (
          <Overview
            p={p}
            go={go}
            onCategory={seeCategory}
            onImport={() => onImport()}
            onAdd={() => setEditing({ side: 'own', item: null })}
            onExample={() => void saveFinance('show the example', exampleRecords(new Date(), getFinance().prefs, financeRecord as never)).then(() => toast('Example added', { description: 'Clear it whenever you like.' }))}
          />
        )}
        {tab === 'payments' && <Payments key={JSON.stringify(look.payments)} p={p} start={look.payments} onImport={onImport} />}
        {tab === 'reports' && <Reports p={p} start={look.category} onPayments={seePayments} onImport={() => onImport()} />}
        {tab === 'own' && <OwnAndOwe p={p} onEdit={setEditing} />}
        {tab === 'plan' && <Plan p={p} />}
      </div>
      {importing && <ImportDialog file={importing.file} onClose={() => setImporting(null)} onDone={() => { setImporting(null); go('payments'); }} />}
      {editing && <ItemDialog editing={editing} onClose={() => setEditing(null)} />}
      {choosing && <Choices onClose={() => setChoosing(false)} />}
    </div>
  );
}

/** Finances was set up on two devices before they were synced: the other lock opens once with its own password. */
function OtherVault({ rows }: { rows: number }) {
  const keyrings = useLiveQuery(() => financeVault.keyrings(), []);
  const open = financeVault.use((s) => s.open);
  const [password, setPassword] = useState('');
  const { busy, error, run } = useStep();
  if (!keyrings) return null;
  const waiting = keyrings.some((k) => !open.includes(k.id));
  return (
    <Card className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-[0.8rem]">
      {waiting ? (
        <>
          <p className="min-w-0 flex-1">
            <b className="font-semibold">Finances from another device.</b> <span className="text-muted-foreground">Type the master password used there, once, to bring the two together.</span>
            {error && <span role="alert" className="block text-destructive">{error}</span>}
          </p>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (password) void run(() => financeVault.join(password), 'That is not the master password used there.').then(() => setPassword('')); }}>
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} what="other master password" aria-label="Master password from the other device" />
            <Button type="submit" variant="outline" disabled={!password || busy}>{busy && <Spinner />} Open</Button>
          </form>
        </>
      ) : (
        <p className="text-muted-foreground">{pluralize(rows, 'saved record')} could not be opened and {rows === 1 ? 'is' : 'are'} left out. A backup from before may still have {rows === 1 ? 'it' : 'them'}.</p>
      )}
    </Card>
  );
}
