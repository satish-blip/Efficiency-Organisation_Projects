/** Add, see and change one login. */
import { useEffect, useMemo, useState } from 'react';
import { Copy, Dices, ExternalLink, Trash2 } from 'lucide-react';
import { PasswordInput } from '@/components/vault/PasswordInput';
import { StrengthMeter, useGuessPower } from '@/components/vault/StrengthMeter';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { openWebLink } from '@/lib/desktop';
import { askDelete } from '@/lib/deleteActions';
import { copySecret } from '@/lib/vault/clipboard';
import { levelOf } from '@/lib/vault/levels';
import { deleteLogin, readSecret, saveLogin, siteHost, siteName, siteUrl, type Login, type LoginDraft, type LoginSecret } from '@/lib/vault/logins';
import { formatDate } from '@/lib/utils';
import { toast } from '@/store/toast';
import { Generator } from './Generator';

const BLANK: LoginDraft = { name: '', site: '', username: '', password: '', notes: '' };

export function LoginDialog({ login, usernames, onClose }: { login: Login | null; usernames: string[]; onClose: () => void }) {
  const [draft, setDraft] = useState<LoginDraft>(login ? { ...BLANK, name: login.name, site: login.site, username: login.username } : BLANK);
  const [saved, setSaved] = useState<LoginSecret | null>(login ? null : { password: '', notes: '', history: [] });
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = login?.id;
  useEffect(() => {
    let live = true;
    if (id)
      readSecret(id).then(
        (s) => {
          if (!live) return;
          setSaved(s);
          setDraft((d) => ({ ...d, password: s.password, notes: s.notes }));
        },
        () => live && setError('This login could not be opened.'),
      );
    return () => {
      live = false;
    };
  }, [id]);

  const set = (patch: Partial<LoginDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const dirty = !!saved && (draft.name !== (login?.name ?? '') || draft.site !== (login?.site ?? '') || draft.username !== (login?.username ?? '') || draft.password !== saved.password || draft.notes !== saved.notes);
  const known = useMemo(() => [draft.name, siteHost(draft.site), draft.username], [draft.name, draft.site, draft.username]);
  const power = useGuessPower(draft.password, known);
  const url = siteUrl(draft.site);
  const filled = !!(draft.name.trim() || draft.site.trim() || draft.username.trim() || draft.password);

  const save = async () => {
    if (!saved || !filled || busy) return;
    if (!dirty) return onClose();
    setBusy(true);
    try {
      await saveLogin(login?.id ?? null, draft);
      toast(login ? 'Login saved' : 'Login added', { tone: 'success' });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'It could not be saved.');
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="flex max-w-lg flex-col overflow-hidden top-[5vh] max-h-[90vh]"
        aria-describedby={undefined}
        // A stray click beside the form must not throw away what was typed.
        onInteractOutside={(e) => dirty && e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void save();
          }
        }}
      >
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <DialogHeader>
            <DialogTitle className="break-words pr-8">{login ? login.name : 'New login'}</DialogTitle>
          </DialogHeader>
          <div className="grid min-h-0 flex-1 gap-3.5 overflow-y-auto px-5 pb-5 pt-1">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Website or app">
                <Input autoFocus={!login} value={draft.site} onChange={(e) => set({ site: e.target.value })} placeholder="github.com" autoComplete="off" autoCapitalize="none" spellCheck={false} />
              </Field>
              <Field label="Name">
                <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder={siteName(draft.site) || 'Github'} autoComplete="off" />
              </Field>
            </div>
            <Field label="User name or email">
              <Input value={draft.username} onChange={(e) => set({ username: e.target.value })} list="login-usernames" autoComplete="off" autoCapitalize="none" spellCheck={false} />
            </Field>
            <datalist id="login-usernames">
              {usernames.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
            <div className="grid gap-1.5">
              <Field label="Password">
                <PasswordInput
                  value={draft.password}
                  disabled={!saved}
                  onChange={(e) => set({ password: e.target.value })}
                  extra={
                    <>
                      <Button type="button" variant="outline" size="icon" disabled={!draft.password} onClick={() => void copySecret(draft.password, 'Password')} aria-label="Copy password" title="Copy">
                        <Copy />
                      </Button>
                      <Button type="button" variant="outline" aria-expanded={generating} onClick={() => setGenerating(!generating)}>
                        <Dices /> Generate
                      </Button>
                    </>
                  }
                />
              </Field>
              {draft.password && <StrengthMeter level={power === null ? null : levelOf(power)} />}
            </div>
            {generating && (
              <div className="rounded-lg border p-3">
                <Generator
                  onUse={(password) => {
                    set({ password });
                    setGenerating(false);
                  }}
                />
              </div>
            )}
            <Field label="Notes">
              <AutoTextarea minRows={2} value={draft.notes} disabled={!saved} onChange={(e) => set({ notes: e.target.value })} placeholder="Security questions, backup codes" aria-label="Notes" />
            </Field>
            {!!saved?.history.length && (
              <details className="text-[0.8rem]">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Earlier passwords ({saved.history.length})</summary>
                <ul className="mt-2 grid gap-2">
                  {saved.history.map((h, i) => (
                    <li key={`${h.until}-${i}`} className="grid gap-1">
                      <span className="text-[0.72rem] text-muted-foreground">Until {formatDate(h.until, 'd MMM yyyy, HH:mm')}</span>
                      <PasswordInput readOnly value={h.password} what="earlier password" aria-label="Earlier password" />
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {error && <p role="alert" className="text-[0.78rem] font-medium text-destructive">{error}</p>}
          </div>
          <DialogFooter className="shrink-0">
            {login && (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto text-destructive hover:text-destructive"
                onClick={() => void askDelete({ title: 'Delete this login?', detail: 'Its password and notes go with it.', done: 'Login deleted', run: () => deleteLogin(login.id), after: onClose })}
              >
                <Trash2 /> Delete
              </Button>
            )}
            {login && url && (
              <Button type="button" variant="outline" onClick={() => openWebLink(url)}>
                <ExternalLink /> Open site
              </Button>
            )}
            <Button type="submit" disabled={!saved || !filled || busy}>
              {login ? 'Save' : 'Add login'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
