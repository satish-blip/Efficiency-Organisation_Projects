import { expect, test } from 'vitest';
import { analyse } from '../src/core/analyse.ts';
import { headline } from '../src/core/brief.ts';
import { blankCase, defaultWorkspace } from '../src/core/presets.ts';

test('a signed figure is never credited with the model’s precision', () => {
  const c = structuredClone(defaultWorkspace().cases[0]);
  const a = analyse(c, false);
  expect(headline(c, a).sub).toContain('behind that figure');
  c.decision.value = 3.1;
  const h = headline(c, a);
  expect(h.lead).toContain('$3.1m');
  expect(h.sub).toContain('You signed $3.1m. The model says $2.62m.');
  expect(h.sub).toContain('behind the model’s figure');
});

test('a blank case asks for what it needs', () => {
  const c = blankCase('x');
  expect(headline(c, analyse(c, false)).lead).toBe('Not enough to price yet');
});
