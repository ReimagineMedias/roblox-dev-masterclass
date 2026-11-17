import type { Rng } from "./rng";
import type { Scheduler } from "./scheduler";

export interface BusOptions {
  latencyMs: number;
  /** Extra random delay in [0, jitterMs). */
  jitterMs: number;
  /** Chance in [0, 1] that one delivery is silently lost. */
  lossRate: number;
}

export interface Delivery {
  to: string;
  dropped: boolean;
  /** Absolute time the message arrives; null when dropped. */
  at: number | null;
}

/** A best-effort publish/subscribe channel, like MessagingService: late, reordered or lost. */
export class MessageBus<T> {
  private subs: Array<{ topic: string; id: string; handler: (payload: T, from: string) => void }> = [];
  readonly stats = { published: 0, delivered: 0, dropped: 0 };

  constructor(
    private readonly sched: Scheduler,
    private readonly rng: Rng,
    public opts: BusOptions,
  ) {}

  subscribe(topic: string, id: string, handler: (payload: T, from: string) => void): void {
    this.subs.push({ topic, id, handler });
  }

  /** Decide the fate of each delivery now (so a run is reproducible) and schedule the arrivals. */
  publish(topic: string, from: string, payload: T): Delivery[] {
    this.stats.published++;
    const out: Delivery[] = [];
    for (const s of this.subs) {
      if (s.topic !== topic) continue;
      const lost = this.rng() < this.opts.lossRate;
      const delay = this.opts.latencyMs + Math.floor(this.rng() * this.opts.jitterMs);
      if (lost) {
        this.stats.dropped++;
        out.push({ to: s.id, dropped: true, at: null });
        continue;
      }
      const at = this.sched.now + delay;
      out.push({ to: s.id, dropped: false, at });
      this.sched.at(at, `bus:${topic}->${s.id}`, () => {
        this.stats.delivered++;
        s.handler(payload, from);
      });
    }
    return out;
  }
}
