import { useEffect, useState } from 'react';
import { LEVEL_LABEL, levelOf, type Level } from '@/lib/vault/levels';
import { cn } from '@/lib/utils';

const COLOR: Record<Level, string> = { 0: 'bg-red-600', 1: 'bg-orange-600', 2: 'bg-amber-500', 3: 'bg-emerald-600', 4: 'bg-emerald-600' };

/** Guess count of what is being typed (a power of ten); null while the word lists load. */
export function useGuessPower(password: string, known: string[]): number | null {
  const [found, setFound] = useState<{ password: string; power: number } | null>(null);
  const words = known.join('\n');
  useEffect(() => {
    let live = true;
    if (!password) return;
    void import('@/lib/vault/strength').then(({ guessPower }) => live && setFound({ password, power: guessPower(password, words.split('\n')) }));
    return () => {
      live = false;
    };
  }, [password, words]);
  return !password ? 0 : found?.password === password ? found.power : null;
}

/** Four bars and a word. `label` replaces the word, such as how far a master password still has to go. */
export function StrengthMeter({ level, label, className }: { level: Level | null; label?: string; className?: string }) {
  const text = label ?? (level === null ? '' : LEVEL_LABEL[level]);
  return (
    <div className={cn('flex items-center gap-2', className)} data-strength={level ?? ''}>
      <div className="flex w-24 shrink-0 gap-1" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn('h-1 flex-1 rounded-full', level !== null && i < Math.max(1, level) ? COLOR[level] : 'bg-muted-foreground/20')} />
        ))}
      </div>
      <p aria-live="polite" className="min-w-0 text-[0.7rem] text-muted-foreground">{text}</p>
    </div>
  );
}

export { levelOf };
