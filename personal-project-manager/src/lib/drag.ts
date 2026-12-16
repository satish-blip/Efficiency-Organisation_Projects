import { useState, type DragEvent } from 'react';
import { createStore, useStore } from '@/store/createStore';
import type { ID } from '@/types/models';

/**
 * Drag and drop shared by every view. Anything that can be picked up (a task, project, note,
 * goal or, in Team mode, a person) uses `draggableProps`; anything that can take it uses `useDropTarget`. While something is
 * being dragged, `useDragging()` tells drop targets to light up and the drop dock to appear.
 *
 * Built on native HTML drag events so items can be dragged between views and panels (the
 * sidebar, the dock, My day's grid). Cards that are also sortable (Kanban) keep dnd-kit.
 */
export type DragKind = 'task' | 'project' | 'note' | 'goal' | 'person';
export interface DragItem {
  kind: DragKind;
  id: ID;
  label: string;
  /** Where it was picked up from, when that matters (a project dragged out of a goal). */
  from?: ID;
}

const MIME = 'application/x-orbit-item';
const KIND_PREFIX = 'application/x-orbit-kind-';
/** My day reads this type for tasks dropped onto its grid. */
export const TASK_MIME = 'text/orbit-task';

/** Where the dragged card sat on screen when it was picked up, so the dock can open beside it. */
export interface DragOrigin {
  x: number;
  top: number;
  bottom: number;
}

const dragStore = createStore<{ item: DragItem | null; origin: DragOrigin | null }>({ item: null, origin: null });

export const useDragging = (): DragItem | null => useStore(dragStore, (s) => s.item);
export const useDragOrigin = (): DragOrigin | null => useStore(dragStore, (s) => s.origin);
export const getDragging = (): DragItem | null => dragStore.get().item;
export const endDrag = () => dragStore.set({ item: null, origin: null });

/** Props for an element that can be picked up. Spread onto any element (or a drag handle). */
export function draggableProps(item: DragItem) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData(MIME, JSON.stringify(item));
      // The kind is also a data type, so drop targets can tell what is coming before the drop.
      e.dataTransfer.setData(`${KIND_PREFIX}${item.kind}`, '');
      e.dataTransfer.setData('text/plain', item.label);
      if (item.kind === 'task') e.dataTransfer.setData(TASK_MIME, item.id);
      // A small drag handle shows the whole row or card it belongs to under the pointer.
      const preview = (e.currentTarget as HTMLElement).closest('[data-drag-preview]');
      if (preview && preview !== e.currentTarget) e.dataTransfer.setDragImage(preview, 24, 18);
      const card = ((preview as HTMLElement | null) ?? (e.currentTarget as HTMLElement)).getBoundingClientRect();
      const origin: DragOrigin = { x: e.clientX || card.left + card.width / 2, top: card.top, bottom: card.bottom };
      // Defer so the browser takes its drag image before the page re-renders with drop targets.
      requestAnimationFrame(() => dragStore.set({ item, origin }));
    },
    onDragEnd: () => endDrag(),
    'data-drag-kind': item.kind,
  } as const;
}

/** Read the dragged item from a drop event (falls back to the store for same-page drags). */
export function droppedItem(e: DragEvent): DragItem | null {
  try {
    const raw = e.dataTransfer.getData(MIME);
    if (raw) return JSON.parse(raw) as DragItem;
  } catch {
    /* not ours */
  }
  return getDragging();
}

/**
 * Make an element accept dropped items. `accept` lists the kinds it takes; `files` lets it take
 * files from the computer as well. Returns the props to spread and whether something is over it.
 */
export function useDropTarget(opts: {
  accept: DragKind[];
  onDrop?: (item: DragItem) => void | Promise<void>;
  files?: (files: File[]) => void | Promise<void>;
  /** Refuse some items (for example a project dropped onto itself). */
  canDrop?: (item: DragItem) => boolean;
}) {
  const dragging = useDragging();
  const [over, setOver] = useState(false);
  const accepts = !!dragging && opts.accept.includes(dragging.kind) && (opts.canDrop?.(dragging) ?? true);
  const isFiles = (e: DragEvent) => !!opts.files && Array.from(e.dataTransfer.types).includes('Files');
  /** Decided at event time, so a drop target works even before it re-renders for a new drag. */
  const acceptsEvent = (e: DragEvent) => {
    const now = getDragging();
    if (now) return opts.accept.includes(now.kind) && (opts.canDrop?.(now) ?? true);
    return opts.accept.some((k) => Array.from(e.dataTransfer.types).includes(`${KIND_PREFIX}${k}`));
  };
  return {
    /** A drag this target can take is under way: show it as a place to drop. */
    active: accepts,
    over: over && (accepts || !!opts.files),
    props: {
      onDragOver: (e: DragEvent) => {
        if (!acceptsEvent(e) && !isFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = isFiles(e) ? 'copy' : 'move';
        if (!over) setOver(true);
      },
      onDragLeave: (e: DragEvent) => {
        if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (e: DragEvent) => {
        setOver(false);
        if (isFiles(e) && e.dataTransfer.files.length) {
          e.preventDefault();
          e.stopPropagation();
          void opts.files!(Array.from(e.dataTransfer.files));
          return;
        }
        const item = droppedItem(e);
        endDrag();
        if (!item || !opts.accept.includes(item.kind) || (opts.canDrop && !opts.canDrop(item))) return;
        e.preventDefault();
        e.stopPropagation();
        void opts.onDrop?.(item);
      },
    },
  };
}
