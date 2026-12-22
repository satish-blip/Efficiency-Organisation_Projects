/**
 * Sanitizes a user-facing flowchart name into a clean local filename while preserving
 * exact capitalization, spaces, hyphens, parentheses, and readable characters.
 */
export function sanitizeLocalFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '')
    .slice(0, 120)
    .trim();

  return cleaned || 'Actuarial Flowchart';
}

export function toDownloadFilename(name: string, ext: 'xlsx' | 'svg' | 'png' | 'json'): string {
  const base = sanitizeLocalFilename(name).replace(new RegExp(`\\.${ext}$`, 'i'), '').trim() || 'Actuarial Flowchart';
  return `${base}.${ext}`;
}
