/** The virtual clock. All times are milliseconds of simulated time. */
interface Scheduled {
  at: number;
  seq: number;
  label: string;
  run: () => void;
}

export class Scheduler {
  now = 0;
  private queue: Scheduled[] = [];
  private seq = 0;

  /** Run `run` at absolute time `time` (never earlier than now). Same-time events run in the order they were scheduled. */
  at(time: number, label: string, run: () => void): void {
    const item: Scheduled = { at: Math.max(time, this.now), seq: this.seq++, label, run };
    let lo = 0;
    let hi = this.queue.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const other = this.queue[mid];
      if (other && (other.at < item.at || (other.at === item.at && other.seq < item.seq))) lo = mid + 1;
      else hi = mid;
    }
    this.queue.splice(lo, 0, item);
  }

  after(delay: number, label: string, run: () => void): void {
    this.at(this.now + delay, label, run);
  }

  get pending(): number {
    return this.queue.length;
  }

  /** Time of the next event, or null when nothing is scheduled. */
  get nextAt(): number | null {
    return this.queue[0]?.at ?? null;
  }

  /** Run every event with time <= limit. With `advance` the clock ends at limit instead of the last event. */
  runUntil(limit: number, advance = false, maxEvents = 200000): void {
    let n = 0;
    for (;;) {
      const next = this.queue[0];
      if (!next || next.at > limit) break;
      if (++n > maxEvents) throw new Error("Scheduler: too many events, the model may loop");
      this.queue.shift();
      this.now = next.at;
      next.run();
    }
    if (advance) this.now = Math.max(this.now, limit);
  }
}
