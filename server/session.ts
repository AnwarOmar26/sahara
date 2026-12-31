import { randomBytes } from "node:crypto";
import type { Room } from "./room.ts";
import type { Store } from "./store.ts";

export type SessionState = "closed" | "active" | "closing";
export type SessionCloseReason =
  "shutdown" | "expired" | "abandoned" | "replaced" | "ended";

export type SessionResources = {
  room: Room;
  store: Store;
  close: () => void | Promise<void>;
};

export type ManagedSession = SessionResources & {
  readonly roomCode: string;
  readonly createdAt: number;
  lastActivityAt: number;
  readonly expiresAt: number | null;
  connections: number;
};

type ManagerOptions = {
  ttlMs: number;
  idleMs: number;
  cleanupIntervalMs: number;
  factory: (roomCode: string) => SessionResources;
  now?: () => number;
  onError?: (error: unknown) => void;
};

export class SessionStateError extends Error {
  readonly code = "SESSION_NOT_CLOSED";
  constructor() {
    super("A session is already active or closing.");
    this.name = "SessionStateError";
  }
}

export class SessionDisposedError extends Error {
  readonly code = "SESSION_DISPOSED";
  constructor() {
    super("The session manager has been disposed.");
    this.name = "SessionDisposedError";
  }
}

export const createRoomCode = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
};

/** Owns the only session and makes every lifecycle transition synchronous. */
export class SingleSessionManager {
  private current: ManagedSession | null = null;
  private installations = 0;
  private transition: SessionState = "closed";
  private closing: Promise<void> | null = null;
  private disposal: Promise<void> | null = null;
  private disposed = false;
  private readonly timer: NodeJS.Timeout | null;
  private readonly now: () => number;
  private readonly onError: (error: unknown) => void;

  constructor(private readonly options: ManagerOptions) {
    this.now = options.now ?? Date.now;
    this.onError = options.onError ?? (() => {});
    this.timer =
      options.ttlMs > 0 || options.idleMs > 0
        ? setInterval(() => {
            void this.sweep().catch(this.onError);
          }, options.cleanupIntervalMs)
        : null;
    this.timer?.unref();
  }

  private expireCurrent() {
    const session = this.current;
    if (
      this.disposed ||
      this.transition !== "active" ||
      !session ||
      session.expiresAt === null ||
      this.now() < session.expiresAt
    )
      return;
    // Deny access and enter closing before asynchronous resource cleanup starts.
    void this.closeSession(session, "expired").catch(this.onError);
  }

  get state(): SessionState {
    this.expireCurrent();
    return this.transition;
  }

  get active(): ManagedSession | null {
    this.expireCurrent();
    return !this.disposed && this.transition === "active" ? this.current : null;
  }

  get generation() {
    return this.installations;
  }

  create(
    code = createRoomCode(),
    expectedGeneration = this.generation,
  ): ManagedSession {
    if (this.disposed) throw new SessionDisposedError();
    this.expireCurrent();
    // A new session may have opened and closed while a creator awaited its QR.
    if (this.transition !== "closed" || expectedGeneration !== this.generation)
      throw new SessionStateError();
    // The factory is synchronous. No other creation can interleave before the
    // active record is installed, including Promise-based concurrent callers.
    const createdAt = this.now();
    const resources = this.options.factory(code);
    const session: ManagedSession = {
      ...resources,
      roomCode: code,
      createdAt,
      lastActivityAt: createdAt,
      expiresAt: this.options.ttlMs > 0 ? createdAt + this.options.ttlMs : null,
      connections: 0,
    };
    this.current = session;
    this.installations++;
    this.transition = "active";
    return session;
  }

  touch(session: ManagedSession): boolean {
    if (this.active !== session) return false;
    session.lastActivityAt = this.now();
    return true;
  }

  connectionOpened(session: ManagedSession): boolean {
    if (!this.touch(session)) return false;
    session.connections++;
    return true;
  }

  connectionClosed(session: ManagedSession): boolean {
    if (!this.touch(session)) return false;
    session.connections = Math.max(0, session.connections - 1);
    return true;
  }

  sweep(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    // Reading active also starts expiration cleanup at the exact TTL boundary.
    const session = this.active;
    if (!session) return this.closing ?? Promise.resolve();
    if (
      this.options.idleMs > 0 &&
      session.connections === 0 &&
      this.now() - session.lastActivityAt >= this.options.idleMs
    )
      return this.closeSession(session, "abandoned");
    return Promise.resolve();
  }

  closeSession(
    session: ManagedSession,
    reason: SessionCloseReason,
  ): Promise<void> {
    void reason;
    if (this.current !== session) return Promise.resolve();
    if (this.transition === "closing") return this.closing!;
    if (this.transition === "closed") return Promise.resolve();
    this.transition = "closing";
    this.closing = (async () => {
      try {
        await session.close();
      } finally {
        if (this.current === session) this.current = null;
        this.transition = "closed";
        this.closing = null;
      }
    })();
    return this.closing;
  }

  close(reason: SessionCloseReason = "shutdown"): Promise<void> {
    const session = this.current;
    return session ? this.closeSession(session, reason) : Promise.resolve();
  }

  discardUndelivered(session: ManagedSession) {
    void this.closeSession(session, "abandoned").catch(this.onError);
  }

  dispose(): Promise<void> {
    if (this.disposal) return this.disposal;
    this.disposed = true;
    if (this.timer) clearInterval(this.timer);
    this.disposal = this.close("shutdown");
    return this.disposal;
  }
}
