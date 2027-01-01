import { Game, PlayerError, requireThat, shuffle, type Action } from "./base.ts";

const ROLE_CONFIRM_MS = 30_000;
const ACCUSATION_MS = 15_000;
const MAX_ACCUSATIONS = 3;
export const WINK_ACCUSATION_COOLDOWN_MS = 10_000;
export const WINK_RECOVERY_GRACE_MS = 30_000;
const DENIED = "هالحركة مش متاحة";
const PAUSE_REASON = "لاعب فصل. إذا ما رجع بعد المهلة، زرّ المتابعة بينهي الجولة بلا فائز.";

export class Wink extends Game {
  id = "wink" as const;

  start() {
    const cfg = this.c.settings;
    requireThat(
      ["double", "individual"].includes(String(cfg.winkAccusation)) &&
        [0, 2, 3, 5].includes(Number(cfg.winkTimer)) &&
        typeof cfg.winkAccuseAfterFirst === "boolean",
      "إعدادات غمزة مش صحيحة",
    );
    if (this.c.participants.length < 4)
      throw new PlayerError("غمزة بدها ٤ لاعبين على الأقل");
    this.s.roles = Object.fromEntries(
      this.c.participants.map((id: string) => [id, "innocent"]),
    );
    this.s.killer = shuffle(this.c.participants)[0];
    this.s.roles[this.s.killer] = "killer";
    this.s.eliminated = [];
    this.s.confirmed = [];
    this.s.round = 1;
    this.s.step = 0;
    this.s.interaction = 0;
    this.s.accusationsStarted = 0;
    this.s.accusationCooldownUntil = null;
    this.s.maxAccusations = MAX_ACCUSATIONS;
    this.s.accusationInitiators = [];
    this.s.accusationSeq = 0;
    this.s.phase = "roles";
    this.s.accusation = null;
    this.s.lastAccusation = null;
    this.s.roundRemaining = null;
    this.s.result = null;
    this.s.disconnectStartedAt = null;
    this.s.deadline = this.c.now() + ROLE_CONFIRM_MS;
  }

  touch() {
    this.s.interaction++;
    this.s.step++;
  }

  alive() {
    return this.c.participants.filter(
      (id: string) => !this.s.eliminated.includes(id),
    );
  }

  innocentsAlive() {
    return this.alive().filter((id: string) => id !== this.s.killer);
  }

  disconnectPauseReason(id: string) {
    const s = this.s;
    if (s.phase === "reveal") return null;
    if (!this.alive().includes(id)) return null;
    s.disconnectStartedAt = this.c.now();
    return PAUSE_REASON;
  }

  canResume(connected: (id: string) => boolean) {
    const s = this.s;
    if (s.phase === "reveal") return true;
    if (this.alive().every((id: string) => connected(id))) return true;
    // A recovered/manually paused room with no recorded disconnect can resume
    // once a connected host requests it; disconnect pauses are time-bounded.
    if (s.disconnectStartedAt === null || s.disconnectStartedAt === undefined)
      return true;
    return this.c.now() - Number(s.disconnectStartedAt) >= WINK_RECOVERY_GRACE_MS;
  }

  resumeTimers() {
    if (this.s.phase === "reveal" || this.s.phase === "abandoned") return;
    this.s.disconnectStartedAt = null;
    if (this.alive().some((id: string) => !this.c.connected(id))) {
      // The same outcome applies to every missing living player.
      this.s.phase = "abandoned";
      this.s.accusation = null;
      this.s.deadline = this.c.now();
      this.touch();
    }
  }

  accusationMode() {
    const s = this.s;
    const mode = this.c.settings.winkAccusation;
    if (
      mode === "double" &&
      s.phase !== "accuse" &&
      Number(this.c.settings.winkTimer) === 0 &&
      (s.accusationsStarted >= s.maxAccusations ||
        this.alive().every((id: string) => s.accusationInitiators.includes(id)))
    )
      return "individual";
    return mode;
  }

  beginPlay() {
    const minutes = Number(this.c.settings.winkTimer) || 0;
    this.s.phase = "play";
    this.s.deadline =
      minutes > 0 ? this.c.now() + minutes * 60_000 : null;
    this.touch();
  }

  restoreRoundTimer() {
    const remaining = this.s.roundRemaining;
    this.s.roundRemaining = null;
    this.s.deadline =
      remaining === null ? null : this.c.now() + Math.max(0, remaining);
  }

