import { useEffect, useState } from "react";
import {
  Check,
  ClipboardList,
  Eye,
  EyeOff,
  Lock,
  ShieldAlert,
  Target,
  Trophy,
} from "lucide-react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };

export default function MissionView({ room, act, name }: Props) {
  const g = room.game;
  const host = room.selfId === room.hostId;
  const id = room.selfId;
  const [missionVisible, setMissionVisible] = useState(false);
  useEffect(() => {
    setMissionVisible(false);
  }, [g.round, g.phase]);
  const openPct =
    g.phase === "missionPlay" && g.total
      ? Math.round(((g.claimsCount || 0) / g.total) * 100)
      : 0;
  const statusLabel: Record<string, string> = {
    accepted: "مقبولة +١",
    rejected: "مرفوضة",
    unclaimed: "ما ادّعى",
  };
  const statusClass: Record<string, string> = {
    accepted: "done",
    rejected: "missed",
    unclaimed: "missed",
  };
  const acceptedCount =
    g.phase === "missionReveal"
      ? (g.missions || []).filter((m: any) => m.accepted).length
      : 0;
  const roundPointEntries = Object.entries<number>(g.roundPoints || {}).filter(
    ([, points]) => points > 0,
  );

  return (
    <div className="mission">
      <div className="mission-status">
        <span className="pill">
          <Target size={14} /> الجولة {g.round} من {g.rounds}
        </span>
        <span className="pill">
          <Lock size={13} /> مهمّات سرّية
        </span>
      </div>

      {g.phase === "missionPlay" && (
        <>
          {g.mission && id && (
            <div className="mission-secret panel">
              <div className="mission-art" aria-hidden="true">
                <img src="/art/mission.webp" alt="" width="96" height="96" />
              </div>
              <span className="pill">
                <Lock size={13} /> إنت بس شايفها
              </span>
              {!missionVisible ? (
                <>
                  <p>مهمّتك السرّية مخفية</p>
                  <Button
                    kind="secondary"
                    onClick={() => setMissionVisible(true)}
                  >
                    <Eye size={17} /> اكشف مهمّتي
                  </Button>
                  <small className="muted">
                    تأكّد إنه حدا ما عم يشوف شاشتك قبل ما تكشفها.
                  </small>
                </>
              ) : (
                <>
                  <p>مهمّتك السرّية</p>
                  <h2>{g.mission.text}</h2>
                  <Button
                    kind="secondary"
                    onClick={() => setMissionVisible(false)}
                  >
                    <EyeOff size={17} /> خبّي المهمّة
                  </Button>
                  <small className="muted">
                    نفّذ مهمّتك بهدوء، واضغط «ادّعي الإنجاز» لمّا تخلص. مهمّتك
                    بتنعرض بس وقت مراجعة ادّعائك.
                  </small>
                </>
              )}
            </div>
          )}

          {g.mission && id && !g.claimed && (
            <div className="mission-actions panel">
              <p>
                <b>قد ما تقدر نفّذها بسرّية.</b> لمّا تحسّ إنك خلّصتها، قدّم
                ادّعاء إنجاز — الرفقة بعدين بتأكّد أو تتحدّى الادّعاء.
              </p>
              <Button
                kind="option"
                disabled={!g.canClaim}
                onClick={() => void act({ type: "claim" })}
              >
                <Check size={18} /> ادّعي الإنجاز
              </Button>
              <small className="muted">
                ما بتقدر تأكّد ادّعاءك بنفسك؛ لازم أغلبية الرفقة تأكّده.
              </small>
            </div>
          )}

          {g.mission && id && g.claimed && (
            <p className="success mission-done">
              <Check size={18} /> وصل ادّعاؤك! مهمّتك رح تنعرض على الرفقة
              للتصديق أو التحدّي بعدين.
            </p>
          )}

          {!g.mission && id && (
            <p className="muted">
              إنت متفرّج بهالجولة. اللاعبون عم ينفّذوا مهمّاتهم السرّية بهدوء.
            </p>
          )}

          {!id && (
            <div className="mission-display panel">
              <div className="mission-art" aria-hidden="true">
                <img src="/art/mission.webp" alt="" width="110" height="110" />
              </div>
              <h2>كل لاعب عنده مهمّة سرّية!</h2>
              <p>
                المهمّات مخفية على التلفونات. راقبوا حركات الرفقة… لمّا يخلص
                الوقت بتنكشف الادّعاءات وتصوّتوا عليها.
              </p>
            </div>
          )}

          <div className="mission-progress panel">
            <div className="mission-progress-head">
              <span>
                <ClipboardList size={15} /> ادّعوا الإنجاز: {g.claimsCount} من{" "}
                {g.total}
              </span>
              <b>{openPct}%</b>
            </div>
            <div className="mission-progress-track" dir="ltr">
              <i style={{ width: `${openPct}%` }} />
            </div>
            <small className="muted">
              لمّا يقدّم الكل ادّعاءه بتنتهي جولة المهمّات فوراً، وإلا بتنتهي
              لمّا يخلص الوقت. النقاط بتنضاف بس للادّعاءات المقبولة.
            </small>
          </div>

          <div className="mission-tips">
            <p>
              <strong>تذكير:</strong> لفّوا على بعض، احكوا واعملوا أشياء
              طبيعية. كل ادّعاء إنجاز بينعرض على الرفقة: أكّدوه إذا المهمّة
              انعملت فعلاً، أو تحدّوه إذا ما انعملت. صاحب الادّعاء ما بيصوّت
              على ادّعائه.
            </p>
          </div>
        </>
      )}

      {g.phase === "missionReview" && g.review && (
        <div className="mission-review panel">
          <span className="pill">
            <ShieldAlert size={14} /> مراجعة ادّعاء
          </span>
          <p>ادّعى {name(g.review.claimant)} إنه خلّص هالمهمّة:</p>
          <h2>{g.review.mission}</h2>
          {g.isClaimant ? (
            <p className="notice">
              إنت صاحب الادّعاء — ما بتقدر تأكّد على نفسك. الرفقة بتصوّت.
            </p>
          ) : g.canVote ? (
            <>
              <p>
                <b>شو رأيك؟</b> أكّد إذا المهمّة انعملت، أو تحدَّ الادّعاء إذا
                ما اقتنعت.
              </p>
              <div className="mission-review-actions">
                <Button
                  kind="option"
                  onClick={() =>
                    void act({
                      type: "reviewVote",
                      vote: "confirm",
                      reviewId: g.reviewId,
                    })
                  }
                >
                  <Check size={18} /> أكّد الإنجاز
                </Button>
                <Button
                  kind="secondary"
                  onClick={() =>
                    void act({
                      type: "reviewVote",
                      vote: "challenge",
                      reviewId: g.reviewId,
                    })
                  }
                >
                  <ShieldAlert size={18} /> تحدَّ الإنجاز
                </Button>
              </div>
            </>
          ) : g.voted ? (
            <p className="success">
              صوّتك مسجّل. ناطرين باقي الرفقة المتصلة.
            </p>
          ) : (
            <p className="notice">
              إنترنتك فاصل — لازم ترجع تتصل تصوّت على الادّعاء.
            </p>
          )}
          <p className="muted">
            أصوات: {g.votesReceived} / {g.connectedEligible} · لازم أغلبية كل
            الرفقة (غير صاحب الادّعاء) لتأكيد الإنجاز. الأصوات الفردية ما
            بتنعرض.
          </p>
        </div>
      )}

      {g.phase === "missionReviewResult" && g.reviewResult && (
        <>
          <div className="answer-reveal mission-review-result">
            <p>نتيجة ادّعاء {name(g.reviewResult.claimant)}</p>
            <h2>
              {g.reviewResult.accepted
                ? "الإنجاز انقبل! +١"
                : "الادّعاء انرفض — بلا نقاط"}
            </h2>
            <p>{g.reviewResult.mission}</p>
            <p>
              تأكيد: {g.reviewResult.confirmCount} · تحدّي:{" "}
              {g.reviewResult.challengeCount} · أصوات محسوبة:{" "}
              {g.reviewResult.votesCast} من {g.reviewResult.connectedEligible}{" "}
              متصل
            </p>
            <p>
              {g.reviewResult.accepted
                ? `${name(g.reviewResult.claimant)} أخد +١ نقطة.`
                : "ما انضافت نقاط لهالادّعاء."}
            </p>
          </div>
          {host ? (
            <Button onClick={() => void act({ type: "next" })}>كمّل</Button>
          ) : (
            <p className="muted">
              ناطرين المضيف يكمّل، أو بيكمّل لحاله بعد ثواني.
            </p>
          )}
        </>
      )}

      {g.phase === "missionReveal" && (
        <>
          <div className="answer-reveal">
            <p>خلص وقت المهمّات</p>
            <h2>
              {acceptedCount === 0
                ? "ما في مهمّات مقبولة هالجولة"
                : "شوفوا مين خلّص مهمّته!"}
            </h2>
            <p>
              {acceptedCount === 0
                ? "ولا ادّعاء إنجاز انقبل — ما في نقاط هالجولة."
                : "المهمّات صارت علنية — كل ادّعاء مقبول أعطى صاحبه نقطة."}
            </p>
          </div>

          <div className="mission-reveal-list panel">
            <h3>
              <Trophy size={15} /> المهمّات السرّية
            </h3>
            {g.missions.map((m: any) => (
              <div
                key={m.player}
                className={`mission-row ${statusClass[m.status] || "missed"} ${m.player === id ? "own" : ""}`}
              >
                <div className="mission-row-head">
                  <b>{name(m.player)}</b>
                  <span
                    className={`mission-badge ${statusClass[m.status] || "missed"}`}
                  >
                    {statusLabel[m.status] || statusLabel.unclaimed}
                  </span>
                </div>
                <p>{m.text}</p>
              </div>
            ))}
          </div>

          {roundPointEntries.length > 0 && (
            <div className="mission-reveal-list panel">
              <h3>نقاط هالجولة</h3>
              {roundPointEntries.map(([pid, points]) => (
                <div className="mission-row done" key={pid}>
                  <div className="mission-row-head">
                    <b>{name(pid)}</b>
                    <span className="mission-badge done">+{points}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <ScoreList scores={g.scores} name={name} />
          {host ? (
            <Button onClick={() => void act({ type: "next" })}>
              {g.round >= g.rounds ? "اعلن النتيجة" : "الجولة الجاية"}
            </Button>
          ) : (
            <p className="muted">ناطرين المضيف يكمل.</p>
          )}
        </>
      )}
    </div>
  );
}
