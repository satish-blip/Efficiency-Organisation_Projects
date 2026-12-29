/** Choosing a master password: typed twice, or suggested. Used at set-up, after a recovery and for a change. */
import { useState } from 'react';
import { Dices } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/input';
import { useSettings } from '@/store/settings';
import { MASTER_LENGTH, MASTER_POWER, type Level } from '@/lib/vault/levels';
import { memorable } from '@/lib/vault/random';
import { PasswordInput } from './PasswordInput';
import { StrengthMeter, useGuessPower } from './StrengthMeter';

export interface Master {
  first: string;
  again: string;
}
export const EMPTY_MASTER: Master = { first: '', again: '' };

/** `ready` once the password is strong enough and typed the same twice. */
export function useMaster(value: Master): { ready: boolean; level: Level | null; label: string; mismatch: boolean } {
  const owner = useSettings((s) => s.ownerName);
  const power = useGuessPower(value.first, [owner, 'sundial', 'finance', 'passwords']);
  const long = value.first.length >= MASTER_LENGTH;
  const strong = long && power !== null && power >= MASTER_POWER;
  const level = power === null ? null : strong ? 4 : (Math.min(3, Math.floor((power / MASTER_POWER) * 4)) as Level);
  const label = !value.first ? 'Four or five unrelated words work well.' : power === null ? 'Checking…' : strong ? 'Strong enough' : long ? 'Too easy to guess. Add another word or two.' : `At least ${MASTER_LENGTH} characters.`;
  return { ready: strong && value.first === value.again, level: value.first ? level : null, label, mismatch: value.again.length >= value.first.length && !!value.again && value.first !== value.again };
}

export function MasterFields({ value, onChange, label = 'Master password', autoFocus }: { value: Master; onChange: (v: Master) => void; label?: string; autoFocus?: boolean }) {
  const { level, label: said, mismatch } = useMaster(value);
  const [idea, setIdea] = useState<string | null>(null);
  const suggest = async () => {
    const { WORDS } = await import('@/lib/vault/strength');
    setIdea(memorable(WORDS, { words: 5, separator: '-', maxLength: null }).text);
  };
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Field label={label}>
          <PasswordInput
            autoFocus={autoFocus}
            value={value.first}
            onChange={(e) => onChange({ ...value, first: e.target.value })}
            what="master password"
            extra={
              <Button type="button" variant="outline" onClick={() => void suggest()}>
                <Dices /> Suggest
              </Button>
            }
          />
        </Field>
        <StrengthMeter level={level} label={said} />
        {idea && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-2.5 py-2" data-suggestion>
            <code className="min-w-0 flex-1 break-words font-mono text-[0.82rem]">{idea}</code>
            <p className="basis-full text-[0.7rem] text-muted-foreground">Write it on paper until you know it, then type it below.</p>
          </div>
        )}
      </div>
      <Field label="Type it again" error={mismatch ? 'The two do not match yet.' : null}>
        <PasswordInput value={value.again} onChange={(e) => onChange({ ...value, again: e.target.value })} what="master password again" />
      </Field>
    </div>
  );
}
