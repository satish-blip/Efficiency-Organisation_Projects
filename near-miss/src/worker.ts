import { handle, type Task } from './task.ts';
self.onmessage = (e: MessageEvent<{ id: number; task: Task }>) => {
  try { self.postMessage({ id: e.data.id, ok: handle(e.data.task) }); } catch (x) { self.postMessage({ id: e.data.id, error: String(x) }); }
};
