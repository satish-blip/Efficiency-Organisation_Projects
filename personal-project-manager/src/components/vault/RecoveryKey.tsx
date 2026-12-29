import { useState } from 'react';
import { Copy, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { copySecret } from '@/lib/vault/clipboard';
import { downloadFile } from '@/lib/utils';

/** Shown once, right after it is made. Goes on only after the person says it is saved. */
export function RecoveryKey({ name, code, onDone }: { name: string; code: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const file = `Sundial recovery key: ${name}\n\n${code}\n\nIf you forget the master password, choose "Forgot it?" on the lock screen and type this key.\nAnyone who has this key and your Sundial data can open it, so keep it away from this computer.\n`;
  return (
    <div className="grid gap-4" data-recovery>
      <p className="text-[0.82rem] leading-relaxed text-muted-foreground">
        If you forget the master password, this key is the only way back in. Nobody can reset it for you. It is shown this one time, so print it or write it down and keep it somewhere safe, away from this computer.
      </p>
      <code className="block rounded-lg border bg-muted/40 px-3 py-3 text-center font-mono text-[0.95rem] font-semibold leading-relaxed tracking-wide [word-break:break-word]">{code}</code>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void copySecret(code, 'Recovery key')}>
          <Copy /> Copy
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => downloadFile(`sundial-recovery-key-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`, file, 'text/plain')}>
          <Download /> Save to print
        </Button>
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 text-[0.82rem]">
        <Checkbox checked={saved} onCheckedChange={(c) => setSaved(c === true)} className="mt-0.5" />
        <span>I have saved my recovery key</span>
      </label>
      <Button type="button" disabled={!saved} onClick={onDone}>
        Continue
      </Button>
    </div>
  );
}
