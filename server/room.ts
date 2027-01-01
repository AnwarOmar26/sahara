import {
  randomInt,
  randomUUID,
  randomBytes,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import {
  catalog,
  defaultSettings,
  needsJudge,
  type GameId,
  type Settings,
} from "../shared/catalog.ts";
import {
  Game,
  PlayerError,
  clean,
  norm,
  requireThat,
  type Action,
} from "./games/base.ts";
import { makeGame } from "./games/index.ts";
import { Store } from "./store.ts";
import { baraBank } from "./banks.ts";
import { drawContent, drawWeightedContent } from "./content.ts";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
type Player = {
  id: string;
  name: string;
  credentialHash: string;
  removed?: boolean;
};
const recoveryMessage =
  "وقفنا اللعبة بسبب مشكلة تقنية. المضيف فيّه يسترجع آخر وضع محفوظ.";
export class IdentityError extends Error {
  constructor(readonly reason: "IDENTITY_INVALID" | "IDENTITY_ACTIVE", message: string) {
    super(message);
  }
}

export class Room {
  players: Player[] = [];
  ownerId = "";
  hostId = "";
  private cloudMode: boolean;
  private matchesStarted = 0;
  displayEnabled = true;
  game: Game | null = null;
  match: any = null;
  lastResult: any = null;
  used: Record<string, string[]> = {};
  connections = new Map<string, string>();
  private pointsCache = new Map<string, number>();
  private recoveryAt: number | null = null;
  get recovering() {
    return this.recoveryAt !== null;
  }
  paused = false;
  pauseReason = "";
  remaining: number | null = null;
  now = () => Date.now();
  onChange = () => {};
  constructor(
    public store: Store,
    public hostCode: string,
    cloud = false,
  ) {
    this.cloudMode = cloud;
    const saved = store.load();
    if (saved) {
      this.players = saved.players;
      this.hostId = saved.hostId;
      this.ownerId = saved.ownerId || saved.hostId || "";
      this.displayEnabled = saved.displayEnabled;
      this.used = saved.used || {};
      this.lastResult = saved.lastResult;
      this.match = saved.match;
      this.refreshPoints();
      if (this.match?.game === "mini") this.finalize("cancelled", [], {});
      if (this.match) {
        this.game = makeGame(this.match.game, this.context());
        this.game.s = saved.game;
        this.paused = true;
        this.pauseReason = "السيرفر رجع اشتغل. المضيف بيكمّل لما الكل يرجع";
        this.remaining =
          saved.remaining ??
          (this.game.s.deadline
            ? Math.max(0, this.game.s.deadline - saved.savedAt)
            : null);
        this.game.s.deadline = null;
        this.game.recoverTimers?.(saved.savedAt ?? this.now());
      }
    }
  }
  context(match = this.match) {
    return {
      participants: match.participants,
      judge: match.judge,
      host: () => this.hostId,
      settings: match.settings,
      now: () => this.now(),
      connected: (id: string) => this.connections.has(id),
      pick: <T>(key: string, items: T[]): T => {
        requireThat(items.length > 0, "ما في محتوى متاح");
        const { selected, history } = drawContent(items, this.used[key] || [], randomInt);
        this.used[key] = history;
        return selected;
      },
      pickWeighted: <T>(
        key: string,
        groups: { weight: number; items: T[] }[],
      ): T => {
        requireThat(
          groups.some((group) => group.weight > 0 && group.items.length > 0),
          "ما في محتوى متاح",
        );
        const { selected, history } = drawWeightedContent(
          groups,
          this.used[key] || [],
          randomInt,
        );
        this.used[key] = history;
        return selected;
      },
      finish: (w: string[], s: Record<string, number>) => this.complete(w, s),
    };
  }
  private refreshPoints() {
    const next = new Map<string, number>();
    for (const player of this.players)
      if (!player.removed) next.set(player.id, this.store.points(player.id));
    this.pointsCache = next;
  }
  private pointsFor(id: string) {
    const cached = this.pointsCache.get(id);
    if (cached !== undefined) return cached;
    const points = this.store.points(id);
    this.pointsCache.set(id, points);
    return points;
  }
  snapshot() {
    return {
      players: this.players,
      ownerId: this.ownerId,
      hostId: this.hostId,
      displayEnabled: this.displayEnabled,
      used: this.used,
      match: this.match,
      game: this.game?.s,
      lastResult: this.lastResult,
      savedAt: this.now(),
      remaining: this.remaining,
    };
  }
  persist() {
    requireThat(!this.recovering, recoveryMessage);
    requireThat(!this.store.db.isTransaction, recoveryMessage);
    this.store.save(this.snapshot());
  }
  dispose() {
    this.onChange = () => {};
    this.connections.clear();
    this.pointsCache.clear();
    this.players = [];
    this.ownerId = "";
    this.hostId = "";
    this.hostCode = "";
    this.used = {};
    this.game = null;
    this.match = null;
    this.lastResult = null;
    this.recoveryAt = null;
    this.remaining = null;
  }
  connected(id: string) {
    return this.connections.has(id);
  }
  private reconcileHost() {
    if (!this.cloudMode || !this.ownerId) return;
    if (this.connected(this.ownerId)) {
      this.hostId = this.ownerId;
      return;
    }
    if (
      this.hostId &&
      this.hostId !== this.ownerId &&
      this.connected(this.hostId) &&
      this.players.some((p) => p.id === this.hostId && !p.removed)
    )
      return;
    const replacement = this.players.find(
      (p) => !p.removed && p.id !== this.ownerId && this.connected(p.id),
    );
    this.hostId = replacement ? replacement.id : this.ownerId;
  }
  private isSessionOwner(id: string) {
    return this.cloudMode ? id === this.ownerId : id === this.hostId;
  }
  private requireOwner(id: string) {
    requireThat(
      this.isSessionOwner(id),
      this.cloudMode ? "هيدا القرار لصاحب السهرة بس" : "هيدا القرار للمضيف",
    );
  }
  private isTemporaryHost(id: string) {
    return this.cloudMode && id === this.hostId && id !== this.ownerId;
  }
  verifyHostCode(code: unknown) {
    requireThat(
      typeof code === "string" && code.length <= 100,
      "رمز المضيف مش صحيح",
    );
    requireThat(
      timingSafeEqual(
        Buffer.from(hash(code)),
        Buffer.from(hash(this.hostCode)),
      ),
      "رمز المضيف مش صحيح",
    );
  }
  createCloudHost(input: unknown) {
    requireThat(
      !this.hostId && !this.ownerId && this.players.length === 0,
      "الغرفة عندها مضيف بالفعل",
    );
    this.cloudMode = true;
    const name = clean(input, 28);
    requireThat(name.length >= 2, "اكتب اسم من حرفين عالأقل");
    const credential = randomBytes(32).toString("base64url");
    const player: Player = {
      id: randomUUID(),
      name,
      credentialHash: hash(credential),
    };
    this.players.push(player);
    this.ownerId = player.id;
    this.hostId = player.id;
    this.pointsCache.set(player.id, 0);
    this.persist();
    return { id: player.id, credential };
  }
  cloudIdentity(token: string) {
    if (!this.cloudMode || !token) return;
    const digest = hash(token);
    return this.players.find(p => !p.removed && p.credentialHash === digest)?.id;
  }
  logout(id:string) {
    requireThat(this.cloudMode && id !== this.ownerId && !this.match && !this.recovering);
    this.removePlayer(id);
  }
  private removePlayer(id:string) {
        const p = this.players.find((p) => p.id === id);
        requireThat(p && !p.removed);
        const previousHost = this.hostId;
        p.removed = true;
        this.reconcileHost();
        try {
          this.persist();
        } catch {
          this.hostId = previousHost;
          delete p.removed;
          throw new PlayerError("ما قدرنا نشيل اللاعب. جرّب مرّة تانية.");
        }
        this.connections.delete(p.id);
        this.pointsCache.delete(p.id);

  }
  join(socketId: string | null, input: any) {
    const data = z
      .object({
        name: z.string().max(80).optional(),
        credential: z.string().max(100).optional(),
        hostCode: z.string().max(100).optional(),
      })
      .parse(input);
    const previousHost = this.hostId;
    const previousOwner = this.ownerId;
    let player: Player | undefined;
    let credential = data.credential;
    if (this.recovering)
      requireThat(credential && !data.hostCode, recoveryMessage);
    if (credential) {
      const digest = hash(credential);
      player = this.players.find(
        (p) => !p.removed && p.credentialHash === digest,
      );
      if (!player)
        throw new IdentityError("IDENTITY_INVALID", "هالهوية مش موجودة. فوت باسم جديد");
      if (this.connections.has(player.id))
        throw new IdentityError("IDENTITY_ACTIVE", "هالهوية فاتحة بتلفون أو تبويب تاني");
    } else {
      if (data.hostCode) {
        requireThat(
          !this.cloudMode,
          "استرجاع المضيف برمز محلي غير متاح أونلاين",
        );
        this.verifyHostCode(data.hostCode);
        requireThat(
          !this.hostId || !this.connected(this.hostId),
          "في مضيف متصل موجود",
        );
      }
      requireThat(
        this.players.filter((p) => !p.removed).length < 40 &&
          (!this.cloudMode || this.players.length < 160),
        "الغرفة مليانة",
      );
      const name = clean(data.name, 28);
      requireThat(name.length >= 2, "اكتب اسم من حرفين عالأقل");
      requireThat(
        !this.players.some((p) => !p.removed && norm(p.name) === norm(name)),
        "هالاسم محجوز. جرّب اسم تاني",
      );
      credential = randomBytes(32).toString("base64url");
      player = { id: randomUUID(), name, credentialHash: hash(credential) };
      this.players.push(player);
      this.pointsCache.set(player.id, 0);
    }
    if (data.hostCode) {
      requireThat(
        !this.cloudMode,
        "استرجاع المضيف برمز محلي غير متاح أونلاين",
      );
      this.verifyHostCode(data.hostCode);
      requireThat(
        !this.hostId ||
          this.hostId === player.id ||
          !this.connected(this.hostId),
        "في مضيف متصل موجود",
      );
      this.hostId = player.id;
      this.ownerId = player.id;
    }
    if (socketId) this.connections.set(player.id, socketId);
    if (this.cloudMode) this.reconcileHost();
    try {
      if (!this.recovering) this.persist();
    } catch {
      this.connections.delete(player.id);
      this.hostId = previousHost;
      this.ownerId = previousOwner;
      if (!data.credential) {
        this.players.pop();
        this.pointsCache.delete(player.id);
      }
      throw new Error("JOIN_FAILED");
    }
    return { id: player.id, credential };
  }
  disconnect(id: string, socketId: string, failoverHost = false) {
    if (this.connections.get(id) !== socketId) return;
    const hostDisconnected = this.hostId === id;
    this.connections.delete(id);
    if (this.match?.judge === id && !this.paused)
      this.pause("الحكم فصل. منكمّل لما يرجع أو يتعيّن حكم جديد");
    else if (this.match && !this.paused) {
      const reason = this.game?.disconnectPauseReason?.(id);
      if (reason) this.pause(reason);
    }
    if (this.cloudMode) {
      this.reconcileHost();
    } else if (failoverHost && hostDisconnected) {
      const replacement = this.players.find(
        (player) =>
          !player.removed &&
          player.id !== id &&
          this.connections.has(player.id),
      );
      // Keep the disconnected host when nobody can take over, allowing normal
      // credential reconnection without making the Access Code a host secret.
      if (replacement) {
        this.hostId = replacement.id;
        this.ownerId = replacement.id;
      }
    }
    // A transport disconnect cannot be rolled back. Keep the live election
    // and block mutations until an administrator can persist it safely.
    try {
      if (!this.recovering) this.persist();
    } catch {
      console.error("Disconnect save failed. Room recovery required.");
      this.enterRecovery();
      return;
    }
    this.onChange();
  }
  pause(reason: string) {
    if (!this.game || this.paused) return;
    this.paused = true;
    this.pauseReason = reason;
    this.remaining = this.game.s.deadline
      ? Math.max(0, this.game.s.deadline - this.now())
      : null;
    this.game.s.deadline = null;
    this.game.pauseTimers?.();
  }
  resume() {
    requireThat(this.game && this.paused);
    requireThat(
      !this.match.judge || this.connected(this.match.judge),
      "الحكم لازم يكون متصل",
    );
    requireThat(
      !this.game.canResume ||
        this.game.canResume((pid: string) => this.connected(pid)),
      "الدور الأساسي لازم يكون متصل",
    );
    this.paused = false;
    if (this.remaining !== null) {
      this.game.s.deadline = this.now() + this.remaining;
      if (this.game.s.openedAt)
        this.game.s.openedAt +=
          this.now() -
          (this.game.s.openedAt +
            Number(this.match.settings.seconds) * 1000 -
            this.remaining);
    }
    this.game.resumeTimers?.();
    this.remaining = null;
    this.pauseReason = "";
  }
  start(id: string, input: any) {
    requireThat(id === this.hostId && !this.match, "المضيف بيبلّش من اللوبي");
    const data = z
      .object({
        game: z.enum(catalog.map((g) => g.id) as [GameId, ...GameId[]]),
        participants: z.array(z.string().uuid()).max(24),
        judge: z.string().uuid().nullable(),
        settings: z
          .record(
            z.string(),
            z.union([z.number().finite(), z.boolean(), z.string().max(50)]),
          )
          .optional(),
      })
      .parse(input);
    const info = catalog.find((g) => g.id === data.game)!;
    const ps = [...new Set(data.participants)];
    requireThat(
      ps.length === data.participants.length &&
        ps.length >= info.min &&
        ps.length <= info.max,
      "تأكد من عدد المشاركين",
    );
    requireThat(
      ps.every(
        (p) =>
          this.connected(p) &&
          this.players.some((x) => x.id === p && !x.removed),
      ),
      "كل المشاركين لازم يكونوا متصلين",
    );
    const settings = { ...defaultSettings, ...data.settings };
    if (data.game === "qarrabet") {
      const mode = String(settings.qarrabetMode ?? "individual");
      const teams = Number(settings.qarrabetTeams ?? 2);
      requireThat(
        ["individual", "teams", "coop"].includes(mode),
        "إعدادات قرّبت! مش صحيحة",
      );
      requireThat(
        Number.isInteger(teams) && teams >= 2 && teams <= 4,
        "عدد فرق قرّبت! لازم يكون من ٢ لـ٤",
      );
      if (mode === "individual")
        requireThat(ps.length >= 2, "وضع كل مين لحالو بدّه لاعبين عالأقل");
      if (mode === "teams")
        requireThat(
          ps.length >= 4 &&
            teams <= Math.min(4, Math.floor(ps.length / 2)),
          "وضع الفرق بدّه ٤ لاعبين عالأقل مع فريقين متوازنين عالأقل",
        );
    }
    const withJudge = needsJudge(info, settings);
    requireThat(
      !withJudge ||
        (data.judge && this.connected(data.judge) && !ps.includes(data.judge)),
      "اختار حكم متصل وخارج المشاركين",
    );
    if (data.game === "artist")
      requireThat(settings.artistMode === "classic" || settings.artistMode === "free");
    if (data.game === "wink")
      requireThat(
        ["double", "individual"].includes(String(settings.winkAccusation)) &&
          [0, 2, 3, 5].includes(Number(settings.winkTimer)) &&
          typeof settings.winkAccuseAfterFirst === "boolean",
        "إعدادات غمزة مش صحيحة",
      );
    if (data.game === "hotpotato")
      requireThat(
        Number.isInteger(Number(settings.hotpotatoLives)) &&
          Number(settings.hotpotatoLives) >= 1 &&
          Number(settings.hotpotatoLives) <= 3 &&
          ["easy", "normal", "hard"].includes(
            String(settings.hotpotatoDifficulty),
          ) &&
          ["calm", "normal", "fast"].includes(
            String(settings.hotpotatoSpeed),
          ),
        "إعدادات مرّقها مش صحيحة",
      );
    if (data.game === "wave")
      requireThat(
        Number.isInteger(Number(settings.rounds)) &&
          Number(settings.rounds) >= 2 &&
          Number(settings.rounds) <= 20 &&
          Number(settings.rounds) % 2 === 0 &&
          Number.isInteger(Number(settings.seconds)) &&
          Number(settings.seconds) >= 0 &&
          Number(settings.seconds) <= 120,
        "إعدادات الموجة مش صحيحة",
      );
    if (data.game === "laugh")
      requireThat(
        Number.isInteger(Number(settings.rounds)) &&
          Number(settings.rounds) >= 1 &&
          Number(settings.rounds) <= 20 &&
          Number.isInteger(Number(settings.seconds)) &&
          Number(settings.seconds) >= 10 &&
          Number(settings.seconds) <= 120 &&
          Number.isInteger(Number(settings.laughVoteSeconds)) &&
          Number(settings.laughVoteSeconds) >= 5 &&
          Number(settings.laughVoteSeconds) <= 120,
        "إعدادات ضحّكني مش صحيحة",
      );
    if (data.game === "court")
      requireThat(
        Number.isInteger(Number(settings.rounds)) &&
          Number(settings.rounds) >= 1 &&
          Number(settings.rounds) <= 20 &&
          Number.isInteger(Number(settings.courtProsecutionSeconds)) &&
          Number(settings.courtProsecutionSeconds) >= 10 &&
          Number(settings.courtProsecutionSeconds) <= 120 &&
          Number.isInteger(Number(settings.courtDefenseSeconds)) &&
          Number(settings.courtDefenseSeconds) >= 10 &&
          Number(settings.courtDefenseSeconds) <= 120 &&
          Number.isInteger(Number(settings.courtDefendantSeconds)) &&
          Number(settings.courtDefendantSeconds) >= 10 &&
          Number(settings.courtDefendantSeconds) <= 120 &&
          Number.isInteger(Number(settings.courtVoteSeconds)) &&
          Number(settings.courtVoteSeconds) >= 5 &&
          Number(settings.courtVoteSeconds) <= 120,
        "إعدادات المحكمة مش صحيحة",
      );
    if (data.game === "message")
      requireThat(
        Number.isInteger(Number(settings.rounds)) &&
          Number(settings.rounds) >= 1 &&
          Number(settings.rounds) <= 20 &&
          Number.isInteger(Number(settings.seconds)) &&
          Number(settings.seconds) >= 10 &&
          Number(settings.seconds) <= 120,
        "إعدادات الرسالة السرّية مش صحيحة",
      );
    if (data.game === "mission")
      requireThat(
        Number.isInteger(Number(settings.rounds)) &&
          Number(settings.rounds) >= 1 &&
          Number(settings.rounds) <= 20 &&
          Number.isInteger(Number(settings.seconds)) &&
          Number(settings.seconds) >= 10 &&
          Number(settings.seconds) <= 600,
        "إعدادات المهمّة السرّية مش صحيحة",
      );
    const ranges: Record<string, [number, number]> = {
      rounds: [1, 40],
      seconds: [
        data.game === "wave" ? 0 : 3,
        data.game === "mission" ? 600 : 120,
      ],
      turnSeconds: [3, 60],
      passes: [1, 4],
      spies: [1, 22],
      mafia: [1, 10],
      know: [1, 40],
      auction: [1, 40],
      buzzer: [1, 40],
      comeback: [1, 40],
      topic: [0, baraBank.length - 1],
      turns: [2, 40],
      drawSeconds: [15, 180],
      guessSeconds: [10, 90],
    };
    for (const [k, [min, max]] of Object.entries(ranges))
      requireThat(
        Number.isInteger(settings[k]) &&
          Number(settings[k]) >= min &&
          Number(settings[k]) <= max,
        "إعدادات الوقت أو العدد مش صحيحة",
      );
    for (const k of ["doctor", "mayor", "vigilante", "partyQuestions"])
      requireThat(typeof settings[k] === "boolean");
    requireThat(
      ["football", "clash", "general"].includes(String(settings.category)) &&
        ["easy", "medium", "hard"].includes(String(settings.difficulty)),
    );
    if (data.game === "taboo")
      requireThat(
        Number(settings.turns) % 2 === 0,
        "عدد أدوار ممنوع تقولها لازم يكون زوجي",
      );
    requireThat(!this.cloudMode || this.matchesStarted < 500, "بلّش سهرة جديدة");
    const previous = {
      used: this.used, paused: this.paused, remaining: this.remaining,
      lastResult: this.lastResult,
    };
    // pick() replaces each used list, so only the dictionary needs copying.
    this.used = { ...this.used };
    this.match = {
      id: randomUUID(),
      game: data.game,
      participants: ps,
      judge: withJudge ? data.judge : null,
      settings,
      startedAt: this.now(),
    };
    try {
      this.game = makeGame(data.game, this.context());
      this.game.start();
      this.paused = false;
      this.remaining = null;
      this.lastResult = null;
      this.store.begin(this.match.id, data.game, this.now(), this.snapshot());
      this.matchesStarted++;
    } catch (error) {
      Object.assign(this, previous);
      this.match = null;
      this.game = null;
      if (this.store.db.isTransaction) this.enterRecovery();
      throw error;
    }
  }
  complete(winners: string[], scores: Record<string, number>) {
    requireThat(this.match && this.game);
    requireThat(
      winners.every((p) => this.match.participants.includes(p)) &&
        new Set(winners).size === winners.length,
    );
    this.finalize("completed", winners, scores);
  }
  finalize(
    status: "completed" | "cancelled",
    winners: string[],
    scores: Record<string, number>,
  ) {
    requireThat(!this.recovering, recoveryMessage);
    const old = this.match;
    const lastResult = {
      matchId: old.id,
      game: old.game,
      winners,
      scores,
      cancelled: status === "cancelled",
    };
    try {
      const changed = this.store.finish(
        old.id,
        status,
        winners,
        scores,
        this.now(),
        {
          ...this.snapshot(),
          match: null,
          game: undefined,
          lastResult,
          remaining: null,
        },
      );
      requireThat(changed, "المباراة خلصت من قبل");
    } catch (error) {
      try {
        this.restoreMatch();
      } catch {
        this.enterRecovery();
      }
      throw error;
    }
    this.lastResult = lastResult;
    this.match = null;
    this.game = null;
    this.paused = false;
    this.remaining = null;
    if (status === "completed")
      for (const winner of winners)
        this.pointsCache.set(winner, (this.pointsCache.get(winner) ?? 0) + 1);
  }
  private restoreMatch() {
    const saved = this.store.loadRunning(this.match.id);
    requireThat(
      saved?.match.game === this.match.game &&
        typeof saved.game?.phase === "string",
      recoveryMessage,
    );
    const game = makeGame(saved.match.game, this.context(saved.match));
    game.s = saved.game;
    const referenceAt =
      this.recoveryAt !== null ? this.recoveryAt : (saved.savedAt ?? this.now());
    if (this.recoveryAt !== null) {
      this.remaining =
        saved.remaining ??
        (game.s.deadline ? Math.max(0, game.s.deadline - this.recoveryAt) : null);
      this.pauseReason = "رجعنا آخر وضع محفوظ. المضيف فيّه يكمّل اللعبة.";
    }
    game.recoverTimers?.(referenceAt);
    if (this.paused) game.s.deadline = null;
    else game.resumeTimers?.();
    this.match = saved.match;
    this.game = game;
    this.used = saved.used || {};
    this.lastResult = saved.lastResult ?? null;
    this.recoveryAt = null;
  }
  enterRecovery() {
    if (this.recovering) return;
    this.recoveryAt = this.now();
    this.game = null;
    this.paused = true;
    this.pauseReason = recoveryMessage;
    try {
      this.onChange();
    } catch {
      console.error("Could not broadcast room recovery status.");
    }
  }
  key() {
    const s = this.game?.s;
    return s
      ? [
          s.phase,
          s.round,
          this.game?.id === "career" && s.phase === "reveal" ? undefined : s.step,
          s.turn,
          s.stage,
          s.index,
          s.buzz,
          s.buzzTeam,
          s.phase === "auctionBid" ? s.bid : undefined,
          s.out?.length,
          s.revealChain,
          s.revealStep,
          s.cardSeq,
          s.questionSeq,
          s.interaction,
        ].join(":")
      : "";
  }
  command(id: string, input: any) {
    const a = z
      .object({ type: z.string().max(40) })
      .passthrough()
      .parse(input) as Action;
    requireThat(this.players.some((p) => p.id === id && !p.removed));
    if (this.recovering && a.type !== "claimHost") {
      requireThat(id === this.hostId && a.type === "recover", recoveryMessage);
      requireThat(!this.store.db.isTransaction, recoveryMessage);
      try {
        if (this.match) {
          this.restoreMatch();
          this.persist();
        } else {
          this.store.save(this.snapshot());
          this.recoveryAt = null;
          this.paused = false;
          this.pauseReason = "";
        }
      } catch {
        this.enterRecovery();
        throw new PlayerError("ما قدرنا نسترجع اللعبة. جرّب مرّة تانية بعد شوي.");
      }
      return;
    }
    if (a.type === "claimHost") {
      requireThat(
        !this.cloudMode,
        "استرجاع المضيف برمز محلي غير متاح أونلاين",
      );
      this.verifyHostCode(a.hostCode);
      requireThat(
        !this.hostId || !this.connected(this.hostId) || this.hostId === id,
        "في مضيف متصل موجود",
      );
      const previous = { hostId: this.hostId, ownerId: this.ownerId };
      this.hostId = this.ownerId = id;
      try {
        if (!this.recovering) this.persist();
      } catch (error) {
        Object.assign(this, previous);
        throw error;
      }
      return;
    }
    if (a.type === "start") {
      this.start(id, a);
      return;
    }
    if (a.type === "resetScores" || a.type === "removeAllUsers") {
      if (a.type === "removeAllUsers")
        requireThat(!this.cloudMode, "هالخطوة مش متاحة أونلاين");
      this.requireOwner(id);
      requireThat(!this.match, "خلّص المباراة أو إلغيها قبل إدارة السهرة");
      requireThat(a.confirm === true, "أكّد هالخطوة قبل ما نكمّل");
      const previous = {
        players: this.players,
        ownerId: this.ownerId,
        hostId: this.hostId,
        lastResult: this.lastResult,
      };
      this.lastResult = null;
      try {
        if (a.type === "resetScores") {
          this.store.resetScores(this.snapshot());
          // resetScores sets every baseline to the committed reward total, so
          // active session points are zero without re-reading SQLite.
          this.pointsCache.clear();
          for (const player of this.players)
            if (!player.removed) this.pointsCache.set(player.id, 0);
        } else {
          this.players = [];
          this.ownerId = "";
          this.hostId = "";
          this.persist();
          this.connections.clear();
          this.pointsCache.clear();
        }
      } catch (error) {
        Object.assign(this, previous);
        if (this.store.db.isTransaction) this.enterRecovery();
        throw error;
      }
      return;
    }
    if (["transferHost", "remove", "display"].includes(a.type)) {
      this.requireOwner(id);
      if (a.type === "transferHost") {
        requireThat(
          this.connected(a.target) &&
            this.players.some((p) => p.id === a.target && !p.removed),
          "اللاعب مش متصل",
        );
        const previousOwner = this.ownerId;
        const previousHost = this.hostId;
        this.ownerId = a.target;
        this.hostId = a.target;
        try {
          this.persist();
        } catch {
          this.ownerId = previousOwner;
          this.hostId = previousHost;
          throw new PlayerError("ما قدرنا ننقل الملكية. جرّب مرّة تانية.");
        }
        return;
      }
      if (a.type === "remove") {
        requireThat(
          !this.match && a.target !== id,
          "فينا نشيل لاعب من اللوبي بس",
        );
        this.removePlayer(a.target);
        return;
      }
      if (a.type === "display") {
        requireThat(typeof a.enabled === "boolean");
        const previous = this.displayEnabled;
        this.displayEnabled = a.enabled;
        try {
          this.persist();
        } catch {
          this.displayEnabled = previous;
          throw new PlayerError("ما قدرنا نحدّث الشاشة. جرّب مرّة تانية.");
        }
        return;
      }
    }
    if (
      ["cancel", "pause", "resume", "judgeTransfer", "lobby"].includes(a.type)
    ) {
      requireThat(id === this.hostId, "هيدا القرار للمضيف");
      if (a.type === "pause") {
        requireThat(this.game);
        this.pause("اللعبة موقوفة من المضيف");
      }
      if (a.type === "resume") this.resume();
      if (a.type === "judgeTransfer") {
        requireThat(
          this.match?.judge &&
            this.connected(a.target) &&
            !this.match.participants.includes(a.target),
        );
        requireThat(
          !this.isTemporaryHost(id) || !this.connected(this.match.judge),
          "المضيف المؤقت فيّه يبدّل الحكم الفاصل بس",
        );
        this.match.judge = a.target;
        this.game!.c.judge = a.target;
      }
      if (a.type === "cancel") {
        requireThat(this.match && a.confirm === true, "أكّد إلغاء المباراة");
        this.finalize("cancelled", [], {});
      }
      if (a.type === "lobby") {
        requireThat(!this.match);
        const previous = this.lastResult;
        this.lastResult = null;
        try {
          this.persist();
        } catch (error) {
          this.lastResult = previous;
          throw error;
        }
        return;
      }
    } else {
      requireThat(
        this.game && this.match && !this.paused,
        "اللعبة واقفة أو خلصت",
      );
      requireThat(
        a.matchId === this.match.id && a.key === this.key(),
        "هالدور تغيّر. جرّب كمان مرة",
      );
      const before = this.key();
      let actionError: unknown;
      try {
        this.game.action(id, a);
      } catch (error) {
        actionError = error;
      }
      // Some games resolve an expired deadline inside the action handler and
      // then reject the stale command. Persist and broadcast that resolution
      // atomically instead of leaving the live view stale until the next tick.
      if (actionError !== undefined && this.key() !== before) {
        if (this.match) {
          try {
            this.persist();
          } catch (error) {
            this.enterRecovery();
            throw error;
          }
        }
        this.onChange();
      }
      if (actionError !== undefined) throw actionError;
    }
    // Finalization already committed its snapshot with the result.
    if (this.match) {
      try {
        this.persist();
      } catch (error) {
        this.enterRecovery();
        throw error;
      }
    }
  }
  tick() {
    if (!this.paused && this.game?.tick()) {
      // Finalization already committed its snapshot with the rewards.
      if (this.match) this.persist();
      this.onChange();
    }
  }
  canViewGame(id: string | null) {
    return (
      !this.recovering &&
      (this.displayEnabled || this.players.some((p) => p.id === id && !p.removed))
    );
  }
  view(id: string | null) {
    const player = this.players.find((p) => p.id === id && !p.removed);
    const canDisplay = this.canViewGame(id);
    let history;
    if (!this.recovering && player && this.isSessionOwner(player.id)) {
      try {
        history = this.store.history();
      } catch {
        // Optional history must not break admission or a disconnect broadcast.
        console.error("Match history unavailable.");
      }
    }
    return {
      serverTime: this.now(),
      selfId: player?.id || null,
      ownerId: this.ownerId,
      hostId: this.hostId,
      displayEnabled: this.displayEnabled,
      players: this.players
        .filter((p) => !p.removed)
        .map((p) => ({
          id: p.id,
          name: p.name,
          connected: this.connected(p.id),
          points: this.pointsFor(p.id),
        })),
      topics: baraBank.map((t) => ({ name: t.name, count: t.items.length })),
      match: canDisplay && this.match ? { ...this.match } : null,
      game: canDisplay ? this.game?.view(player?.id || null) : null,
      key: canDisplay ? this.key() : "",
      recovering: this.recovering || undefined,
      paused: this.paused,
      pauseReason: this.pauseReason,
      lastResult: canDisplay ? this.lastResult : null,
      history,
    };
  }
}
