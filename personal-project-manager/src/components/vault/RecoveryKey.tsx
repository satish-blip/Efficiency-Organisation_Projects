import { useState } from 'react';
import { Copy, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { copySecret } from '@/lib/vault/clipboard';
import { downloadFile } from '@/lib/utils';

/** Shown by LockGate from the moment the key is made until the person says it is saved. */
export function RecoveryKey({ name, code, onDone }: { name: string; code: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const file = `Sundial recovery key: ${name}\n\n${code}\n\nIf you forget the master password, choose "Forgot it?" on the lock screen and type this key.\nAnyone who has this key and your Sundial data can open it, so keep it away from this computer.\n`;
  return (
    <div className="grid gap-4" data-recovery>
      <p className="text-[0.82rem] leading-relaxed text-muted-foreground">
        If you forget the master password, this key is the only way back in. Nobody can reset it for you. Print it or write it down, and keep it away from this computer. Do not paste it into Sundial’s Notes: they are not encrypted.
      </p>
      <p className="text-[0.82rem] leading-relaxed text-muted-foreground">
        It stays here until you say it is saved. After that it is not shown again.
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
