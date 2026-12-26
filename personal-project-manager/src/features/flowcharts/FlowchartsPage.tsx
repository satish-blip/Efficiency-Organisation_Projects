/**
 * Flowcharts: the editor shared with the standalone Flow Studio (actuarial-flow-studio/src/studio), kept
 * in Sundial's own database, with the people of your Team to put on each step. Files made in either app
 * open in the other.
 */
import { useCallback, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { cleanFlow, FlowApp, type Flow, type FlowRepo, type Host } from '@studio';
import { db } from '@/db/database';
import { deleteRow } from '@/db/removal';
import { navigate } from '@/hooks/useRoute';
import { useTeam } from '@/hooks/useTeam';
import { askDelete } from '@/lib/deleteActions';
import { fillHeight } from '@/lib/fillHeight';
import { downloadFile, pluralize } from '@/lib/utils';
import { useSettings } from '@/store/settings';
import { toast } from '@/store/toast';
import type { StoredFlow } from '@/types/flows';
import './flowcharts.css';

/** A backup or a synced file may hold anything: each flowchart is checked when it is read, once per version. */
const checked = new Map<string, Flow>();
function read(row: StoredFlow): Flow | null {
  const have = checked.get(row.id);
  if (have?.meta.updatedAt === row.updatedAt) return have;
  try {
    const flow = cleanFlow(row.flow);
    flow.meta.id = row.id;
    checked.set(row.id, flow);
    return flow;
  } catch {
    return null;
  }
}

const repo: FlowRepo = {
  save: async (flow) => {
    await db.flows.put({ id: flow.meta.id, name: flow.meta.name, updatedAt: flow.meta.updatedAt, flow });
    checked.set(flow.meta.id, flow);
  },
  remove: async (flow) => {
    const n = Object.keys(flow.nodes).length;
    await askDelete({
      title: `Delete “${flow.meta.name}”?`,
      detail: n ? `Its ${n === 1 ? 'step goes' : `${pluralize(n, 'step')} go`} with it.` : 'It is empty.',
      done: 'Flowchart deleted',
      run: () => deleteRow(db.flows, flow.meta.id, `delete flowchart “${flow.meta.name}”`),
    });
    return true;
  },
};

const open = (id: string | null) => navigate('flowcharts', id);

export default function FlowchartsPage({ openId }: { openId: string | null }) {
  const rows = useLiveQuery(() => db.flows.orderBy('updatedAt').reverse().toArray(), []);
  const flows = useMemo(() => rows?.map(read).filter((f): f is Flow => !!f) ?? null, [rows]);
  const { people, personById, meId, loaded } = useTeam();
  const owner = useSettings((s) => s.ownerName).trim();
  const me = (meId && personById.get(meId)?.name) || (owner === 'Me' ? '' : owner);
  const team = useMemo<Host['team']>(() => {
    const list = people.map((p) => ({ id: p.id, name: p.name, role: p.job_title }));
    // On your own, you can still put your name on a step.
    return me && !list.some((p) => p.name === me) ? [{ id: `me-${me.toLowerCase()}`, name: me, role: '' }, ...list] : list;
  }, [people, me]);
  const host = useMemo<Host>(
    () => ({
      save: downloadFile,
      team,
      teamLabel: 'Team',
      me,
      notify: (text, tone = 'default', action) => toast(text, { tone: tone === 'error' ? 'error' : 'default', ...(action ? { action: { label: action.label, onClick: action.run }, duration: 10_000 } : {}) }),
    }),
    [team, me],
  );
  const fill = useCallback((el: HTMLDivElement | null) => fillHeight(el), []);
  return (
    <div ref={fill} className="flowcharts h-[var(--fill)]" data-open={openId ? '' : undefined}>
      <FlowApp flows={loaded ? flows : null} repo={repo} host={host} openId={openId} onOpen={open} />
    </div>
  );
}