  expirePlayIfNeeded() {
    const s = this.s;
    if (
      s.phase === "play" &&
      s.deadline !== null &&
      this.c.now() >= s.deadline
    ) {
      s.deadline = null;
      this.endGame("killer", "timer_expired");
      return true;
    }
    return false;
  }

  endGame(side: "innocents" | "killer", reason: string) {
    this.s.phase = "reveal";
    this.s.deadline = null;
    this.s.accusation = null;
    this.s.roundRemaining = null;
    this.s.result = { winnerSide: side, reason };
    this.s.scores = Object.fromEntries(
      this.c.participants.map((id: string) => [
        id,
        side === "innocents"
          ? id !== this.s.killer
            ? 1
            : 0
          : id === this.s.killer
            ? 1
            : 0,
      ]),
    );
    this.touch();
  }

  checkLastInnocent() {
    if (this.s.eliminated.includes(this.s.killer)) {
      this.endGame("innocents", "killer_eliminated");
      return true;
    }
    if (this.innocentsAlive().length <= 1) {
      this.endGame("killer", "only_one_innocent");
      return true;
    }
    return false;
  }

  resolveAccusation() {
    const accusation = this.s.accusation;
    if (!accusation) return;
    if (accusation.accusers.length < 2) {
      this.cancelAccusation();
      return;
    }
    const [first, second] = accusation.accusers;
    const targets = {
      [first]: accusation.selections[first] ?? null,
      [second]: accusation.selections[second] ?? null,
    };
    const success =
      targets[first] === this.s.killer &&
      targets[second] === this.s.killer;
    this.s.lastAccusation = {
      id: accusation.id,
      accusers: [first, second],
      targets,
      success,
      aborted: false,
    };
    this.s.accusation = null;
    if (success) {
      if (!this.s.eliminated.includes(this.s.killer))
        this.s.eliminated.push(this.s.killer);
      this.endGame("innocents", "accused_killer");
      return;
    }
    for (const id of [first, second]) {
      if (!this.s.eliminated.includes(id)) this.s.eliminated.push(id);
    }
    if (this.checkLastInnocent()) return;
    this.s.phase = "play";
    this.restoreRoundTimer();
    this.touch();
    this.expirePlayIfNeeded();
  }

  cancelAccusation() {
    const accusation = this.s.accusation;
    if (accusation) {
      this.s.lastAccusation = {
        id: accusation.id,
        accusers: [...accusation.accusers],
        targets: {},
        success: false,
        aborted: true,
      };
    }
    this.s.accusation = null;
    this.s.accusationCooldownUntil = this.c.now() + WINK_ACCUSATION_COOLDOWN_MS;
    this.s.phase = "play";
    this.restoreRoundTimer();
    this.touch();
    this.expirePlayIfNeeded();
  }

  timeoutAccusation() {
    const accusation = this.s.accusation;
    if (!accusation) {
      this.cancelAccusation();
      return;
    }
    if (accusation.accusers.length < 2) this.cancelAccusation();
    else this.resolveAccusation();
  }

  individualAccuse(id: string, target: unknown) {
    requireThat(
      typeof target === "string" &&
        this.c.participants.includes(target) &&
        target !== id &&
        this.alive().includes(target),
      "اختار لاعب موجود",
    );
    this.s.accusation = null;
    if (target === this.s.killer) {
      this.s.lastAccusation = {
        id: 0,
        accusers: [id],
        targets: { [id]: target },
        success: true,
        aborted: false,
      };
      if (!this.s.eliminated.includes(this.s.killer))
        this.s.eliminated.push(this.s.killer);
      this.endGame("innocents", "accused_killer");
      return;
    }
    if (!this.s.eliminated.includes(id)) this.s.eliminated.push(id);
    this.s.lastAccusation = {
      id: 0,
      accusers: [id],
      targets: { [id]: typeof target === "string" ? target : null },
      success: false,
      aborted: false,
    };
    this.touch();
    if (this.checkLastInnocent()) return;
  }

  expireIfDue() {
    const s = this.s;
    if (s.phase !== "reveal" && s.deadline !== null && this.c.now() >= s.deadline) {
      s.deadline = null;
      this.timeout();
      return true;
    }
    return false;
  }

