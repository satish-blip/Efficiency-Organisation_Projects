import { describe, expect, it } from 'vitest';
import { ACTUARIAL_TEMPLATES } from '@/templates/actuarialTemplates';
import { buildClipboardPayload, materializeClipboardPaste } from '@/lib/clipboard';

describe('Clipboard copy & paste', () => {
  it('copies a subflow with its descendants and internal edges and pastes with remapped IDs', () => {
    const autoTpl = structuredClone(ACTUARIAL_TEMPLATES[0]);
    const payload = buildClipboardPayload(autoTpl.nodes, autoTpl.edges, ['pa-subflow']);

    expect(payload).not.toBeNull();
    // pa-subflow + its 2 children (pa-factor-tbl, pa-calc)
    expect(payload!.nodes.length).toBe(3);
    // Internal edge pa-factor-tbl -> pa-calc
    expect(payload!.edges.length).toBe(1);

    const { newNodes, newEdges } = materializeClipboardPaste(autoTpl.nodes, payload!, 36);
    expect(newNodes.length).toBe(3);
    expect(newEdges.length).toBe(1);

    const pastedSubflow = newNodes[0];
    expect(pastedSubflow.data.kind).toBe('subflow');
    expect(pastedSubflow.id).not.toBe('pa-subflow');

    // Children must point to the newly pasted subflow ID
    const pastedChildren = newNodes.slice(1);
    for (const child of pastedChildren) {
      expect(child.parentId).toBe(pastedSubflow.id);
    }

    // Internal edge must connect the newly pasted children
    const childIds = new Set(pastedChildren.map((c) => c.id));
    expect(childIds.has(newEdges[0].source)).toBe(true);
    expect(childIds.has(newEdges[0].target)).toBe(true);
  });
});
