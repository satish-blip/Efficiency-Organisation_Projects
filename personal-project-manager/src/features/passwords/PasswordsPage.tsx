/** Passwords: saved logins behind a master password, with a generator. All of it is sealed by lib/vault. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AtSign, Copy, Dices, ExternalLink, KeyRound, Lock, MoreHorizontal, Plus, RefreshCcwDot, Search, Trash2, Upload } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { LockGate } from '@/components/vault/LockGate';
import { VaultDialogs, type VaultDialog } from '@/components/vault/VaultDialogs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { db } from '@/db/database';
import { openWebLink } from '@/lib/desktop';
import { pluralize, readFileAsText } from '@/lib/utils';
import { copySecret } from '@/lib/vault/clipboard';
import { levelOf } from '@/lib/vault/levels';
import { checkLogins, importLogins, loginsVault, readHead, readLoginCSV, readSecret, siteHost, siteUrl, type Check, type Login } from '@/lib/vault/logins';
import { undoEntry } from '@/store/history';
import { toast } from '@/store/toast';
import type { LoginRow } from '@/types/vault';
import { GeneratorDialog } from './Generator';
import { LoginDialog } from './LoginDialog';

const INTRO = 'Save your logins here and stop reusing passwords. Everything is encrypted on this device before it is stored, so backups and synced copies hold nothing readable either.';

export default function PasswordsPage() {
  return (
    <LockGate vault={loginsVault} intro={INTRO}>
      <Logins />
    </LockGate>
  );
}

/** Every login's name, site and user name. Each is opened once per version; null until the first are ready. */
function useLogins(rows: LoginRow[] | undefined): Login[] | null {
  const opened = useRef(new Map<string, Login>());
  const [logins, setLogins] = useState<Login[] | null>(null);
  const vaults = loginsVault.use((s) => s.open);
  useEffect(() => {
    if (!rows) return;
    let live = true;
    void Promise.all(
      rows.map(async (row) => {
        const have = opened.current.get(row.id);
        if (have?.updatedAt === row.updatedAt) return have;
        // Another device's vault, or a damaged record: left out of the list, never deleted.
        return loginsVault.canOpen(row) ? readHead(row).catch(() => null) : null;
      }),
    ).then((list) => {
      if (!live) return;
      const found = list.filter((x): x is Login => !!x).sort((a, b) => a.name.localeCompare(b.name) || a.username.localeCompare(b.username));
      opened.current = new Map(found.map((x) => [x.id, x]));
      setLogins(found);
    });
    return () => {
      live = false;
    };
  }, [rows, vaults]);
  return logins;
}

const WEAK = 10;
type Show = 'all' | 'weak' | 'reused';

