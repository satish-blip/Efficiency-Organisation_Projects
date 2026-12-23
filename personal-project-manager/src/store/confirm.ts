/** The one "Delete this?" question, asked before every delete. */
import type { ReactNode } from 'react';
import { createStore, useStore } from './createStore';

export interface ConfirmQuestion {
  title: string;
  /** What the delete does to the things around it. */
  detail?: ReactNode;
  /** The button that goes ahead. Default "Delete". */
  verb?: string;
}

interface Asked extends ConfirmQuestion {
  answer: (yes: boolean) => void;
}

const store = createStore<{ asked: Asked | null }>({ asked: null });

export const useConfirm = () => useStore(store, (s) => s.asked);
export const isConfirmOpen = (): boolean => store.get().asked !== null;

/** Ask, and wait for the answer. A second question while one is open counts as "no". */
export function confirmDelete(question: ConfirmQuestion): Promise<boolean> {
  if (store.get().asked) return Promise.resolve(false);
  return new Promise((resolve) => {
    store.set({
      asked: {
        ...question,
        answer: (yes) => {
          store.set({ asked: null });
          resolve(yes);
        },
      },
    });
  });
}
