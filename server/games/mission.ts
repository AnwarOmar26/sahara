import { Game, PlayerError, requireThat, type Action } from "./base.ts";
import { missionBank } from "../banks.ts";
import { contentKey } from "../content.ts";

const REVIEW_MS = 20_000;
const RESULT_MS = 4_500;

export class Mission extends Game {
  id = "mission" as const;

  start() {
    const cfg = this.c.settings;
    const rounds = Number(cfg.rounds);
    const seconds = Number(cfg.seconds);
    requireThat(
      Number.isInteger(rounds) && rounds >= 1 && rounds <= 20,
      "عدد جولات المهمّة السرّية لازم يكون بين ١ و٢٠",
    );
    requireThat(
      Number.isInteger(seconds) && seconds >= 10 && seconds <= 600,
      "وقت المهمّة لازم يكون بين ١٠ و٦٠٠ ثانية",
    );
    requireThat(
      this.c.participants.length >= 4,
      "المهمّة السرّية بدها ٤ لاعبين على الأقل",
    );
    this.s.round = 0;
    this.s.rounds = rounds;
    this.s.duration = seconds;
    this.s.used = [];
    this.s.tied = undefined;
    this.s.step = 0;
    this.s.interaction = 0;
    this.s.claimSeq = 0;
    this.s.reviewSeq = 0;
    for (const p of this.c.participants) this.s.scores[p] = 0;
    this.startRound();
  }

  touch() {
    this.s.interaction++;
    this.s.step++;
  }

  startRound() {
    const s = this.s;
    s.round++;
    s.missions = {};
    s.claims = [];
    s.claimBy = {};
    s.reviewQueue = [];
    s.review = null;
    s.lastReview = null;
    s.acceptedClaims = [];
    s.roundPoints = {};
    s.reviewsLog = [];
    for (const p of this.c.participants) {
      let available = missionBank.filter(
        (item) => !s.used.includes(contentKey(item)),
      );
      if (!available.length) {
        s.used = [];
        available = missionBank;
      }
      const item = this.c.pick("mission", available);
      s.used.push(contentKey(item));
      s.missions[p] = { id: item.id, text: item.text };
    }
    s.phase = "missionPlay";
    s.deadline = this.c.now() + s.duration * 1000;
    this.touch();
  }

  reviewEligible(review: { claimant: string }) {
    return this.c.participants.filter(
      (p: string) => p !== review.claimant,
    );
  }

  connectedReviewEligible(review: { claimant: string }) {
    return this.reviewEligible(review).filter((p: string) =>
      this.c.connected(p),
    );
  }

  allConnectedReviewVoted() {
    const review = this.s.review;
    if (!review) return false;
    const connected = this.connectedReviewEligible(review);
    return (
      connected.length > 0 &&
      connected.every(
        (p: string) => review.votes[p] !== undefined,
      )
    );
  }

  endPlay() {
    const s = this.s;
    if (s.phase !== "missionPlay") return;
    s.deadline = null;
    s.reviewQueue = [...s.claims];
    if (!s.reviewQueue.length) {
      s.review = null;
      s.lastReview = null;
      s.phase = "missionReveal";
      this.touch();
      return;
    }
    this.startNextReview();
  }

  startNextReview() {
    const s = this.s;
    const next = s.reviewQueue.shift();
    if (!next) {
      s.review = null;
      s.lastReview = null;
      s.phase = "missionReveal";
      s.deadline = null;
      this.touch();
      return;
    }
    s.reviewSeq++;
    s.review = {
      id: next.id,
      seq: s.reviewSeq,
      claimant: next.claimant,
      votes: {},
      deadline: this.c.now() + REVIEW_MS,
    };
    s.lastReview = null;
    s.phase = "missionReview";
    s.deadline = s.review.deadline;
    this.touch();
  }

