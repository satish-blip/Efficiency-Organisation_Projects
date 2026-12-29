/** Runs before first paint, so there is never a flash of the wrong theme. */
(() => {
  const r = document.documentElement;
  const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
  r.dataset.mode = get('level-pitch-mode') === 'light' ? 'light' : 'dark';
  const q = new URLSearchParams(location.search).get('minimal');
  if (q === '1' || q === '0') try { localStorage.setItem('eo-minimal', q); } catch { /* storage is optional */ }
  if (q === '1' || (q !== '0' && get('eo-minimal') === '1')) r.dataset.minimal = '';
})();
