/** Binary min-heap of (priority, state) pairs. */
export class MinHeap {
  private pri: number[] = [];
  private val: number[] = [];

  get size(): number {
    return this.val.length;
  }

  push(priority: number, value: number): void {
    const p = this.pri;
    const v = this.val;
    p.push(priority);
    v.push(value);
    let i = v.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (p[parent]! <= p[i]!) break;
      [p[parent], p[i]] = [p[i]!, p[parent]!];
      [v[parent], v[i]] = [v[i]!, v[parent]!];
      i = parent;
    }
  }

  /** Remove and return the value with the lowest priority (undefined if empty). */
  pop(): number | undefined {
    const p = this.pri;
    const v = this.val;
    if (v.length === 0) return undefined;
    const top = v[0];
    const lastP = p.pop()!;
    const lastV = v.pop()!;
    if (v.length > 0) {
      p[0] = lastP;
      v[0] = lastV;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < v.length && p[l]! < p[m]!) m = l;
        if (r < v.length && p[r]! < p[m]!) m = r;
        if (m === i) break;
        [p[m], p[i]] = [p[i]!, p[m]!];
        [v[m], v[i]] = [v[i]!, v[m]!];
        i = m;
      }
    }
    return top;
  }
}

export interface AStarProblem<E> {
  start: number;
  isGoal: (state: number) => boolean;
  /** Call `edge(next, cost, payload)` for each successor (cost ≥ 0). */
  neighbours: (state: number, edge: (next: number, cost: number, payload: E) => void) => void;
  /** Admissible lower bound on the remaining cost. */
  heuristic: (state: number) => number;
  maxExpansions?: number;
}

export interface AStarResult<E> {
  states: number[];
  /** payloads[i] is the edge into states[i + 1]. */
  payloads: E[];
  cost: number;
  expansions: number;
}

/** Generic A* over integer states with edge payloads for path reconstruction. */
export function aStar<E>(p: AStarProblem<E>): AStarResult<E> | null {
  const g = new Map<number, number>([[p.start, 0]]);
  const from = new Map<number, { prev: number; payload: E }>();
  const closed = new Set<number>();
  const open = new MinHeap();
  open.push(p.heuristic(p.start), p.start);
  const limit = p.maxExpansions ?? Infinity;
  let expansions = 0;
  while (open.size > 0) {
    const s = open.pop()!;
    if (closed.has(s)) continue;
    if (p.isGoal(s)) {
      const states = [s];
      const payloads: E[] = [];
      let cur = s;
      while (cur !== p.start) {
        const f = from.get(cur)!;
        payloads.unshift(f.payload);
        states.unshift(f.prev);
        cur = f.prev;
      }
      return { states, payloads, cost: g.get(s)!, expansions };
    }
    closed.add(s);
    if (++expansions > limit) return null;
    const gs = g.get(s)!;
    p.neighbours(s, (next, cost, payload) => {
      if (closed.has(next)) return;
      const ng = gs + cost;
      const old = g.get(next);
      if (old !== undefined && old <= ng) return;
      g.set(next, ng);
      from.set(next, { prev: s, payload });
      open.push(ng + p.heuristic(next), next);
    });
  }
  return null;
}
