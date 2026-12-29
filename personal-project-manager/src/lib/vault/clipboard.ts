/**
 * Copying a secret: it leaves the clipboard again after half a minute.
 *
 * In the Mac and Windows apps the Rust side does it (desktop/src-tauri/src/clipboard.rs): the copy is
 * marked so clipboard managers and cloud clipboards leave it out, and it is cleared only if the
 * clipboard still holds it. A web page may only touch the clipboard while its window has the focus,
 * and cannot see what was copied elsewhere since. So when the window lost the focus, it asks rather
 * than wipe something else.
 */
import { copySecretNative, isDesktop } from '@/lib/desktop';
import { toast } from '@/store/toast';

export const CLEAR_SECONDS = 30;

let turn = 0;

export async function copySecret(text: string, what: string): Promise<void> {
  const mine = ++turn;
  try {
    if (isDesktop) await copySecretNative(text, CLEAR_SECONDS);
    else await navigator.clipboard.writeText(text);
  } catch {
    toast('Could not copy', { description: 'The clipboard is not available here. Show it and copy it by hand.', tone: 'error' });
    return;
  }
  toast(`${what} copied`, { description: `It leaves the clipboard in ${CLEAR_SECONDS} seconds.`, tone: 'success', duration: 3000 });
  if (!isDesktop) watch(mine);
}

function watch(mine: number): void {
  let left = false;
  let replaced = false;
  const onBlur = () => (left = true);
  const onCopy = () => (replaced = true);
  window.addEventListener('blur', onBlur);
  document.addEventListener('copy', onCopy);
  document.addEventListener('cut', onCopy);
  const stop = () => {
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('copy', onCopy);
    document.removeEventListener('cut', onCopy);
  };
  const clear = () => navigator.clipboard.writeText('').catch(() => undefined);
  setTimeout(() => {
    stop();
    // Another secret was copied since (it has its own timer), or something else on this page.
    if (mine !== turn || replaced) return;
    if (!left && document.hasFocus()) return void clear();
    const ask = () => {
      if (mine === turn) toast('The clipboard may still hold a password', { duration: 15_000, action: { label: 'Clear it', onClick: () => void clear() } });
    };
    if (document.hasFocus()) ask();
    else window.addEventListener('focus', ask, { once: true });
  }, CLEAR_SECONDS * 1000);
}
