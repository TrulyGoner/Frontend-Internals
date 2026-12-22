export interface ScheduledItem<T> {
  atMs: number;
  priority: number;
  seq: number;
  cancelled: boolean;
  payload: T;
}

/**
 * Deterministic priority queue driven by virtual timestamps.
 * Lower priority runs first on identical timestamps.
 */
export class VirtualClock<T> {
  private queue: ScheduledItem<T>[] = [];
  private nextSeq = 0;

  schedule(atMs: number, priority: number, payload: T): ScheduledItem<T> {
    const item: ScheduledItem<T> = {
      atMs,
      priority,
      seq: this.nextSeq++,
      cancelled: false,
      payload,
    };
    this.queue.push(item);
    return item;
  }

  cancel(item: ScheduledItem<T> | null | undefined): void {
    if (item) item.cancelled = true;
  }

  next(): ScheduledItem<T> | null {
    while (this.queue.length > 0) {
      let bestIdx = 0;
      for (let i = 1; i < this.queue.length; i++) {
        if (compareItems(this.queue[i], this.queue[bestIdx]) < 0) {
          bestIdx = i;
        }
      }
      const [item] = this.queue.splice(bestIdx, 1);
      if (!item.cancelled) return item;
    }
    return null;
  }
}

function compareItems<T>(a: ScheduledItem<T>, b: ScheduledItem<T>): number {
  if (a.atMs !== b.atMs) return a.atMs - b.atMs;
  if (a.priority !== b.priority) return a.priority - b.priority;
  return a.seq - b.seq;
}