function Logins() {
  const rows = useLiveQuery(() => db.logins.toArray(), []);
  const vaults = loginsVault.use((s) => s.open);
  const logins = useLogins(rows);
  const [checks, setChecks] = useState<Map<string, Check>>(new Map());
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [editing, setEditing] = useState<Login | 'new' | null>(null);
  const [generator, setGenerator] = useState(false);
  const [dialog, setDialog] = useState<VaultDialog>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!rows) return;
    let live = true;
    checkLogins(rows).then((c) => live && setChecks(c), () => undefined);
    return () => {
      live = false;
    };
  }, [rows, vaults]);

  const closed = useMemo(() => (rows ?? []).filter((r) => !vaults.includes(r.vault)).length, [rows, vaults]);
  const weak = (l: Login) => (checks.get(l.id)?.power ?? WEAK) < WEAK;
  const reused = (l: Login) => (checks.get(l.id)?.shared ?? 0) > 0;
  const counts = { weak: logins?.filter(weak).length ?? 0, reused: logins?.filter(reused).length ?? 0 };
  // The last weak one was fixed: back to the whole list rather than an empty one.
  const shown: Show = show !== 'all' && !counts[show] ? 'all' : show;
  const q = query.trim().toLowerCase();
  const list = (logins ?? []).filter((l) => (shown === 'all' || (shown === 'weak' ? weak(l) : reused(l))) && (!q || `${l.name} ${l.site} ${l.username}`.toLowerCase().includes(q)));
  const usernames = useMemo(() => {
    const n = new Map<string, number>();
    for (const l of logins ?? []) if (l.username) n.set(l.username, (n.get(l.username) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([u]) => u);
  }, [logins]);

  const copyPassword = async (l: Login) => {
    try {
      const { password } = await readSecret(l.id);
      if (password) await copySecret(password, 'Password');
      else toast('This login has no password yet');
    } catch {
      toast('This login could not be opened', { tone: 'error' });
    }
  };

  const importFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const { logins: found, skipped } = readLoginCSV(await readFileAsText(f));
      const { added, known, entry } = await importLogins(found);
      const left = [known && `${known} already here`, skipped && `${skipped} without a password`].filter(Boolean).join(', ');
      toast(added ? `${pluralize(added, 'login')} imported` : 'Nothing new to import', {
        description: `Now delete the CSV file: anyone can read it.${left ? ` ${left[0].toUpperCase()}${left.slice(1)}.` : ''}`,
        tone: added ? 'success' : 'default',
        duration: 0,
        ...(entry ? { action: { label: 'Undo', onClick: () => void undoEntry(entry) } } : {}),
      });
    } catch (e) {
      toast('Could not import this file', { description: e instanceof Error ? e.message : undefined, tone: 'error', duration: 8000 });
    }
  };

  return (
    <div>
      <PageHeader
        title="Passwords"
        icon={<KeyRound />}
        description={logins?.length ? pluralize(logins.length, 'login') : undefined}
        guide="Click a login to see or change it. A copied password leaves the clipboard after 30 seconds."
        actions={
          <>
            <Button variant="outline" onClick={() => setGenerator(true)}>
              <Dices /> Generator
            </Button>
            <Button onClick={() => setEditing('new')}>
              <Plus /> New login
            </Button>
            <Button variant="outline" onClick={() => loginsVault.lock()}>
              <Lock /> Lock
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More for Passwords">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => file.current?.click()}>
                  <Upload /> Import from a CSV file
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setDialog('password')}>
                  <KeyRound /> Change master password
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog('recovery')}>
                  <RefreshCcwDot /> New recovery key
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={() => setDialog('destroy')}>
                  <Trash2 /> Delete all saved logins
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
      <input
        ref={file}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        aria-label="Passwords CSV file"
        onChange={(e) => {
          void importFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="space-y-3">
        {closed > 0 && (
          <Card className="flex flex-wrap items-center gap-3 px-4 py-3 text-[0.82rem]" data-closed-logins>
            <Lock className="size-4 shrink-0 text-muted-foreground" />
            <p className="min-w-0 flex-1 basis-60">{pluralize(closed, 'login')} came from another device, where Passwords has its own master password.</p>
            <Button variant="outline" size="sm" onClick={() => setDialog('join')}>
              Open {closed === 1 ? 'it' : 'them'}
            </Button>
          </Card>
        )}
        {!!logins?.length && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-56">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
              <Input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search logins" aria-label="Search logins" className="pl-8" autoComplete="off" />
            </div>
            {(counts.weak > 0 || counts.reused > 0) && (
              <Segmented
                value={shown}
                onChange={setShow}
                options={[
                  { value: 'all' as Show, label: 'All' },
                  ...(counts.weak ? [{ value: 'weak' as Show, label: `Weak ${counts.weak}` }] : []),
                  ...(counts.reused ? [{ value: 'reused' as Show, label: `Reused ${counts.reused}` }] : []),
                ]}
              />
            )}
          </div>
        )}
        {logins && (
          <Card>
            {!logins.length ? (
              <EmptyState
                icon={<KeyRound />}
                title="No logins yet"
                description="Add your first one, or bring them over from your browser or another password manager as a CSV file."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button onClick={() => setEditing('new')}>
                      <Plus /> Add a login
                    </Button>
                    <Button variant="outline" onClick={() => file.current?.click()}>
                      <Upload /> Import a CSV file
                    </Button>
                  </div>
                }
              />
            ) : !list.length ? (
              <EmptyState icon={<Search />} title={`Nothing matches “${query.trim()}”`} />
            ) : (
              <ul className="divide-y" aria-label="Logins">
                {list.map((l) => {
                  const url = siteUrl(l.site);
                  const shared = checks.get(l.id)?.shared ?? 0;
                  return (
                    <li key={l.id} className="flex items-center gap-1 pr-2 first:rounded-t-xl last:rounded-b-xl hover:bg-accent/40">
                      <button type="button" onClick={() => setEditing(l)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-4 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/60 text-[0.8rem] font-semibold text-muted-foreground">
                          {[...l.name][0]?.toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="min-w-0 truncate text-[0.85rem] font-medium">{l.name}</span>
                            {weak(l) && <Badge tone={levelOf(checks.get(l.id)!.power) === 0 ? 'red' : 'amber'}>Weak</Badge>}
                            {shared > 0 && <Badge tone="amber">Used {shared + 1} times</Badge>}
                          </span>
                          <span className="block truncate text-[0.75rem] text-muted-foreground">{[l.username, siteHost(l.site) !== l.name && siteHost(l.site)].filter(Boolean).join(' · ')}</span>
                        </span>
                      </button>
                      {url && (
                        <Button variant="ghost" size="icon" className="max-sm:hidden" onClick={() => openWebLink(url)} aria-label={`Open ${siteHost(l.site)}`} title="Open the site">
                          <ExternalLink />
                        </Button>
                      )}
                      {l.username && (
                        <Button variant="ghost" size="icon" onClick={() => void copySecret(l.username, 'User name')} aria-label={`Copy user name of ${l.name}`} title="Copy user name">
                          <AtSign />
                        </Button>
                      )}
                      <Button variant="outline" size="sm" onClick={() => void copyPassword(l)} aria-label={`Copy password of ${l.name}`} title="Copy password">
                        <Copy /> <span className="max-sm:hidden">Password</span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        )}
      </div>

      {editing && <LoginDialog login={editing === 'new' ? null : editing} usernames={usernames} onClose={() => setEditing(null)} />}
      <GeneratorDialog open={generator} onClose={() => setGenerator(false)} />
      <VaultDialogs vault={loginsVault} what="all saved logins" dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
