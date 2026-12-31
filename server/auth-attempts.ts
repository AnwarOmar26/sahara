type Attempt = { at: number; n: number };

type Options = {
  perIp?: number;
  globalBudget?: number;
  maxEntries?: number;
  windowMs?: number;
  now?: () => number;
};

/** Fixed-memory fixed-window authentication budget, with lazy expiry. */
export class AuthenticationAttempts {
  private readonly entries = new Map<string, Attempt>();
  private readonly perIp: number;
  private readonly globalBudget: number;
  private readonly maxEntries: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private globalAt = 0;
  private globalCount = 0;

  constructor(options: Options = {}) {
    this.perIp = options.perIp ?? 10;
    this.globalBudget = options.globalBudget ?? 100;
    this.maxEntries = options.maxEntries ?? 1000;
    this.windowMs = options.windowMs ?? 60000;
    this.now = options.now ?? Date.now;
  }

  get tracked() {
    this.prune();
    return this.entries.size;
  }

  prune(now = this.now()) {
    if (now - this.globalAt >= this.windowMs) {
      this.globalAt = now;
      this.globalCount = 0;
    }
    for (const [key, attempt] of this.entries)
      if (now - attempt.at >= this.windowMs) this.entries.delete(key);
  }

  check(key: string): boolean {
    const now = this.now();
    this.prune(now);
    if (this.globalCount >= this.globalBudget) return false;
    const existing = this.entries.get(key);
    if (existing && existing.n >= this.perIp) return false;
    if (!existing && this.entries.size >= this.maxEntries)
      this.entries.delete(this.entries.keys().next().value!);
    const attempt = existing ?? { at: now, n: 0 };
    attempt.n++;
    if (!existing) this.entries.set(key, attempt);
    this.globalCount++;
    return true;
  }

  accepted(key: string) {
    this.entries.delete(key);
  }

  clear() {
    this.entries.clear();
    this.globalAt = 0;
    this.globalCount = 0;
  }
}
