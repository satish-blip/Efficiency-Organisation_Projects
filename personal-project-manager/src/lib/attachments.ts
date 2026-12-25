/**
 * Security validation and safe download helpers for task attachments.
 *
 * Prevents Stored XSS from imported JSON backups containing `javascript:` or active
 * `data:text/html` / `data:image/svg+xml` URLs.
 */
import type { Attachment, Task } from '@/types/models';
import { resolveBlobUrl } from '@/db/blobs';
import { isDesktop, saveAttachment } from '@/lib/desktop';
import { dataUrlBytes } from '@/lib/pictures';
import { toast } from '@/store/toast';

const SAFE_LINK_RE = /^https?:\/\//i;
const BLOB_REF_RE = /^orbit-blob:\/\/[a-z0-9-]+$/i;
const ACTIVE_DATA_MIME_RE = /^data:\s*(?:text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/javascript|application\/javascript|text\/ecmascript|application\/ecmascript)\b/i;

/** True when a link attachment uses an http(s) URL. */
export function isSafeLinkUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && SAFE_LINK_RE.test(url.trim());
}

/** True when a file attachment uses an orbit-blob:// reference or a non-active data: URL. */
export function isSafeFileUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (BLOB_REF_RE.test(trimmed)) return true;
  if (!/^data:/i.test(trimmed)) return false;
  return !ACTIVE_DATA_MIME_RE.test(trimmed);
}

/** Validate a single attachment; returns null if its URL scheme or MIME type is unsafe. */
export function sanitizeAttachment(a: Attachment): Attachment | null {
  if (!a || typeof a !== 'object' || typeof a.url !== 'string') return null;
  if (a.type === 'link') {
    return isSafeLinkUrl(a.url) ? { ...a, url: a.url.trim() } : null;
  }
  return isSafeFileUrl(a.url) ? { ...a, url: a.url.trim() } : null;
}

/** Strip unsafe attachment URLs from a task (used on backup import). */
export function sanitizeTaskAttachments(t: Task): Task {
  if (!Array.isArray(t.attachments) || t.attachments.length === 0) return t;
  const clean = t.attachments.map(sanitizeAttachment).filter((x): x is Attachment => x !== null);
  return clean.length === t.attachments.length ? t : { ...t, attachments: clean };
}

/** Download a file attachment safely without navigating the WebView to a data: URL. */
export async function downloadAttachment(a: Attachment): Promise<void> {
  if (!isSafeFileUrl(a.url)) return;
  const resolved = BLOB_REF_RE.test(a.url) ? await resolveBlobUrl(a.url) : a.url;
  if (!resolved) {
    toast('This file is no longer stored', { description: a.name, tone: 'error' });
    return;
  }
  // Read here, not with fetch: the desktop app's security rules do not let fetch read a data: address.
  const [head] = resolved.split(',', 1);
  const bytes = /;base64$/i.test(head) ? dataUrlBytes(resolved) : new TextEncoder().encode(decodeURIComponent(resolved.slice(head.length + 1)));
  const blob = new Blob([bytes], { type: head.slice(5).split(';')[0] || 'application/octet-stream' });
  if (isDesktop) {
    // The desktop app has no download bar: save to the Downloads folder and show it there.
    await saveAttachment(a.name || 'attachment', blob).then(
      () => toast('Saved to Downloads', { description: a.name, tone: 'success' }),
      (e) => toast('Could not save the file', { description: String(e), tone: 'error' }),
    );
    return;
  }
  const objUrl = URL.createObjectURL(blob);
  const el = document.createElement('a');
  el.href = objUrl;
  el.download = a.name || 'attachment';
  document.body.appendChild(el);
  el.click();
  el.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
}
