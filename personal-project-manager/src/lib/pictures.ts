/** Copying and saving the pictures kept inside notes. */
import { blobIdFromRef, isBlobRef, resolveBlobUrl } from '@/db/blobs';
import { toast } from '@/store/toast';
import { downloadFile, toISODate } from '@/lib/utils';

/** The bytes of a `data:` address. (The desktop app's security rules do not let `fetch` read one.) */
export function dataUrlBytes(url: string): Uint8Array<ArrayBuffer> {
  const binary = atob(url.slice(url.indexOf(',') + 1));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function loadPicture(url: string): Promise<HTMLImageElement> {
  return new Promise((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => fail(new Error('The picture could not be read'));
    img.src = url;
  });
}

/** The picture as PNG, the one kind every app can paste. */
export async function pictureAsPng(url: string): Promise<Blob> {
  if (/^data:image\/png;/i.test(url)) return new Blob([dataUrlBytes(url)], { type: 'image/png' });
  const img = await loadPicture(url);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext('2d')!.drawImage(img, 0, 0);
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('The picture could not be converted'))), 'image/png'));
}

/** The stored picture behind an `orbit-blob://` reference, or the address itself. */
export async function pictureUrl(src: string): Promise<string> {
  const url = isBlobRef(src) ? await resolveBlobUrl(src) : src;
  if (!url) throw new Error('The picture is not on this device');
  return url;
}

let last: string | null = null;
if (typeof window !== 'undefined') {
  // Something else may be on the clipboard once the person leaves the window or copies again.
  const forget = () => (last = null);
  window.addEventListener('blur', forget);
  document.addEventListener('copy', forget, true);
  document.addEventListener('cut', forget, true);
}
/** The note picture that is on the clipboard, if it was the last thing copied in this window. */
export const lastCopiedPicture = (): string | null => last;

/**
 * Put a picture, and only the picture, on the clipboard. The browser's own Copy Image also writes
 * the picture's address as text, and here that address is the whole picture spelled out in letters.
 * Call it straight from a click or key press: Safari refuses later.
 */
export async function copyPicture(src: string): Promise<boolean> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pictureUrl(src).then(pictureAsPng) })]);
    last = blobIdFromRef(src) ? src : null;
    toast('Picture copied', { tone: 'success', duration: 1800 });
    return true;
  } catch (e) {
    console.warn('Picture not copied', e);
    toast('Could not copy the picture', { tone: 'error', description: 'Right-click it and choose Save picture instead.' });
    return false;
  }
}

export async function savePicture(src: string): Promise<void> {
  try {
    downloadFile(`sundial-picture-${toISODate(new Date())}.png`, await pictureUrl(src).then(pictureAsPng));
  } catch {
    toast('Could not save the picture', { tone: 'error' });
  }
}
