import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Check, Clock, Target, Trophy, Users } from "lucide-react";
import {
  MODE_INFO,
  closenessFor,
  maxTeamsFor,
  teamDef,
  type ClosenessLevel,
  type Mode,
} from "../../shared/qarrabet";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };

type GuessItem = {
  id: number;
  order: number;
  authorId: string;
  word: string;
  rank: number;
  topPercent: number;
  proximity: number;
  exact: boolean;
  acceptedAt: number;
};

type Standing = {
  key: string;
  kind: "player" | "team" | "group";
  color: string | null;
  memberCount: number;
  connectedCount: number;
  bestRank: number | null;
  bestProximity: number | null;
  isYours: boolean;
};

function formatCount(n: number): string {
  return Number(n || 0).toLocaleString("en-US");
}

/** Countdown M:SS, rounding up so a fresh 5-minute round starts at 5:00. */
function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "فوراً";
  if (ms < 60_000) {
    const sec = ms / 1000;
    return `${sec < 10 ? sec.toFixed(1) : Math.round(sec)} ث`;
  }
  return formatClock(ms);
}

function useRemaining(deadline: number | null, serverTime: number) {
  const [offset, setOffset] = useState(serverTime - Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setOffset(serverTime - Date.now());
  }, [serverTime]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  if (deadline === null || deadline === undefined) return 0;
  return Math.max(0, deadline - (now + offset));
}

function ProximityMeter({
  proximity,
  level,
  label,
  empty = false,
}: {
  proximity: number | null;
  level: ClosenessLevel | "none";
  label: string;
  empty?: boolean;
}) {
  const p = proximity ?? 0;
  const aria =
    empty || proximity === null
      ? "مؤشر القرب: ما بعد فيه تخمين"
      : `مؤشر القرب: ${proximity} من 100، ${label}`;
  return (
    <div
      className="qarrabet-meter"
      role="img"
      aria-label={aria}
      data-level={level}
    >
      <div
        className="qarrabet-meter-rail"
        data-empty={empty ? "true" : undefined}
      >
        <span className="qarrabet-meter-zones" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <span
          className="qarrabet-meter-marker"
          style={{ insetInlineStart: `${p}%` }}
        >
          <span />
        </span>
      </div>
      <div className="qarrabet-meter-scale" aria-hidden="true">
        <span>بعيد</span>
        <span>قريب</span>
      </div>
    </div>
  );
}

function TeamDot({ color }: { color: string | null }) {
  if (!color) return null;
  return (
    <span
      className="qarrabet-team-dot"
      style={{ background: color }}
      aria-hidden="true"
    />
  );
}

function historyItems(g: any): GuessItem[] {
  return Object.keys(g)
    .filter((key) => key.startsWith("g_"))
    .map((key) => g[key] as GuessItem)
    .filter((item) => item && typeof item.id === "number");
}

function standingLabel(s: Standing, name: (id: string) => string): string {
  if (s.kind === "player") return name(s.key);
  if (s.kind === "team") return teamDef(s.key)?.name ?? s.key;
  return "الفريق كامل";
}

function closestLevel(proximity: number | null, exact: boolean) {
  return proximity === null
    ? ("none" as const)
    : closenessFor(proximity, exact).level;
}

