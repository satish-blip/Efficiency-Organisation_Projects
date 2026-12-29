/** Runs before first paint, so there is never a flash of the wrong theme. */
(() => {
  const r = document.documentElement;
  const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
  const designs = ['marginalia-boardroom', 'chrono-swiss', 'phosphor-putty', 'travertine-moss', 'specimen-lab-04'];
  const d = get('eo-design');
  // other tools on the same site store the short id, such as `chrono`
  r.dataset.design = designs.find((x) => d && (x === d || x.split('-')[0] === d)) ?? designs[0];
  const m = get('eo-mode');
  r.dataset.mode = m === 'light' || m === 'dark' ? m : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const q = new URLSearchParams(location.search).get('minimal');
  if (q === '1' || q === '0') try { localStorage.setItem('eo-minimal', q); } catch { /* storage is optional */ }
  if (q === '1' || (q !== '0' && get('eo-minimal') === '1')) r.dataset.minimal = '';
})();
