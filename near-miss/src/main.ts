/** One script, two lives: the page, and the workers it starts from its own source. */
if (typeof document === 'undefined') void import('./worker.ts');
else {
  const me = document.currentScript as HTMLScriptElement | null; // only readable now, not after the import
  (globalThis as { nearMissSource?: string }).nearMissSource = me?.src || (me?.textContent ? URL.createObjectURL(new Blob([me.textContent], { type: 'text/javascript' })) : '');
  void import('./ui/app.tsx');
}
