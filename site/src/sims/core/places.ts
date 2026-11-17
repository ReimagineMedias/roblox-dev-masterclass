import type { Scheduler } from "./scheduler";

export interface PlaceDef {
  id: string;
  name: string;
}

export interface ServerInstance {
  id: string;
  placeId: string;
  /** The ReservedServerId that creates and names this server; undefined for public servers. */
  reserved?: string;
  capacity: number;
  players: string[];
}

export type TeleportFailure = "Failure" | "Flooded" | "Full";

export interface TeleportRequest {
  player: string;
  /** The server the player stands in. */
  from: string;
  placeId: string;
  reservedServerId?: string;
  data?: unknown;
  /** A failure forced on this attempt (a flaky network). */
  inject?: Exclude<TeleportFailure, "Full">;
}

export type TeleportResult =
  | { ok: true; player: string; server: ServerInstance; data?: unknown }
  | { ok: false; player: string; failure: TeleportFailure | "PlayerLeft"; transient: boolean };

/** A TeleportService-like directory of places and servers. */
export class PlaceDirectory {
  private places = new Map<string, PlaceDef>();
  private servers = new Map<string, ServerInstance>();
  private counter = 0;
  /** Players who dropped while in the air; their teleport resolves as PlayerLeft. */
  private cancelled = new Set<string>();

  constructor(
    private readonly sched: Scheduler,
    private readonly travelMs: number,
    private readonly defaultCapacity: number,
  ) {}

  addPlace(p: PlaceDef): void {
    this.places.set(p.id, p);
  }

  placeName(id: string): string {
    return this.places.get(id)?.name ?? id;
  }

  /** Start a server by hand (a lobby server that is already running) or on first teleport. */
  start(placeId: string, capacity = this.defaultCapacity, id?: string, reserved?: string): ServerInstance {
    const server: ServerInstance = { id: id ?? `${placeId}-${++this.counter}`, placeId, reserved, capacity, players: [] };
    this.servers.set(server.id, server);
    return server;
  }

  server(id: string): ServerInstance | undefined {
    return this.servers.get(id);
  }

  allServers(): ServerInstance[] {
    return [...this.servers.values()];
  }

  /** The reserved server for a code, or undefined before the first teleport creates it. */
  findReserved(placeId: string, code: string): ServerInstance | undefined {
    for (const s of this.servers.values()) if (s.placeId === placeId && s.reserved === code) return s;
    return undefined;
  }

  enter(serverId: string, player: string): void {
    const s = this.servers.get(serverId);
    if (s && !s.players.includes(player)) s.players.push(player);
  }

  leave(serverId: string, player: string): void {
    const s = this.servers.get(serverId);
    if (s) s.players = s.players.filter((p) => p !== player);
  }

  /** A player drops mid-flight: their teleport resolves as PlayerLeft. */
  cancel(player: string): void {
    this.cancelled.add(player);
  }

  /**
   * Send one player. The answer comes after the travel time. On success the player leaves their server and
   * joins the destination; a first teleport with a new ReservedServerId creates that server.
   */
  teleport(req: TeleportRequest, done: (r: TeleportResult) => void): void {
    this.cancelled.delete(req.player);
    this.sched.after(this.travelMs, `teleport:${req.player}`, () => {
      if (this.cancelled.delete(req.player)) {
        done({ ok: false, player: req.player, failure: "PlayerLeft", transient: false });
        return;
      }
      if (req.inject) {
        done({ ok: false, player: req.player, failure: req.inject, transient: true });
        return;
      }
      let dest = req.reservedServerId
        ? this.findReserved(req.placeId, req.reservedServerId)
        : this.allServers().find((s) => s.placeId === req.placeId && !s.reserved && s.players.length < s.capacity);
      if (!dest) dest = this.start(req.placeId, this.defaultCapacity, undefined, req.reservedServerId);
      if (dest.players.length >= dest.capacity && !dest.players.includes(req.player)) {
        done({ ok: false, player: req.player, failure: "Full", transient: false });
        return;
      }
      this.leave(req.from, req.player);
      this.enter(dest.id, req.player);
      done({ ok: true, player: req.player, server: dest, data: req.data });
    });
  }
}
