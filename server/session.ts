import { randomBytes } from "node:crypto";
import type { Room } from "./room.ts";
import type { Store } from "./store.ts";

export type SessionState = "closed" | "active" | "closing";
export type SessionCloseReason =
  "shutdown" | "expired" | "abandoned" | "replaced";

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

const roomCode = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
};

/** Owns the only session and makes every lifecycle transition synchronous. */
export class SingleSessionManager {
  private current: ManagedSession | null = null;
  private transition: SessionState = "closed";
  private closing: Promise<void> | null = null;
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

  get state(): SessionState {
    return this.transition;
  }

  get active(): ManagedSession | null {
    return this.transition === "active" ? this.current : null;
  }

  create(): ManagedSession {
    if (this.transition !== "closed") throw new SessionStateError();
    // The factory is synchronous. No other creation can interleave before the
    // active record is installed, including Promise-based concurrent callers.
    const createdAt = this.now();
    const code = roomCode();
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
    this.transition = "active";
    return session;
  }

  touch(session: ManagedSession) {
    if (this.active === session) session.lastActivityAt = this.now();
  }

  connectionOpened(session: ManagedSession) {
    if (this.active !== session) return;
    session.connections++;
    this.touch(session);
  }

  connectionClosed(session: ManagedSession) {
    if (this.active !== session) return;
    session.connections = Math.max(0, session.connections - 1);
    this.touch(session);
  }

  sweep(): Promise<void> {
    const session = this.active;
    if (!session) return Promise.resolve();
    const now = this.now();
    if (session.expiresAt !== null && now >= session.expiresAt)
      return this.close("expired");
    if (
      this.options.idleMs > 0 &&
      session.connections === 0 &&
      now - session.lastActivityAt >= this.options.idleMs
    )
      return this.close("abandoned");
    return Promise.resolve();
  }

  close(reason: SessionCloseReason = "shutdown"): Promise<void> {
    void reason;
    if (this.transition === "closed") return Promise.resolve();
    if (this.transition === "closing") return this.closing!;
    const session = this.current!;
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

  async dispose() {
    if (this.timer) clearInterval(this.timer);
    await this.close("shutdown");
  }
}