export default function QarrabetView({ room, act, name }: Props) {
  const g = room.game;
  const display = room.selfId === null;
  const paused = !!room.paused;
  const isHost = !!room.selfId && room.selfId === room.hostId;
  const mode = g.mode as Mode;
  const remaining = useRemaining(
    g.phase === "qPlaying" && !paused ? g.deadline : null,
    room.serverTime,
  );
  const urgent = g.phase === "qPlaying" && remaining <= 30_000;
  const history = useMemo(() => historyItems(g), [g]);
  const sortedHistory = useMemo(
    () =>
      [...history].sort(
        (a, b) => a.rank - b.rank || a.order - b.order,
      ),
    [history],
  );
  const sortedStandings = useMemo(
    () =>
      [...((g.standings || []) as Standing[])].sort((a, b) => {
        if (a.bestRank === null && b.bestRank === null) return 0;
        if (a.bestRank === null) return 1;
        if (b.bestRank === null) return -1;
        return a.bestRank - b.bestRank;
      }),
    [g.standings],
  );
  const latest = useMemo(() => {
    let found: GuessItem | null = null;
    for (const item of history)
      if (!found || item.id > found.id) found = item;
    return found;
  }, [history]);

  const scope = g.yourScope as
    | {
        key: string;
        bestRank: number | null;
        bestProximity: number | null;
        bestTopPercent: number | null;
        bestAt: number | null;
        bestGuess?: GuessItem | null;
        guessCount: number;
      }
    | null;

  const coopViewer = mode === "coop" && g.you.role !== "player";
  const derivedCoopBest = useMemo(() => {
    if (!coopViewer) return null;
    let found: GuessItem | null = null;
    for (const item of history)
      if (
        !found ||
        item.rank < found.rank ||
        (item.rank === found.rank && item.order < found.order)
      )
        found = item;
    return found;
  }, [coopViewer, history]);
  const coopBest = coopViewer
    ? ((g.coopBest as GuessItem | null | undefined) ?? derivedCoopBest)
    : null;
  const best = scope?.bestGuess ?? coopBest;
  const targetScope =
    scope ??
    (coopViewer
      ? {
          key: "coop",
          bestRank: coopBest?.rank ?? sortedStandings[0]?.bestRank ?? null,
          bestProximity:
            coopBest?.proximity ?? sortedStandings[0]?.bestProximity ?? null,
          bestTopPercent: coopBest?.topPercent ?? null,
          bestAt: null,
          bestGuess: coopBest,
          guessCount: Number(g.historyTotal ?? history.length),
        }
      : null);
  const historyTotal = Number(g.historyTotal ?? history.length);
  const bestInfo = best ? closenessFor(best.proximity, best.exact) : null;
  const latestInfo = latest ? closenessFor(latest.proximity, latest.exact) : null;
  const showLastStrip = !!latest && !!best && latest.id !== best.id;
  const team = mode === "teams" && targetScope ? teamDef(targetScope.key) : null;

  const [guessText, setGuessText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lockUntil, setLockUntil] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setGuessText("");
    setFormError(null);
    setSubmitting(false);
    setLockUntil(0);
    setFinishing(false);
    setFinishError(null);
    setNowTick(Date.now());
  }, [g.roundId]);

  const serverCooldown = Number(g.yourCooldownRemainingMs || 0);
  useEffect(() => {
    if (serverCooldown > 0) {
      setNowTick(Date.now());
      setLockUntil(Date.now() + serverCooldown);
    }
  }, [serverCooldown, g.roundId]);

  useEffect(() => {
    if (lockUntil <= Date.now()) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [lockUntil]);

  const lockRemaining = Math.max(0, lockUntil - nowTick);
  const locked = lockRemaining > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || locked || paused) return;
    const value = guessText.trim();
    if (!value) {
      setFormError("اكتب كلمة أول.");
      inputRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await act({
        type: "guess",
        roundId: g.roundId,
        guess: value,
      });
      if (res?.ok === false) {
        setFormError("ما قدرنا نقبل هالتخمين — شوف التنبيه فوق.");
      } else {
        setGuessText("");
        setNowTick(Date.now());
        setLockUntil(Date.now() + 2000);
      }
    } finally {
      setSubmitting(false);
      inputRef.current?.focus();
    }
  };

  const finishRound = async () => {
    if (finishing || paused) return;
    setFinishing(true);
    setFinishError(null);
    try {
      const res = await act({ type: "finish" });
      if (res?.ok === false)
        setFinishError("ما قدرنا نعتمد النتيجة — جرّب مرة ثانية.");
    } finally {
      setFinishing(false);
    }
  };

  if (g.phase === "qResults") {
    const result = g.result;
    if (!result) return <div className="qarrabet" />;
    const winner = result.winner;
    const hasWinner = winner.kind !== "none";
    const isHostView = g.canFinish && isHost;
    const modeTitle = MODE_INFO[result.mode as Mode]?.title ?? "";
    const winnerTitle = hasWinner
      ? winner.kind === "team"
        ? (teamDef(winner.key)?.name ?? winner.key)
        : winner.kind === "group"
          ? "فريقكم كامل فاز!"
          : name(winner.key)
      : result.mode === "coop"
        ? "ما وصلتوا للكلمة"
        : "ما فيه فائز هالجولة";
    const winnerKicker =
      result.endReason === "exact"
        ? result.mode === "coop"
          ? "فوز جماعي!"
          : "لقاها أول واحد!"
        : result.mode === "coop"
          ? "انتهى الوقت"
          : "انتهى الوقت — الأقرب يفوز";
    const groupContestant = result.contestants?.[0];
    let winnerSub = "";
    if (hasWinner) {
      if (result.endReason === "exact")
        winnerSub = `المرتبة #1 · 100% · بعد ${formatElapsed(result.durationMs)}`;
      else
        winnerSub = `أفضل مرتبة #${winner.rank ?? 1} من ${formatCount(result.totalWords)} · ${winner.proximity ?? 0}% · ضمن أفضل ${winner.topPercent ?? 1}%`;
    } else if (result.mode === "coop") {
      winnerSub = groupContestant?.closestGuess
        ? `أقرب تخمين: «${groupContestant.closestGuess.word}» من ${name(groupContestant.closestGuess.authorId)} · المرتبة #${groupContestant.closestGuess.rank} · ${groupContestant.closestGuess.proximity}%`
        : "ما أحد كتب تخمين صحيح بهالجولة.";
    } else {
      winnerSub = "ما أحد كتب تخمين صحيح بهالجولة.";
    }
    const winnerNames = (winner.playerIds || [])
      .map((id: string) => name(id))
      .join("، ");
    return (
      <div className="qarrabet qarrabet-results-view">
        <div className="qarrabet-results-top">
          <section
            className="qarrabet-card qarrabet-winner-card"
            data-winner={hasWinner ? "true" : undefined}
            aria-labelledby="qarrabet-winner-title"
          >
            <p className="qarrabet-kicker">{winnerKicker}</p>
            <h2 id="qarrabet-winner-title" className="display">
              {winnerTitle}
            </h2>
            <p className="qarrabet-winner-sub">{winnerSub}</p>
            {hasWinner && result.mode === "teams" && (
              <p className="qarrabet-winner-members">أعضاء الفريق: {winnerNames}</p>
            )}
            {hasWinner && result.mode === "coop" && (
              <p className="qarrabet-winner-members">
                فزتم كلكم — كل واحد فيكم رح ياخد فوز لهالجولة لما يعتمد المضيف
                النتيجة.
              </p>
            )}
          </section>

          <section
            className="qarrabet-card qarrabet-secret-card"
            aria-labelledby="qarrabet-secret-title"
          >
            <p id="qarrabet-secret-title" className="qarrabet-kicker">
              الكلمة السرّية
            </p>
            <p className="qarrabet-secret-word display" lang="ar">
              {result.secretWord}
            </p>
            <p className="qarrabet-secret-meta">
              الجولة {result.roundNumber} · وضع {modeTitle} · {result.totalGuesses}{" "}
              تخمين ·{" "}
              {result.endReason === "exact"
                ? `انحلّت بعد ${formatElapsed(result.durationMs)}`
                : "انتهى الوقت 5:00"}
            </p>
          </section>
        </div>

        <section
          className="qarrabet-card qarrabet-results-actions"
          aria-label="اعتماد الجولة"
        >
          {finishError && (
            <p className="qarrabet-error" role="alert">
              {finishError}
            </p>
          )}
          {isHostView ? (
            <>
              <button
                type="button"
                className="button qarrabet-finish"
                onClick={() => void finishRound()}
                disabled={finishing || paused}
              >
                <Check size={18} />
                {finishing ? "نعتمد النتيجة…" : "اعتماد النتيجة"}
              </button>
              <p className="qarrabet-results-note">
                اعتماد النتيجة بيسجّل +1 نقطة سهرة للفائزين. إذا بدكم تلغوا
                الجولة بلا نقاط، استعملوا «إلغاء المباراة» من إدارة المباراة.
              </p>
            </>
          ) : (
            <p className="qarrabet-results-wait">
              {hasWinner
                ? "المضيف بيعتمد النتيجة ويسجّل نقطة السهرة للفائزين. النتائج محفوظة عند الكل."
                : "المضيف بيعتمد النتيجة. ما في نقاط سهرة لهالجولة."}
            </p>
          )}
        </section>

        <div className="qarrabet-results-columns">
          <section
            className="qarrabet-card qarrabet-contestants-card"
            aria-labelledby="qarrabet-contestants-title"
          >
            <div className="qarrabet-section-head">
              <h3 id="qarrabet-contestants-title">نتائج المتسابقين</h3>
              <span>
                {result.mode === "teams"
                  ? "أقرب تخمين لكل فريق"
                  : result.mode === "coop"
                    ? "أفضل تخمين للمجموعة"
                    : "أقرب تخمين لكل لاعب"}
              </span>
            </div>
            <ol className="qarrabet-contestants-list">
              {result.contestants.map((c: any, index: number) => {
                const info = closenessFor(
                  c.bestProximity ?? 0,
                  c.bestRank === 1,
                );
                const label =
                  c.kind === "team"
                    ? (teamDef(c.key)?.name ?? c.key)
                    : c.kind === "group"
                      ? "الفريق كامل"
                      : name(c.key);
                const memberNames = (c.memberIds || [])
                  .map((id: string) => name(id))
                  .join("، ");
                return (
                  <li
                    key={c.key}
                    className="qarrabet-contestant"
                    data-winner={c.isWinner ? "true" : undefined}
                  >
                    <div className="qarrabet-contestant-head">
                      <span className="qarrabet-pos" aria-hidden="true">
                        {index + 1}
                      </span>
                      <TeamDot color={c.color} />
                      <h4>{label}</h4>
                      {c.isWinner && (
                        <span className="qarrabet-winner-chip">
                          <Trophy size={13} /> الفائز
                        </span>
                      )}
                      {c.kind !== "player" && (
                        <span className="qarrabet-size">
                          {c.memberIds?.length ?? 0} لاعبين
                        </span>
                      )}
                    </div>
                    {c.kind !== "player" && (
                      <p className="qarrabet-members">الأعضاء: {memberNames}</p>
                    )}
                    <div
                      className="qarrabet-closest"
                      data-level={
                        c.closestGuess ? info.level : ("none" as ClosenessLevel)
                      }
                    >
                      <span className="qarrabet-mini-label">أقرب تخمين</span>
                      {c.closestGuess ? (
                        <>
                          <span className="qarrabet-closest-word display">
                            «{c.closestGuess.word}»
                          </span>
                          {c.kind !== "player" && (
                            <span className="qarrabet-closest-author">
                              من {name(c.closestGuess.authorId)}
                            </span>
                          )}
                          <span className="qarrabet-label">
                            <span className="qarrabet-chip-dot" aria-hidden="true" />
                            {info.label}
                          </span>
                        </>
                      ) : (
                        <span className="qarrabet-closest-none">
                          ما فيه تخمين صحيح
                        </span>
                      )}
                    </div>
                    <dl className="qarrabet-metrics">
                      <div>
                        <dt>المرتبة</dt>
                        <dd dir="ltr">
                          {c.bestRank === null
                            ? "—"
                            : `#${c.bestRank} من ${formatCount(result.totalWords)}`}
                        </dd>
                      </div>
                      <div>
                        <dt>القرب</dt>
                        <dd dir="ltr">
                          {c.bestProximity === null
                            ? "—"
                            : `${c.bestProximity}%`}
                        </dd>
                      </div>
                      <div>
                        <dt>ضمن أفضل</dt>
                        <dd dir="ltr">
                          {c.bestTopPercent === null
                            ? "—"
                            : `${c.bestTopPercent}%`}
                        </dd>
                      </div>
                      <div>
                        <dt>عدد التخمينات</dt>
                        <dd>{c.guessCount}</dd>
                      </div>
                      <div>
                        <dt>وقت أفضل تخمين</dt>
                        <dd>
                          {c.timeToBestMs === null
                            ? "—"
                            : formatElapsed(c.timeToBestMs)}
                        </dd>
                      </div>
                    </dl>
                  </li>
                );
              })}
            </ol>
          </section>

          <aside className="qarrabet-results-side">
            <section
              className="qarrabet-card qarrabet-top5-card"
              aria-labelledby="qarrabet-top5-title"
            >
              <div className="qarrabet-section-head">
                <h3 id="qarrabet-top5-title">أقرب 5 كلمات للسرّ</h3>
                <span>اكتشاف بعد الجولة</span>
              </div>
              <ol className="qarrabet-top5-list">
                {(result.topClosest || []).map((item: any) => (
                  <li key={item.rank} data-rank={item.rank}>
                    <span className="qarrabet-top5-rank" dir="ltr">
                      #{item.rank}
                    </span>
                    <span className="qarrabet-top5-word">{item.word}</span>
                    <span className="qarrabet-top5-score display" dir="ltr">
                      {item.proximity}%
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </div>
      </div>
    );
  }

  const showBestCard = !!targetScope;
  const historyAllowed = g.you.participant || (mode === "coop" && history.length > 0);
  const historyTitle =
    mode === "individual"
      ? "تخميناتك"
      : mode === "teams"
        ? "تخمينات الفريق"
        : "تخمينات المجموعة";
  const bestKicker =
    mode === "individual"
      ? "أفضل تخمين لك"
      : mode === "teams"
        ? "أفضل تخمين للفريق"
        : "أفضل تخمين للمجموعة";
  const emptyBest =
    mode === "individual"
      ? "لسا ما خمّنت"
      : mode === "teams"
        ? "الفريق ما خمّن بعد"
        : "ما فيه تخمين بعد";
  const emptyHint =
    mode === "individual"
      ? "ابدأ بأي كلمة عربية — كل تخمين ياخد مرتبة فورية بين كل الكلمات."
      : mode === "teams"
        ? "أي عضو بالفريق يكتب كلمة، والنتيجة تنحسب للفريق كله."
        : "أي واحد فيكم يبدأ، والتخمينات تنعرض للجميع مع أسماء أصحابها.";
  const placeholder =
    mode === "individual"
      ? "اكتب كلمة عربية…"
      : mode === "teams"
        ? "اكتبوا كلمة للفريق…"
        : "اكتبوا كلمة سوا…";

  return (
    <div className="qarrabet">
      <div
        className="qarrabet-status"
        data-urgent={urgent ? "true" : undefined}
      >
        <div className="qarrabet-status-context">
          <span className="pill qarrabet-mode-pill" data-mode={mode}>
            <Target size={14} /> {MODE_INFO[mode].title}
          </span>
          <span className="pill">الجولة {g.roundNumber ?? g.round ?? 1}</span>
          {g.you.role !== "player" && (
            <span className="pill">
              {display ? "شاشة العرض" : "متفرّج"}
            </span>
          )}
          {paused && <span className="pill">موقوف مؤقتاً</span>}
        </div>
        <div
          className="qarrabet-timer"
          role="timer"
          aria-label={
            paused
              ? "الوقت موقوف مؤقتاً"
              : `الوقت المتبقي ${formatClock(remaining)}`
          }
          data-urgent={urgent ? "true" : undefined}
        >
          <Clock size={18} />
          <span className="qarrabet-timer-label">باقي</span>
          <b className="qarrabet-timer-value display" dir="ltr">
            {paused ? "موقوف" : formatClock(remaining)}
          </b>
        </div>
      </div>

      <div className="qarrabet-playing-grid">
        <section className="qarrabet-main" aria-label="منطقة التخمين">
          {showBestCard && targetScope && (
            <article
              className="qarrabet-card qarrabet-best-card"
              data-level={bestInfo?.level ?? "none"}
              data-empty={!best ? "true" : undefined}
            >
              <div className="qarrabet-best-head">
                <div>
                  <p className="qarrabet-best-kicker">
                    {bestKicker}
                    {team && (
                      <span className="qarrabet-team-inline">
                        <TeamDot color={team.color} />
                        {team.name}
                      </span>
                    )}
                  </p>
                  <h2 className="display">
                    {best ? `«${best.word}»` : emptyBest}
                  </h2>
                  {best && mode !== "individual" && (
                    <p className="qarrabet-best-author">
                      صاحبه: {name(best.authorId)}
                    </p>
                  )}
                </div>
                {best && bestInfo ? (
                  <div className="qarrabet-best-readout" dir="ltr">
                    <span className="display">{best.proximity}</span>
                    <span className="display">%</span>
                  </div>
                ) : (
                  <div
                    className="qarrabet-best-readout qarrabet-best-empty"
                    aria-hidden="true"
                  >
                    <span className="display">—</span>
                  </div>
                )}
              </div>
              {best && bestInfo ? (
                <>
                  <ProximityMeter
                    proximity={best.proximity}
                    level={bestInfo.level}
                    label={bestInfo.label}
                  />
                  <div className="qarrabet-best-meta">
                    <span className="qarrabet-rank-chip">
                      <span>المرتبة</span>
                      <b dir="ltr">#{best.rank}</b>
                      <small>من {formatCount(g.totalWords)}</small>
                    </span>
                    <span className="qarrabet-rank-chip">
                      <span>ضمن أفضل</span>
                      <b dir="ltr">{best.topPercent}%</b>
                    </span>
                    <span className="qarrabet-closeness-chip">
                      <span className="qarrabet-chip-dot" aria-hidden="true" />
                      {bestInfo.label}
                    </span>
                  </div>
                  <p className="qarrabet-best-hint">{bestInfo.hint}</p>
                </>
              ) : (
                <p className="qarrabet-best-hint qarrabet-best-hint-empty">
                  {emptyHint}
                </p>
              )}
            </article>
          )}

          {g.you.participant ? (
            <form
              className="qarrabet-guess-form"
              onSubmit={submit}
              noValidate
              aria-busy={submitting}
            >
              <label htmlFor="qarrabet-guess-input">تخمينك</label>
              <div className="qarrabet-guess-controls">
                <input
                  id="qarrabet-guess-input"
                  ref={inputRef}
                  className="qarrabet-guess-input"
                  type="text"
                  value={guessText}
                  onChange={(event) => {
                    setGuessText(event.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={placeholder}
                  dir="rtl"
                  lang="ar"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  enterKeyHint="send"
                  maxLength={64}
                  disabled={submitting || paused}
                  aria-invalid={formError ? true : undefined}
                  aria-describedby={`qarrabet-guess-help${formError ? " qarrabet-guess-error" : ""}`}
                />
                <button
                  type="submit"
                  className="button qarrabet-guess-button"
                  disabled={submitting || locked || paused}
                >
                  {submitting
                    ? "نحسب…"
                    : locked
                      ? `${(lockRemaining / 1000).toFixed(1)} ث`
                      : "خمّن"}
                </button>
              </div>
              <div className="qarrabet-guess-meta">
                <p id="qarrabet-guess-help">
                  {locked
                    ? "خذ نفس — التخمين الجاي بعد لحظات."
                    : "كلمة عربية وحدة · التشكيل و«ال» اختياريان · ثانيتان بين كل تخمين وثاني"}
                </p>
                {formError && (
                  <p
                    id="qarrabet-guess-error"
                    className="qarrabet-error"
                    role="alert"
                  >
                    {formError}
                  </p>
                )}
              </div>
            </form>
          ) : (
            <div className="qarrabet-card qarrabet-spectator-note">
              <h3>
                {display ? "شاشة العرض" : "إنت متفرّج"}
                <Users size={16} />
              </h3>
              <p>
                {mode === "coop"
                  ? "التخمينات المشتركة ظاهرة للجميع. أول ما تنكتب الكلمة السرّية يفوز الفريق كله."
                  : "المراتب وأفضل نتيجة بس بينعرضوا أثناء الجولة. كلمات التخمين بتضل خاصة بأصحابها."}
              </p>
            </div>
          )}

          {showLastStrip && latest && latestInfo && (
            <div
              className="qarrabet-card qarrabet-last-strip"
              data-level={latestInfo.level}
            >
              <div className="qarrabet-last-main">
                <span className="qarrabet-last-kicker">آخر تخمين</span>
                <span className="qarrabet-last-word">«{latest.word}»</span>
                {mode !== "individual" && (
                  <span className="qarrabet-last-author">
                    {name(latest.authorId)}
                  </span>
                )}
              </div>
              <div className="qarrabet-last-side">
                <span className="qarrabet-label">
                  <span className="qarrabet-chip-dot" aria-hidden="true" />
                  {latestInfo.label}
                </span>
                <span dir="ltr">#{latest.rank}</span>
                <span className="display" dir="ltr">
                  {latest.proximity}%
                </span>
              </div>
            </div>
          )}
        </section>

        <aside className="qarrabet-side" aria-label="الترتيب المباشر">
          {mode !== "coop" ? (
            <section
              className="qarrabet-card qarrabet-standings-card"
              aria-labelledby="qarrabet-standings-title"
            >
              <div className="qarrabet-section-head">
                <h3 id="qarrabet-standings-title">أفضل المراتب</h3>
                <span>{mode === "teams" ? "لكل فريق" : "لكل لاعب"}</span>
              </div>
              <ol className="qarrabet-standings-list">
                {sortedStandings.map((s, index) => (
                  <li
                    key={s.key}
                    className="qarrabet-standing-row"
                    data-yours={s.isYours ? "true" : undefined}
                    data-empty={s.bestRank === null ? "true" : undefined}
                  >
                    <span className="qarrabet-pos" aria-hidden="true">
                      {index + 1}
                    </span>
                    <span className="qarrabet-standing-name">
                      <TeamDot color={s.color} />
                      {standingLabel(s, name)}
                      {s.isYours && (
                        <span className="qarrabet-you-chip">
                          {mode === "teams" ? "فريقك" : "أنت"}
                        </span>
                      )}
                      {mode === "teams" &&
                        s.connectedCount < s.memberCount && (
                          <span className="qarrabet-offline">
                            {s.connectedCount}/{s.memberCount} متصل
                          </span>
                        )}
                      {mode === "individual" && s.connectedCount === 0 && (
                        <span className="qarrabet-offline">غير متصل</span>
                      )}
                    </span>
                    <span className="qarrabet-standing-best" dir="ltr">
                      {s.bestRank === null ? "—" : `#${s.bestRank}`}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="qarrabet-standings-note">
                المرتبة الأصغر أقرب للكلمة السرّية · #1 هي الكلمة نفسها.
              </p>
            </section>
          ) : (
            <section
              className="qarrabet-card qarrabet-coop-card"
              aria-label="وضع تعاوني"
            >
              <h3>كلكم مع بعض</h3>
              <p>
                التخمينات مشتركة بين الجميع وأسماء أصحابها ظاهرة. أول ما تنكتب
                الكلمة السرّية، يفوز الفريق كله.
              </p>
              <div className="qarrabet-coop-best">
                <span>أفضل مرتبة للمجموعة</span>
                <b dir="ltr">
                  {sortedStandings[0]?.bestRank === null ||
                  sortedStandings[0]?.bestRank === undefined
                    ? "—"
                    : `#${sortedStandings[0].bestRank}`}
                </b>
              </div>
            </section>
          )}
          <p className="qarrabet-footnote">
            الجولة تنتهي أول ما تنكتب الكلمة السرّية أو لما يخلص الوقت (5:00).
          </p>
        </aside>

        {historyAllowed && (
          <section
            className="qarrabet-card qarrabet-history-card"
            aria-labelledby="qarrabet-history-title"
          >
            <div className="qarrabet-section-head">
              <h3 id="qarrabet-history-title">{historyTitle}</h3>
              <span
                className="qarrabet-history-count"
                aria-label={`${historyTotal} تخمين`}
              >
                {historyTotal > history.length
                  ? `${history.length} / ${historyTotal}`
                  : history.length}
              </span>
            </div>
            {sortedHistory.length === 0 ? (
              <div className="qarrabet-history-empty">
                <p>ما فيه تخمينات بعد.</p>
                <p>
                  {mode === "individual"
                    ? "أول كلمة تكتبها تطلع هنا. التخمينات الثانية تبقى خاصة فيك."
                    : "أول كلمة تنكتب تطلع هنا، والكل يشوف التخمينات مرتبة من الأقرب."}
                </p>
              </div>
            ) : (
              <ul className="qarrabet-guess-list">
                {sortedHistory.map((item) => {
                  const info = closenessFor(item.proximity, item.exact);
                  return (
                    <li
                      key={item.id}
                      className="qarrabet-guess-row"
                      data-level={info.level}
                      data-latest={latest?.id === item.id ? "true" : undefined}
                      data-exact={item.exact ? "true" : undefined}
                    >
                      <span className="qarrabet-guess-rank" dir="ltr">
                        #{item.rank}
                      </span>
                      <div className="qarrabet-guess-body">
                        <div className="qarrabet-guess-top">
                          <span className="qarrabet-guess-word">
                            {item.word}
                          </span>
                          {mode !== "individual" && (
                            <span className="qarrabet-guess-author">
                              {name(item.authorId)}
                            </span>
                          )}
                          <span className="qarrabet-label">
                            <span
                              className="qarrabet-chip-dot"
                              aria-hidden="true"
                            />
                            {info.label}
                          </span>
                          <span
                            className="qarrabet-guess-score display"
                            dir="ltr"
                          >
                            {item.proximity}%
                          </span>
                        </div>
                        <div className="qarrabet-guess-bar" aria-hidden="true">
                          <span
                            style={{ width: `${Math.max(item.proximity, 2)}%` }}
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {historyTotal > history.length && (
              <p className="qarrabet-history-more">
                العمود يعرض آخر {history.length} تخمين من أصل {historyTotal} —
                الأقدم بينحفظ للسيرفر وما بينعرض هون.
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export function qarrabetTeamCounts(players: number): number[] {
  return [2, 3, 4].filter((count) => count <= maxTeamsFor(players));
}
