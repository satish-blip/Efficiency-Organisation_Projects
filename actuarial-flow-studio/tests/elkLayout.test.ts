import { describe, expect, it } from 'vitest';
import { ACTUARIAL_TEMPLATES } from '@/templates/actuarialTemplates';
import { applyElkLayout } from '@/lib/elkLayout';

describe('ELK compound auto-layout', () => {
  it('lays out all 5 P&C templates cleanly without NaN coordinates', async () => {
    for (const tpl of ACTUARIAL_TEMPLATES) {
      const result = await applyElkLayout(tpl.nodes, tpl.edges, 'RIGHT');
      expect(result.nodes.length).toBe(tpl.nodes.length);
      for (const n of result.nodes) {
        expect(Number.isFinite(n.position.x)).toBe(true);
        expect(Number.isFinite(n.position.y)).toBe(true);
      }
    }
  });
});