  resolveReview() {
    const s = this.s;
    const review = s.review;
    if (!review || s.phase !== "missionReview") return;
    const eligible = this.reviewEligible(review);
    const connected = this.connectedReviewEligible(review);
    let confirm = 0;
    let challenge = 0;
    for (const p of eligible) {
      const vote = review.votes[p];
      if (vote === "confirm") confirm++;
      else if (vote === "challenge") challenge++;
    }
    const accepted = confirm * 2 > eligible.length;
    const claimant = review.claimant;
    const missionText = s.missions[claimant]?.text || "";
    if (accepted && !s.acceptedClaims.includes(claimant)) {
      s.acceptedClaims.push(claimant);
      s.roundPoints[claimant] = (s.roundPoints[claimant] || 0) + 1;
      s.scores[claimant] = (s.scores[claimant] || 0) + 1;
    }
    const result = {
      reviewId: review.id,
      reviewSeq: review.seq,
      claimant,
      mission: missionText,
      accepted,
      confirmCount: confirm,
      challengeCount: challenge,
      votesCast: eligible.filter(
        (p: string) => review.votes[p] !== undefined,
      ).length,
      eligible: eligible.length,
      connectedEligible: connected.length,
      points: accepted ? 1 : 0,
    };
    s.reviewsLog.push(result);
    s.lastReview = result;
    s.review = null;
    s.reviewQueue = s.reviewQueue || [];
    s.phase = "missionReviewResult";
    s.deadline = this.c.now() + RESULT_MS;
    this.touch();
  }

  advanceReview() {
    const s = this.s;
    if (s.phase !== "missionReviewResult") return;
    s.lastReview = null;
    s.deadline = null;
    if (!s.reviewQueue || !s.reviewQueue.length) {
      s.phase = "missionReveal";
      this.touch();
      return;
    }
    this.startNextReview();
  }

  finishGame() {
    const s = this.s;
    const max = Math.max(
      ...this.c.participants.map((p: string) => s.scores[p] || 0),
    );
    s.phase = "finished";
    s.deadline = null;
    if (max <= 0) {
      s.winners = [];
      this.touch();
      this.finish([]);
      return;
    }
    const winners = this.c.participants.filter(
      (p: string) => (s.scores[p] || 0) === max,
    );
    s.winners = winners;
    this.touch();
    this.finish(winners);
  }

  nextRound() {
    if (this.s.round >= this.s.rounds) {
      this.finishGame();
      return;
    }
    this.startRound();
  }

  expireIfDue() {
    const s = this.s;
    if (
      s.deadline !== null &&
      this.c.now() >= s.deadline &&
      ["missionPlay", "missionReview", "missionReviewResult"].includes(
        s.phase,
      )
    ) {
      s.deadline = null;
      this.timeout();
      return true;
    }
    return false;
  }

  timeout() {
    const s = this.s;
    if (s.phase === "missionPlay") this.endPlay();
    else if (s.phase === "missionReview") this.resolveReview();
    else if (s.phase === "missionReviewResult") this.advanceReview();
  }

  tick() {
    const s = this.s;
    if (s.phase === "missionReview" && this.allConnectedReviewVoted()) {
      this.resolveReview();
      return true;
    }
    if (
      s.deadline !== null &&
      this.c.now() >= s.deadline &&
      ["missionPlay", "missionReview", "missionReviewResult"].includes(
        s.phase,
      )
    ) {
      s.deadline = null;
      this.timeout();
      return true;
    }
    return false;
  }

