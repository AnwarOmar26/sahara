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
const detach = (value: any) =>
  value !== null && typeof value === "object"
    ? JSON.parse(JSON.stringify(value))
    : value;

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

function diff(old: Fields, live: Fields, room = false): Changes | undefined {
  let changes: Changes | undefined;
  for (const key of Object.keys(live)) {
    if (room && (key === "serverTime" || key === "game")) continue;
    const value = live[key];
    if (value === undefined || equal(old[key], value)) continue;
    changes ??= {};
    (changes.set ??= Object.create(null))[key] = detach(value);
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

  next(view: Fields, force = false, snapshotsOnly = false): Frame | null {
    const old = this.previous;
    if (
      snapshotsOnly ||
      force ||
      !old ||
      old.selfId !== view.selfId ||
      old.hostId !== view.hostId ||
      old.displayEnabled !== view.displayEnabled ||
      old.recovering !== view.recovering ||
      old.match?.id !== view.match?.id ||
      old.match?.judge !== view.match?.judge ||
      (old.game !== view.game && (!object(old.game) || !object(view.game)))
    ) {
      this.previous = snapshotsOnly ? undefined : detach(view);
      return { revision: ++this.revision, full: this.previous ?? view };
    }
    const room = diff(old, view, true);
    const game = view.game ? diff(old.game, view.game) : undefined;
    if (!room && !game) return null;
    const patch: Patch = {
      base: this.revision,
      revision: this.revision + 1,
      serverTime: view.serverTime,
      room,
      game,
    };
    this.previous = updated(old, patch);
    this.revision = patch.revision;
    return { patch };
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
