import { describe, expect, it } from 'vitest';
import { ACTUARIAL_TEMPLATES } from '@/templates/actuarialTemplates';
import { groupNodesIntoSubflow, projectVisibleGraph, ungroupSubflow } from '@/lib/subflow';

describe('Subflow projection & grouping', () => {
  it('hides descendants and re-routes boundary edges when a subflow is collapsed', () => {
    const autoTpl = structuredClone(ACTUARIAL_TEMPLATES[0]);
    const collapsedNodes = autoTpl.nodes.map((n) =>
      n.id === 'pa-subflow' ? { ...n, data: { ...n.data, collapsed: true } } : n,
    );

    const projected = projectVisibleGraph(collapsedNodes, autoTpl.edges, false);

    // Internal children pa-factor-tbl and pa-calc should be hidden
    expect(projected.nodes.find((n) => n.id === 'pa-factor-tbl')).toBeUndefined();
    expect(projected.nodes.find((n) => n.id === 'pa-calc')).toBeUndefined();

    // Collapsed subflow should report 2 hidden steps
    const subflow = projected.nodes.find((n) => n.id === 'pa-subflow');
    expect(subflow?.data._hiddenCount).toBe(2);

    // Boundary edges should re-route to/from pa-subflow, and internal edge should be hidden
    expect(projected.edges.some((e) => e.source === 'pa-base' && e.target === 'pa-subflow')).toBe(true);
    expect(projected.edges.some((e) => e.source === 'pa-subflow' && e.target === 'pa-collar')).toBe(true);
    expect(projected.edges.some((e) => e.source === 'pa-factor-tbl' && e.target === 'pa-calc')).toBe(false);
  });

  it('expands collapsed subflows when forceExpanded is true', () => {
    const autoTpl = structuredClone(ACTUARIAL_TEMPLATES[0]);
    const collapsedNodes = autoTpl.nodes.map((n) =>
      n.id === 'pa-subflow' ? { ...n, data: { ...n.data, collapsed: true } } : n,
    );

    const expanded = projectVisibleGraph(collapsedNodes, autoTpl.edges, true);
    expect(expanded.nodes.find((n) => n.id === 'pa-factor-tbl')).toBeDefined();
    expect(expanded.nodes.find((n) => n.id === 'pa-calc')).toBeDefined();
  });

  it('groups and ungroups nodes while preserving absolute coordinates', () => {
    const cpTpl = structuredClone(ACTUARIAL_TEMPLATES[1]);
    const origA = cpTpl.nodes.find((n) => n.id === 'cp-src')!;
    const origB = cpTpl.nodes.find((n) => n.id === 'cp-cope')!;

    const grouped = groupNodesIntoSubflow(cpTpl.nodes, ['cp-src', 'cp-cope'], 'Test Group');
    expect(grouped).not.toBeNull();

    const ungrouped = ungroupSubflow(grouped!.nodes, grouped!.subflowId);
    const restoredA = ungrouped.find((n) => n.id === 'cp-src')!;
    const restoredB = ungrouped.find((n) => n.id === 'cp-cope')!;

    expect(restoredA.position).toEqual(origA.position);
    expect(restoredB.position).toEqual(origB.position);
    expect(restoredA.parentId).toBeUndefined();
  });
});
