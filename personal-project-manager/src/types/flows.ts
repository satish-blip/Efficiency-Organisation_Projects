import type { Flow } from '@studio';

/** A flowchart as Sundial keeps it: the file of the shared editor, with what lists and merges need beside it. */
export interface StoredFlow {
  id: string;
  name: string;
  updatedAt: string;
  flow: Flow;
}