  action(id: string, a: Action) {
    const s = this.s;
    if (this.expireIfDue()) {
      throw new PlayerError("خلص وقت هالمرحلة");
    }
    if (s.phase === "missionReviewResult") {
      requireThat(a.type === "next", "استنّوا نتيجة الادّعاء");
      this.host(id);
      this.advanceReview();
      return;
    }
    if (s.phase === "missionReveal") {
      requireThat(a.type === "next", "شوف المهمّات أول");
      this.host(id);
      this.nextRound();
      return;
    }
    if (s.phase === "finished") {
      throw new PlayerError("اللعبة خلصت");
    }
    if (s.phase === "missionPlay") {
      requireThat(a.type === "claim", "هالحركة مش متاحة");
      this.participant(id);
      requireThat(this.c.connected(id), "لازم تكون متصل");
      requireThat(
        s.claimBy[id] === undefined,
        "سجّلت ادّعاءك من قبل",
      );
      const claim = { id: ++s.claimSeq, claimant: id };
      s.claims.push(claim);
      s.claimBy[id] = claim.id;
      this.touch();
      if (s.claims.length === this.c.participants.length) {
        this.endPlay();
      }
      return;
    }
    if (s.phase === "missionReview") {
      const kind =
        a.type === "reviewVote"
          ? a.vote
          : a.type === "confirm"
            ? "confirm"
            : a.type === "challenge"
              ? "challenge"
              : null;
      requireThat(
        kind === "confirm" || kind === "challenge",
        "أكّد أو تحدَّ الادّعاء",
      );
      this.participant(id);
      requireThat(this.c.connected(id), "لازم تكون متصل");
      const review = s.review;
      requireThat(review, "ما في ادّعاء للمراجعة");
      if (a.reviewId !== undefined) {
        requireThat(
          a.reviewId === review.id,
          "تغيّر الادّعاء. جرّب مرة تانية",
        );
      }
      requireThat(
        id !== review.claimant,
        "صاحب الادّعاء ما بيأكّد على نفسه",
      );
      requireThat(
        this.reviewEligible(review).includes(id),
        "إنت مش من الرفقة اللي بتأكّد هالادّعاء",
      );
      requireThat(
        review.votes[id] === undefined,
        "صوّتت على هالادّعاء من قبل",
      );
      requireThat(
        s.deadline !== null && this.c.now() < s.deadline,
        "خلص وقت التصديق",
      );
      review.votes[id] = kind;
      this.touch();
      if (this.allConnectedReviewVoted()) this.resolveReview();
      return;
    }
    throw new PlayerError("اللعبة مش جاهزة");
  }

  view(id: string | null) {
    const s = this.s;
    const participant =
      !!id && this.c.participants.includes(id);
    const base: any = {
      phase: s.phase,
      scores: s.scores,
      round: s.round,
      rounds: s.rounds,
      ...(s.deadline !== null &&
      ["missionPlay", "missionReview", "missionReviewResult"].includes(
        s.phase,
      )
        ? { deadline: s.deadline }
        : {}),
    };
    if (s.phase === "missionPlay") {
      const mine = participant ? s.missions[id as string] : undefined;
      const claimed = participant && s.claimBy[id as string] !== undefined;
      return {
        ...base,
        ...(mine ? { mission: { text: mine.text } } : {}),
        claimed,
        canClaim:
          participant &&
          !!id &&
          this.c.connected(id) &&
          !claimed,
        claimsCount: s.claims.length,
        total: this.c.participants.length,
      };
    }
    if (s.phase === "missionReview") {
      const review = s.review;
      const eligible = review ? this.reviewEligible(review) : [];
      const connected = review
        ? this.connectedReviewEligible(review)
        : [];
      const voted =
        !!review &&
        participant &&
        review.votes[id as string] !== undefined;
      const isClaimant =
        !!review && !!id && id === review.claimant;
      return {
        ...base,
        review: review
          ? {
              id: review.id,
              claimant: review.claimant,
              mission: s.missions[review.claimant]?.text || "",
            }
          : null,
        reviewId: review?.id,
        isClaimant,
        canVote:
          !!review &&
          participant &&
          !!id &&
          this.c.connected(id) &&
          !isClaimant &&
          eligible.includes(id) &&
          !voted,
        voted,
        votesReceived: review
          ? Object.keys(review.votes || {}).length
          : 0,
        eligibleTotal: eligible.length,
        connectedEligible: connected.length,
      };
    }
    const allRoundPoints = () =>
      Object.fromEntries(
        this.c.participants.map((p: string) => [
          p,
          s.roundPoints[p] || 0,
        ]),
      );
    if (s.phase === "missionReviewResult") {
      return {
        ...base,
        reviewResult: s.lastReview,
        roundPoints: allRoundPoints(),
      };
    }
    if (s.phase === "missionReveal") {
      return {
        ...base,
        missions: this.c.participants.map((p: string) => {
          const claimed = s.claimBy[p] !== undefined;
          const accepted = s.acceptedClaims.includes(p);
          return {
            player: p,
            text: s.missions[p].text,
            claimed,
            accepted,
            status: accepted
              ? "accepted"
              : claimed
                ? "rejected"
                : "unclaimed",
          };
        }),
        completedCount: s.acceptedClaims.length,
        total: this.c.participants.length,
        roundPoints: allRoundPoints(),
      };
    }
    if (s.phase === "finished") {
      return { ...base, winners: [...(s.winners || [])] };
    }
    return base;
  }
}
