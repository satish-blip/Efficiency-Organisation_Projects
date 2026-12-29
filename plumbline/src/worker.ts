import { analyse } from './core/analyse.ts';
import { runChecks } from './core/checks.ts';
import type { Case } from './core/model.ts';

self.onmessage = (e: MessageEvent<{ id: number; c: Case }>) => {
  const { id, c } = e.data;
  try {
    const analysis = analyse(c);
    self.postMessage({ id, result: { analysis, checks: runChecks(c, analysis) } });
  } catch (x) {
    self.postMessage({ id, error: String(x) });
  }
};
