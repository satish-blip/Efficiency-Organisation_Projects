/** Loop checks for task links ("comes after" / "comes before"). */
import type { ID, Task } from '@/types/models';

/** Every task that `id` waits for, directly or through others. */
export function upstreamOf(id: ID, deps: (id: ID) => ID[] | undefined): Set<ID> {
  const seen = new Set<ID>();
  const stack = [...(deps(id) ?? [])];
  while (stack.length) {
    const x = stack.pop()!;
    if (seen.has(x)) continue;
    seen.add(x);
    stack.push(...(deps(x) ?? []));
  }
  return seen;
}

/**
 * Find a loop after giving `id` the links `dependencies` (tasks it comes after) and `blocks`
 * (tasks that come after it). Returns the ids on the loop, or null when there is none.
 */
export function findLoop(tasks: Task[], id: ID, dependencies: ID[], blocks: ID[]): ID[] | null {
  const map = new Map<ID, ID[]>(tasks.map((t) => [t.id, t.dependencies.filter((d) => d !== id)]));
  map.set(id, [...dependencies]);
  for (const b of blocks) map.set(b, [...(map.get(b) ?? []), id]);
  // Depth-first search from `id`, keeping the path so the loop can be named.
  const path: ID[] = [];
  const onPath = new Set<ID>();
  const done = new Set<ID>();
  const visit = (x: ID): ID[] | null => {
    if (onPath.has(x)) return path.slice(path.indexOf(x));
    if (done.has(x)) return null;
    onPath.add(x);
    path.push(x);
    for (const d of map.get(x) ?? []) {
      const loop = visit(d);
      if (loop) return loop;
    }
    path.pop();
    onPath.delete(x);
    done.add(x);
    return null;
  };
  return visit(id);
}