  action(id: string, a: Action) {
    const s = this.s;
    if (s.phase !== "reveal" && this.expireIfDue()) {
      throw new PlayerError("خلص وقت هالمرحلة");
    }
    if (s.phase === "roles") {
      if (a.type === "confirm") {
        this.participant(id);
        requireThat(!s.confirmed.includes(id), "إنت جاهز من قبل");
        s.confirmed.push(id);
        if (s.confirmed.length === this.c.participants.length)
          this.beginPlay();
        return;
      }
      requireThat(false, "وزّعوا الأدوار أول");
    }
    if (s.phase === "reveal") {
      requireThat(a.type === "finish", "الجولة خلصت");
      this.controller(id);
      const winners =
        s.result.winnerSide === "innocents"
          ? this.c.participants.filter((p: string) => p !== s.killer)
          : [s.killer];
      this.finish(winners);
      return;
    }
    if (a.type === "finish")
      throw new PlayerError("ما بتقدر تخلص الجولة هلّق");

    if (s.phase === "accuse") {
      const accusation = s.accusation;
      requireThat(accusation, "ما في اتهام");
      this.participant(id);
      if (
        a.accusationId !== undefined &&
        a.accusationId !== accusation.id
      ) {
        throw new PlayerError("تغيّر الاتهام. جرّب مرة تانية");
      }
      requireThat(this.alive().includes(id), "اللاعب خارج اللعبة");
      if (a.type === "accuseJoin") {
        requireThat(
          !accusation.accusers.includes(id),
          "إنت من الاتهام",
        );
        requireThat(
          accusation.accusers.length < 2,
          "الاتهام صار فيه لاعبين",
        );
        accusation.accusers.push(id);
        s.accusationsStarted++;
        return;
      }
      if (a.type === "accuseCancel") {
        requireThat(
          id === accusation.initiator,
          "المبادر بس بيقدر يلغي الاتهام",
        );
        requireThat(
          accusation.accusers.length < 2,
          "ما في إلغاء بعد ما انضم لاعب تاني",
        );
        this.cancelAccusation();
        return;
      }
      if (a.type === "accuseSelect") {
        requireThat(
          accusation.accusers.includes(id),
          "إنت مو من الاتهام",
        );
        requireThat(
          accusation.selections[id] === undefined,
          "اخترت مشتبه من قبل",
        );
        requireThat(
          typeof a.target === "string" &&
            a.target !== id &&
            this.alive().includes(a.target),
          "اختار لاعب موجود",
        );
        accusation.selections[id] = a.target;
        if (
          accusation.accusers.length === 2 &&
          accusation.accusers.every(
            (p: string) => accusation.selections[p] !== undefined,
          )
        ) {
          this.resolveAccusation();
        }
        return;
      }
      throw new PlayerError(DENIED);
    }

    requireThat(s.phase === "play", "اللعبة مش باللعب");
    if (a.type === "accuseStart" || a.type === "accuse") {
      this.participant(id);
      requireThat(this.c.now() >= (s.accusationCooldownUntil ?? 0), "استنّى شوي قبل اتهام جديد");
    }
    if (a.type === "accuseStart") {
      requireThat(this.alive().includes(id), "اللاعب خارج اللعبة");
      requireThat(
        this.accusationMode() === "double",
        "بهالوضع الاتهام فردي",
      );
      requireThat(
        !this.c.settings.winkAccuseAfterFirst || s.eliminated.length > 0,
        "الاتهام بيفتح بعد أول انقتالة",
      );
      requireThat(
        s.accusationsStarted < s.maxAccusations,
        "ما عاد في مجال لاتهام جديد بهالجولة",
      );
      requireThat(
        !s.accusationInitiators.includes(id),
        "استعملت اتهامك بهالجولة",
      );
      requireThat(this.alive().length >= 3, "ما عاد في وقت للاتهام");
      s.roundRemaining = s.deadline
        ? Math.max(0, s.deadline - this.c.now())
        : null;
      s.accusationSeq++;
      s.accusationInitiators.push(id);
      s.accusation = {
        id: s.accusationSeq,
        initiator: id,
        accusers: [id],
        selections: {},
      };
      s.phase = "accuse";
      s.deadline = this.c.now() + ACCUSATION_MS;
      this.touch();
      return;
    }
    if (a.type === "accuse") {
      requireThat(this.alive().includes(id), "اللاعب خارج اللعبة");
      requireThat(
        this.accusationMode() === "individual",
        "بهالوضع الاتهام مزدوج",
      );
      requireThat(
        !this.c.settings.winkAccuseAfterFirst || s.eliminated.length > 0,
        "الاتهام بيفتح بعد أول انقتالة",
      );
      this.individualAccuse(id, a.target);
      return;
    }
    if (a.type === "die") {
      this.participant(id);
      requireThat(this.alive().includes(id), "اللاعب خارج اللعبة");
      if (!s.eliminated.includes(id)) s.eliminated.push(id);
      this.touch();
      this.checkLastInnocent();
      return;
    }
    throw new PlayerError(DENIED);
  }

