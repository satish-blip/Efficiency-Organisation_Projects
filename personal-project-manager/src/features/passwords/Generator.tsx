/** Makes passwords: words you can remember, random characters, or a PIN. */
import { useCallback, useEffect, useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import { StrengthMeter } from '@/components/vault/StrengthMeter';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NativeSelect } from '@/components/ui/input';
import { Switch } from '@/components/ui/checkbox';
import { Segmented } from '@/components/ui/tabs';
import { usePersistentState } from '@/hooks/usePersistentState';
import { copySecret } from '@/lib/vault/clipboard';
import { LEVEL_LABEL, levelOf } from '@/lib/vault/levels';
import { MAX_WORDS, memorable, MIN_WORDS, randomPassword, randomPin, SEPARATORS, type Generated } from '@/lib/vault/random';

type Kind = 'words' | 'random' | 'pin';
const DEFAULTS = { kind: 'words' as Kind, words: 4, separator: '-', max: 'none', length: 20, symbols: true, pin: 6 };
const LIMITS = ['none', '16', '20', '24', '32'];

/** Numbers and symbols in colour, so 0 and O or a dash and a letter are told apart. */
export function Characters({ text }: { text: string }) {
  return (
    <>
      {(text.match(/\d+|\p{L}+|[^\d\p{L}]+/gu) ?? []).map((part, i) => (
        <span key={i} className={/^\d/.test(part) ? 'text-blue-700 dark:text-blue-300' : /^\p{L}/u.test(part) ? undefined : 'text-orange-700 dark:text-orange-300'}>
          {part}
        </span>
      ))}
    </>
  );
}

function Range({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label className="flex min-w-0 items-center gap-3 text-[0.8rem]">
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 cursor-pointer accent-[var(--primary)]" />
      <span className="w-6 shrink-0 text-right font-medium tabular-nums">{value}</span>
    </label>
  );
}

export function Generator({ onUse }: { onUse?: (password: string) => void }) {
  const [o, setO] = usePersistentState('password-generator', DEFAULTS);
  const [made, setMade] = useState<Generated | null>(null);
  const set = (patch: Partial<typeof DEFAULTS>) => setO((x) => ({ ...x, ...patch }));
  const make = useCallback(async () => {
    if (o.kind === 'random') return setMade(randomPassword(o.length, o.symbols));
    if (o.kind === 'pin') return setMade(randomPin(o.pin));
    const { WORDS } = await import('@/lib/vault/strength');
    setMade(memorable(WORDS, { words: o.words, separator: (SEPARATORS as readonly string[]).includes(o.separator) ? o.separator : '-', maxLength: Number(o.max) || null }));
  }, [o]);
  useEffect(() => void make(), [make]);

  const level = made ? levelOf(made.bits * Math.log10(2)) : null;
  return (
    <div className="grid gap-3.5" data-generator>
      <div className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2.5">
        <code aria-live="polite" data-generated className="min-h-6 min-w-0 flex-1 self-center break-all font-mono text-[0.95rem] leading-snug">{made && <Characters text={made.text} />}</code>
        <Button type="button" variant="ghost" size="icon-sm" onClick={() => void make()} aria-label="Another one" title="Another one">
          <RefreshCw />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" onClick={() => made && void copySecret(made.text, 'Password')} aria-label="Copy generated password" title="Copy">
          <Copy />
        </Button>
      </div>
      {made && level !== null && (
        <StrengthMeter level={level} label={o.kind === 'pin' ? 'For phones and cards that lock after a few wrong tries' : `${LEVEL_LABEL[level]} · ${made.text.length} characters`} />
      )}
      <Segmented value={o.kind} onChange={(kind) => set({ kind })} options={[{ value: 'words', label: 'Memorable' }, { value: 'random', label: 'Random' }, { value: 'pin', label: 'PIN' }]} className="justify-self-start" />
      {o.kind === 'words' && (
        <>
          <Range label="Words" value={o.words} min={MIN_WORDS} max={MAX_WORDS} onChange={(words) => set({ words })} />
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[0.8rem]">
            <label className="flex items-center gap-2">
              <span className="text-muted-foreground">Between words</span>
              <NativeSelect value={o.separator} onChange={(separator) => set({ separator })} options={SEPARATORS.map((s) => ({ value: s as string, label: s }))} className="w-16" />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-muted-foreground">Site’s limit</span>
              <NativeSelect value={o.max} onChange={(max) => set({ max })} options={LIMITS.map((v) => ({ value: v, label: v === 'none' ? 'None' : `${v} characters` }))} className="w-32" />
            </label>
          </div>
        </>
      )}
      {o.kind === 'random' && (
        <>
          <Range label="Characters" value={o.length} min={8} max={64} onChange={(length) => set({ length })} />
          <label className="flex items-center gap-3 text-[0.8rem]">
            <span className="w-24 text-muted-foreground">Symbols</span>
            <Switch checked={o.symbols} onCheckedChange={(symbols) => set({ symbols })} aria-label="Symbols" />
          </label>
        </>
      )}
      {o.kind === 'pin' && <Range label="Digits" value={o.pin} min={4} max={12} onChange={(pin) => set({ pin })} />}
      {onUse && (
        <Button type="button" variant="secondary" disabled={!made} onClick={() => made && onUse(made.text)}>
          Use this password
        </Button>
      )}
    </div>
  );
}

export function GeneratorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Password generator</DialogTitle>
          <DialogDescription data-guide>Has the capital, number and symbol most sites ask for. Nothing is saved until you save a login.</DialogDescription>
        </DialogHeader>
        <div className="px-5 pb-5">
          <Generator />
        </div>
      </DialogContent>
    </Dialog>
  );
}
