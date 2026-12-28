import { Game, shuffle, requireThat, type Action } from "./base.ts";
export class Mafia extends Game {
  id = "mafia" as const;
  start() {
    const n = this.c.participants.length,
      m = Number(this.c.settings.mafia),
      extras = ["doctor", "mayor", "vigilante"].filter(
        (k) => this.c.settings[k],
      );
    requireThat(
      m >= 1 && m < n - m && m + extras.length < n,
      "لازم مواطن عادي واحد عالأقل، والمافيا أقل من المواطنين",
    );
    const roles = shuffle([
      "godfather",
      ...Array(m - 1).fill("mafia"),
      ...extras,
      ...Array(n - m - extras.length).fill("citizen"),
    ]);
    this.s.roles = Object.fromEntries(
      this.c.participants.map((id, i) => [
        id,
        {
          role: roles[i],
          team: ["godfather", "mafia"].includes(roles[i]) ? "mafia" : "town",
          alive: true,
          killer: roles[i] === "godfather",
        },
      ]),
    );
    this.s.phase = "intro";
    this.s.round = 0;
    this.s.night = 0;
    this.s.shotsLeft = 1;
    this.s.mayorUsed = false;
    this.s.announcements = [];
    this.s.votes = {};
  }
  alive() {
    return this.c.participants.filter((id) => this.s.roles[id].alive);
  }
  eliminate(id: string) {
    const p = this.s.roles[id];
    p.alive = false;
    if (p.killer) {
      p.killer = false;
      const next = shuffle(
        this.alive().filter((p) => this.s.roles[p].team === "mafia"),
      )[0];
      if (next) this.s.roles[next].killer = true;
    }
  }
  checkWin() {
    const mafia = this.alive().filter(
      (id) => this.s.roles[id].team === "mafia",
    ).length;
    const town = this.alive().length - mafia;
    if (mafia === 0 || mafia >= town) {
      const team = mafia === 0 ? "town" : "mafia";
      const winners = this.c.participants.filter(
        (id) => this.s.roles[id].team === team,
      );
      winners.forEach((p) => this.score(p, 1));
      this.s.winningTeam = team;
      this.s.phase = "reveal";
      this.s.winners = winners;
      return true;
    }
    return false;
  }
  vote(candidates = this.alive()) {
    this.s.candidates = candidates;
    this.s.votes = Object.fromEntries(candidates.map((p) => [p, 0]));
    this.s.useMayor = false;
    this.s.mayorTarget = null;
    this.s.phase = "vote";
  }
  action(id: string, a: Action) {
    this.judge(id);
    if (a.type === "finish") {
      requireThat(this.s.phase === "reveal");
      this.finish(this.s.winners);
      return;
    }
    if (a.type === "day") {
      requireThat(["intro", "nightResult"].includes(this.s.phase));
      this.s.round++;
      this.s.phase = "day";
      return;
    }
    if (a.type === "openVote") {
      requireThat(this.s.phase === "day");
      this.vote();
      return;
    }
    if (a.type === "count") {
      requireThat(
        this.s.phase === "vote" &&
          this.s.candidates.includes(a.target) &&
          [1, -1].includes(a.delta),
      );
      const total = Object.values<number>(this.s.votes).reduce(
        (n, v) => n + v,
        0,
      );
      requireThat(
        a.delta === 1
          ? total < this.alive().length
          : this.s.votes[a.target] > 0,
      );
      this.s.votes[a.target] += a.delta;
      return;
    }
    if (a.type === "clear") {
      requireThat(this.s.phase === "vote");
      this.vote(this.s.candidates);
      return;
    }
    if (a.type === "tally") {
      requireThat(
        this.s.phase === "vote" &&
          Object.values<number>(this.s.votes).reduce((n, v) => n + v, 0) ===
            this.alive().length,
        "عدّوا صوت لكل لاعب حي",
      );
      const counts = { ...this.s.votes };
      if (a.useMayor) {
        requireThat(
          !this.s.mayorUsed &&
            this.alive().some((p) => this.s.roles[p].role === "mayor") &&
            this.s.candidates.includes(a.target) &&
            counts[a.target] > 0,
          "قدرة العمدة مش متاحة أو صوته مش محسوب",
        );
        counts[a.target] += 2;
        this.s.mayorUsed = true;
        this.s.mayorRevealed = this.alive().find(
          (p) => this.s.roles[p].role === "mayor",
        );
      }
      this.s.counts = counts;
      const max = Math.max(...Object.values<number>(counts));
      this.s.leaders = this.s.candidates.filter(
        (p: string) => counts[p] === max,
      );
      this.s.phase = "voteResult";
      return;
    }
    if (a.type === "revote") {
      requireThat(this.s.phase === "voteResult" && this.s.leaders.length > 1);
      this.vote(this.s.leaders);
      return;
    }
    if (a.type === "skip") {
      requireThat(this.s.phase === "voteResult" && this.s.leaders.length > 1);
      this.s.announcements = [{ text: "تعادل — الحكم تخطّى الإقصاء" }];
      this.s.phase = "eliminated";
      this.checkWin();
      return;
    }
    if (a.type === "eliminate") {
      requireThat(this.s.phase === "voteResult" && this.s.leaders.length === 1);
      const target = this.s.leaders[0];
      this.eliminate(target);
      this.s.announcements = [
        {
          player: target,
          role: this.s.roles[target].role,
          text: "انقصى بالتصويت",
        },
      ];
      this.s.phase = "eliminated";
      this.checkWin();
      return;
    }
    if (a.type === "night") {
      requireThat(this.s.phase === "eliminated");
      this.s.night++;
      this.s.phase = "night";
      return;
    }
    requireThat(a.type === "resolveNight" && this.s.phase === "night");
    const alive = this.alive(),
      mafia = alive.filter((p) => this.s.roles[p].team === "mafia"),
      doctor = alive.find((p) => this.s.roles[p].role === "doctor"),
      sniper = alive.find((p) => this.s.roles[p].role === "vigilante");
    requireThat(
      mafia.length === 0 ||
        (alive.includes(a.kill) && this.s.roles[a.kill].team !== "mafia"),
      "اختار ضحية المافيا",
    );
    requireThat(a.save == null || (doctor && alive.includes(a.save)));
    requireThat(
      a.shot == null ||
        (sniper &&
          this.s.shotsLeft > 0 &&
          alive.includes(a.shot) &&
          a.shot !== sniper),
    );
    const dead = new Set<string>();
    if (a.kill && a.kill !== a.save) dead.add(a.kill);
    if (a.shot) {
      this.s.shotsLeft--;
      if (a.shot !== a.save) dead.add(a.shot);
    }
    dead.forEach((p) => this.eliminate(p));
    this.s.announcements = [...dead].map((p) => ({
      player: p,
      role: this.s.roles[p].role,
      text: "مات بالليل",
    }));
    if (!dead.size) this.s.announcements = [{ text: "ما حدا مات هالليلة" }];
    this.s.phase = "nightResult";
    this.checkWin();
  }
  view(id: string | null) {
    return {
      ...this.publicBase(),
      round: this.s.round,
      night: this.s.night,
      alive: this.alive(),
      announcements: this.s.announcements,
      role: id && this.s.roles[id] ? this.s.roles[id].role : undefined,
      killer: id && this.s.roles[id]?.killer ? true : undefined,
      mayorRevealed: this.s.mayorRevealed,
      winningTeam: this.s.winningTeam,
      roles:
        id === this.c.judge || this.s.phase === "reveal"
          ? this.s.roles
          : undefined,
      votes: ["vote", "voteResult"].includes(this.s.phase)
        ? this.s.votes
        : undefined,
      counts: this.s.phase === "voteResult" ? this.s.counts : undefined,
      leaders: this.s.phase === "voteResult" ? this.s.leaders : undefined,
      candidates: this.s.candidates,
      shotsLeft: id === this.c.judge ? this.s.shotsLeft : undefined,
      mayorUsed: this.s.mayorUsed,
    };
  }
}
