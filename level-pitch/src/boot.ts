/** Runs before first paint, so there is never a flash of the wrong theme. */
(() => {
  const r = document.documentElement;
  const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
  r.dataset.mode = get('level-pitch-mode') === 'dark' ? 'dark' : 'light';
  const q = new URLSearchParams(location.search).get('minimal');
  // Opens in Day and in full on every device. Only a choice made on this site changes that: the switch shared by the other tools is not read.
  if (q === '1' || (q !== '0' && get('level-pitch-summary') === '1')) r.dataset.minimal = '';
})();
