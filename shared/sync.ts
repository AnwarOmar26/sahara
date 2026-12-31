// Only authorized JSON views cross this boundary. Values below room and
// game fields (including arrays) are replaced as a unit.
type Fields = Record<string, any>;
type Changes = { set?: Fields; remove?: string[] };
export type Patch = {
  base: number;
  revision: number;
  serverTime: number;
  room?: Changes;
  game?: Changes;
};
type Frame = { revision: number; full: Fields } | { patch: Patch };

const object = (value: any): value is Fields =>
  value !== null && typeof value === "object" && !Array.isArray(value);
function detach(value: any, cache?: Map<object, any>): any {
  if (value === null || typeof value !== "object") return value;
  const cached = cache?.get(value);
  if (cached !== undefined) return cached;
  let copy: any;
  if (Array.isArray(value)) {
    copy = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      const item = detach(value[i], cache);
      copy[i] = item === undefined ? null : item;
    }
  } else {
    copy = {};
    for (const key of Object.keys(value)) {
      const item = detach(value[key], cache);
      if (item === undefined) continue;
      if (key === "__proto__")
        Object.defineProperty(copy, key, {
          value: item,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      else copy[key] = item;
    }
  }
  cache?.set(value, copy);
  return copy;
}

// Compare a detached JSON baseline with a live view. Object properties with
// undefined values disappear on the wire, while undefined array slots are null.
function equal(old: any, live: any): boolean {
  if (old === live) return true;
  if (Array.isArray(live)) {
    if (!Array.isArray(old) || old.length !== live.length) return false;
    for (let i = 0; i < live.length; i++)
      if (!equal(old[i], live[i] ?? null)) return false;
    return true;
  }
  if (!object(old) || !object(live)) return false;
  let count = 0;
  for (const key of Object.keys(live)) {
    if (live[key] === undefined) continue;
    if (!equal(old[key], live[key])) return false;
    count++;
  }
  return count === Object.keys(old).length;
}

function diff(
  old: Fields,
  live: Fields,
  room = false,
  cache?: Map<object, any>,
): Changes | undefined {
  let changes: Changes | undefined;
  for (const key of Object.keys(live)) {
    if (room && (key === "serverTime" || key === "game")) continue;
    const value = live[key];
    if (value === undefined || equal(old[key], value)) continue;
    changes ??= {};
    (changes.set ??= Object.create(null))[key] = detach(value, cache);
  }
  for (const key of Object.keys(old)) {
    if (room && key === "game") continue;
    if (Object.hasOwn(live, key) && live[key] !== undefined) continue;
    changes ??= {};
    (changes.remove ??= []).push(key);
  }
  return changes;
}

function apply(old: Fields, changes: Changes): Fields {
  if (
    !object(old) ||
    !object(changes) ||
    (changes.set !== undefined && !object(changes.set)) ||
    (changes.remove !== undefined && !Array.isArray(changes.remove))
  )
    throw new Error("Invalid field update");
  const next = { ...old, ...changes.set };
  for (const key of changes.remove ?? []) {
    if (typeof key !== "string" || !Object.hasOwn(old, key))
      throw new Error("Missing field");
    delete next[key];
  }
  return next;
}

function updated(old: Fields, patch: Patch) {
  const next = patch.room ? apply(old, patch.room) : { ...old };
  if (patch.game) next.game = apply(old.game, patch.game);
  next.serverTime = patch.serverTime;
  return next;
}

// Owned by one socket. No replay queue or shared player baseline.
export class ViewStream {
  private previous?: Fields;
  private revision = 0;

  // Drop the baseline after an authorized out-of-band client update (Artist
  // stroke chunks) so the next publish always restores a complete snapshot.
  invalidate() {
    this.previous = undefined;
  }

  next(
    view: Fields,
    force = false,
    snapshotsOnly = false,
    cache?: Map<object, any>,
  ): Frame | null {
    const old = this.previous;
    if (
      force ||
      !old ||
      old.selfId !== view.selfId ||
      old.ownerId !== view.ownerId ||
      old.hostId !== view.hostId ||
      old.displayEnabled !== view.displayEnabled ||
      old.recovering !== view.recovering ||
      old.match?.id !== view.match?.id ||
      old.match?.judge !== view.match?.judge ||
      (old.game !== view.game && (!object(old.game) || !object(view.game)))
    ) {
      const next = detach(view, cache);
      this.previous = next;
      return { revision: ++this.revision, full: next };
    }
    const room = diff(old, view, true, cache);
    const game = view.game ? diff(old.game, view.game, false, cache) : undefined;
    if (!room && !game) return null;
    const patch: Patch = {
      base: this.revision,
      revision: this.revision + 1,
      serverTime: view.serverTime,
      room,
      game,
    };
    // Snapshot-only views share the detached baseline: unchanged large arrays
    // are reused, and changed views still receive a full snapshot.
    const next = updated(old, patch);
    this.previous = next;
    this.revision = patch.revision;
    return snapshotsOnly ? { revision: this.revision, full: next } : { patch };
  }
}

export class ViewReceiver {
  private revision = 0;
  private current?: Fields;
  private waiting = false;
  constructor(
    private publish: (view: Fields | null) => void,
    private resync: () => void,
  ) {}

  get ready() {
    return !!this.current;
  }

  reset() {
    this.waiting = false;
    this.revision = 0;
    this.current = undefined;
    this.publish(null);
  }

  full(view: Fields, revision: number) {
    if (revision <= this.revision) return;
    this.waiting = false;
    this.revision = revision;
    this.current = view;
    this.publish(view);
  }

  patch(patch: Patch) {
    if (this.waiting || patch?.revision <= this.revision) return;
    try {
      if (
        !this.current ||
        patch.base !== this.revision ||
        patch.revision !== this.revision + 1 ||
        !Number.isFinite(patch.serverTime) ||
        (!patch.room && !patch.game)
      )
        throw new Error("Invalid revision or update");
      this.current = updated(this.current, patch);
    } catch {
      this.waiting = true;
      this.current = undefined;
      this.publish(null);
      this.resync();
      return;
    }
    this.revision = patch.revision;
    this.publish(this.current);
  }
}
