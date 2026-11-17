import type { Scheduler } from "./scheduler";

/** The outcome of one request, as the caller sees it after the round trip. */
export type StoreResult<V> =
  | { ok: true; value: V | undefined; version: number; wrote: boolean; appliedAt: number }
  | { ok: false; error: string; appliedAt: number };

export interface StoreOptions {
  /** One-way trip to the store, in ms. A request lands after this and its answer returns after the same again. */
  latencyMs: number;
  /** Requests per minute window. Unset means unlimited. */
  readsPerMinute?: number;
  writesPerMinute?: number;
  /** Throttled requests waiting for the next window; beyond this they fail. Roblox queues 30. */
  queueLimit?: number;
}

export interface StoreStats {
  reads: number;
  writes: number;
  throttled: number;
  failed: number;
}

interface Entry<V> {
  value: V;
  version: number;
}

interface Applied<V> {
  value: V | undefined;
  version: number;
  wrote: boolean;
}

/**
 * A key-value store far away, like a DataStore: every call is a round trip, applies atomically
 * where the store sits, and can fail (outage windows) or wait (request budgets).
 */
export class KeyValueStore<V> {
  private data = new Map<string, Entry<V>>();
  private outages: Array<{ from: number; to: number }> = [];
  private used = new Map<string, number>();
  private queued = 0;
  readonly stats: StoreStats = { reads: 0, writes: 0, throttled: 0, failed: 0 };

  constructor(
    private readonly sched: Scheduler,
    private readonly opts: StoreOptions,
    private readonly clone: (v: V) => V,
  ) {}

  /** Seed a value without any latency (initial state). */
  seed(key: string, value: V): void {
    this.data.set(key, { value: this.clone(value), version: 1 });
  }

  /** Every request that would be applied inside [from, to) fails with a network error. */
  addOutage(from: number, to: number): void {
    this.outages.push({ from, to });
  }

  peek(key: string): V | undefined {
    const e = this.data.get(key);
    return e ? this.clone(e.value) : undefined;
  }

  version(key: string): number {
    return this.data.get(key)?.version ?? 0;
  }

  get(key: string, done: (r: StoreResult<V>) => void): void {
    this.request("read", done, () => {
      const e = this.data.get(key);
      return { value: e ? this.clone(e.value) : undefined, version: e?.version ?? 0, wrote: false };
    });
  }

  set(key: string, value: V, done: (r: StoreResult<V>) => void): void {
    const payload = this.clone(value);
    this.request("write", done, () => ({ ...this.write(key, payload), wrote: true }));
  }

  /**
   * Read, transform, write in one atomic step at the store. Returning undefined from the transform
   * writes nothing, like returning nil from UpdateAsync.
   */
  update(key: string, transform: (old: V | undefined) => V | undefined, done: (r: StoreResult<V>) => void): void {
    this.request("both", done, () => {
      const e = this.data.get(key);
      const next = transform(e ? this.clone(e.value) : undefined);
      if (next === undefined) return { value: e ? this.clone(e.value) : undefined, version: e?.version ?? 0, wrote: false };
      return { ...this.write(key, this.clone(next)), wrote: true };
    });
  }

  private write(key: string, value: V): { value: V; version: number } {
    const version = (this.data.get(key)?.version ?? 0) + 1;
    this.data.set(key, { value, version });
    return { value: this.clone(value), version };
  }

  private request(kind: "read" | "write" | "both", done: (r: StoreResult<V>) => void, apply: () => Applied<V>): void {
    const { latencyMs } = this.opts;
    const attempt = () => {
      const t = this.sched.now;
      if (this.outages.some((o) => t >= o.from && t < o.to)) {
        this.stats.failed++;
        this.sched.after(latencyMs, "store:error", () => done({ ok: false, error: "503 the store is unreachable", appliedAt: t }));
        return;
      }
      const window = Math.floor(t / 60000);
      if (!this.admit(kind, window)) {
        if (this.queued >= (this.opts.queueLimit ?? 30)) {
          this.stats.failed++;
          this.sched.after(latencyMs, "store:error", () => done({ ok: false, error: "304 request queue is full", appliedAt: t }));
          return;
        }
        this.queued++;
        this.stats.throttled++;
        this.sched.at((window + 1) * 60000, "store:unthrottle", () => {
          this.queued--;
          attempt();
        });
        return;
      }
      if (kind !== "write") this.stats.reads++;
      if (kind !== "read") this.stats.writes++;
      const r = apply();
      this.sched.after(latencyMs, "store:reply", () => done({ ok: true, ...r, appliedAt: t }));
    };
    this.sched.after(latencyMs, "store:arrive", attempt);
  }

  private admit(kind: "read" | "write" | "both", window: number): boolean {
    const rKey = `r${window}`;
    const wKey = `w${window}`;
    const needR = kind !== "write";
    const needW = kind !== "read";
    const rOk = !needR || this.opts.readsPerMinute === undefined || (this.used.get(rKey) ?? 0) < this.opts.readsPerMinute;
    const wOk = !needW || this.opts.writesPerMinute === undefined || (this.used.get(wKey) ?? 0) < this.opts.writesPerMinute;
    if (!rOk || !wOk) return false;
    if (needR) this.used.set(rKey, (this.used.get(rKey) ?? 0) + 1);
    if (needW) this.used.set(wKey, (this.used.get(wKey) ?? 0) + 1);
    return true;
  }
}