  timeout() {
    if (this.s.phase === "abandoned") {
      this.finish([]);
      return;
    }
    if (this.s.phase === "roles") {
      this.beginPlay();
      return;
    }
    if (this.s.phase === "accuse") {
      this.timeoutAccusation();
      return;
    }
    if (this.s.phase === "play") {
      this.endGame("killer", "timer_expired");
    }
  }

  tick() {
    if (
      this.s.deadline !== null &&
      this.c.now() >= this.s.deadline &&
      this.s.phase !== "reveal"
    ) {
      this.s.deadline = null;
      this.timeout();
      return true;
    }
    if (this.s.accusationCooldownUntil != null && this.c.now() >= this.s.accusationCooldownUntil) {
      this.s.accusationCooldownUntil = null;
      return true;
    }
    return false;
  }

  view(id: string | null) {
    const s = this.s;
    const reveal = s.phase === "reveal";
    const alive = this.alive();
    const participant = !!id && this.c.participants.includes(id);
    const role =
      !reveal && s.phase !== "abandoned" && participant && alive.includes(id) ? s.roles[id] : undefined;
    const accusation =
      s.phase === "accuse" && s.accusation
        ? {
            id: s.accusation.id,
            initiator: s.accusation.initiator,
            accusers: [...s.accusation.accusers],
            selected: !!id && s.accusation.selections[id] !== undefined,
            selectedCount: Object.keys(s.accusation.selections).length,
            canJoin:
              !!id &&
              alive.includes(id) &&
              !s.accusation.accusers.includes(id) &&
              s.accusation.accusers.length < 2,
            canSelect:
              !!id &&
              alive.includes(id) &&
              s.accusation.accusers.includes(id) &&
              s.accusation.selections[id] === undefined,
            canCancel:
              !!id &&
              s.accusation.initiator === id &&
              s.accusation.accusers.length < 2,
          }
        : undefined;
    const restricted = Boolean(this.c.settings.winkAccuseAfterFirst);
    const restrictionActive = Boolean(
      this.c.settings.winkAccuseAfterFirst && s.eliminated.length === 0,
    );
    const mode = this.accusationMode();
    const accusationCoolingDown = this.c.now() < (s.accusationCooldownUntil ?? 0);
    const individualEndgame = mode === "individual" && this.c.settings.winkAccusation === "double";
    const initiatorUsed = !!id && s.accusationInitiators.includes(id);
    const canStartAccusation =
      participant &&
      s.phase === "play" &&
      alive.includes(id) &&
      !restrictionActive &&
      !accusationCoolingDown &&
      (mode === "individual" ||
        (s.accusationsStarted < s.maxAccusations && !initiatorUsed && alive.length >= 3));
    return {
      phase: s.phase,
      scores: s.scores,
      deadline: s.deadline,
      alive,
      eliminated: [...s.eliminated],
      total: this.c.participants.length,
      confirmedCount: s.confirmed.length,
      confirmed: !!id && s.confirmed.includes(id),
      role,
      mode,
      individualEndgame,
      accusationCoolingDown,
      timerMinutes: Number(this.c.settings.winkTimer) || 0,
      accuseAfterFirst: restricted,
      accusationsStarted: s.accusationsStarted,
      maxAccusations: s.maxAccusations,
      accusationsRemaining: Math.max(
        0,
        s.maxAccusations - s.accusationsStarted,
      ),
      accusationUsedByYou: initiatorUsed,
      canStartAccusation,
      accusation,
      lastAccusation: s.lastAccusation || undefined,
      result: reveal ? s.result : undefined,
      killer: reveal ? s.killer : undefined,
      roles: reveal ? s.roles : undefined,
    };
  }
}
