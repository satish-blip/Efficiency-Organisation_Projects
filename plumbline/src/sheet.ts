/** The script inside an exported answer sheet. It runs alone, offline, on a panellist's machine. */
interface Q { id: string; text: string; unit: string; scale: 'log' | 'linear' }
const pack = JSON.parse(document.getElementById('pack')!.textContent!) as { caseId: string; title: string; round: number; questions: Q[] };
const $ = (id: string) => document.getElementById(id)!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
const KEY = `plumbline-sheet:${pack.caseId}:${pack.round}`;
const parse = (s: string) => { const t = s.trim().replace(/[$%×\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, ''); return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN; };

$('title').textContent = pack.title;
$('round').textContent = pack.round === 2 ? 'Second round. You have heard the discussion. Give the view you hold now, whether or not it moved.' : 'First round. Please answer alone, before you discuss it with anyone.';
const form = $('questions');
const inputs: Record<string, HTMLInputElement[]> = {};
const errors: Record<string, HTMLElement> = {};
let saved: { name?: string; a?: Record<string, string[]> } = {};
try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* storage is optional */ }
const who = $('name') as HTMLInputElement;
who.value = typeof saved.name === 'string' ? saved.name : '';

pack.questions.forEach((q, i) => {
  const box = el('fieldset');
  box.append(el('legend', `${i + 1}. ${q.text}`));
  const row = el('div', '', 'row');
  inputs[q.id] = ['Low, 5%', 'Middle, 50%', 'High, 95%'].map((l, k) => {
    const label = el('label', l);
    const inp = el('input');
    inp.inputMode = 'decimal'; inp.autocomplete = 'off';
    const v = saved.a?.[q.id]?.[k];
    if (typeof v === 'string') inp.value = v;
    inp.addEventListener('input', save);
    label.append(inp); row.append(label);
    return inp;
  });
  row.append(el('span', q.unit, 'unit'));
  errors[q.id] = el('p', '', 'err');
  box.append(row, errors[q.id]);
  form.append(box);
});
who.addEventListener('input', save);
let t = 0;
function save() {
  clearTimeout(t);
  t = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({ name: who.value, a: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.map((x) => x.value)])) })); $('saved').textContent = 'Saved on this computer'; } catch { /* optional */ } }, 600);
}
$('send').addEventListener('click', () => {
  const answers: Record<string, number[]> = {};
  let bad: HTMLElement | null = null;
  for (const q of pack.questions) {
    const raw = inputs[q.id].map((x) => x.value);
    errors[q.id].textContent = '';
    if (raw.every((x) => !x.trim())) continue;
    const v = raw.map(parse);
    const why = v.some(Number.isNaN) ? 'Fill in all three with plain numbers.' : !(v[0] < v[1] && v[1] < v[2]) ? 'The numbers must rise from low to middle to high.' : q.scale === 'log' && v[0] <= 0 ? 'The low number must be above zero.' : '';
    if (why) { errors[q.id].textContent = why; bad ??= inputs[q.id][0]; } else answers[q.id] = v;
  }
  const note = $('note');
  if (!who.value.trim()) { note.textContent = 'Please add your name first.'; who.focus(); return; }
  if (bad) { note.textContent = 'One or more answers need another look.'; bad.focus(); return; }
  const n = Object.keys(answers).length;
  if (!n) { note.textContent = 'There are no answers yet.'; return; }
  const file = JSON.stringify({ format: 'plumbline-answers', caseId: pack.caseId, round: pack.round, name: who.value.trim(), answers }, null, 1);
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([file], { type: 'application/json' }));
  a.download = `answers-${who.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
  document.body.append(a); a.click(); a.remove();
  note.textContent = `Saved a file with ${n} of ${pack.questions.length} answers. Send it back to the person who asked you.`;
});
