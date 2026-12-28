import { useState } from "react";
import { Button, roleNames } from "../common";
import type { Send } from "../net";
type Props = { room: any; act: Send; name: (id: string) => string };
export function MafiaView({ room, act, name }: Props) {
  const g = room.game,
    id = room.selfId,
    judge = id === room.match.judge;
  const [kill, setKill] = useState(""),
    [save, setSave] = useState(""),
    [shot, setShot] = useState(""),
    [mayorTarget, setMayorTarget] = useState(""),
    [useMayor, setUseMayor] = useState(false);
  const select = (
    value: string,
    change: (v: string) => void,
    ids: string[],
    label: string,
  ) => (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        <option value="">اختار / بلا اختيار</option>
        {ids.map((p) => (
          <option key={p} value={p}>
            {name(p)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      {g.role && (
        <details className="secret">
          <summary>اكشف دوري لحالي</summary>
          <h2>{roleNames[g.role]}</h2>
          {g.killer && <p>إنت صاحب قرار القتل الحالي.</p>}
        </details>
      )}
      {g.announcements.map((a: any, i: number) => (
        <div className="notice" key={i}>
          {a.player
            ? `${name(a.player)} — ${a.text} — ${roleNames[a.role]}`
            : a.text}
        </div>
      ))}
      {g.phase === "intro" && (
        <div className="question">
          <h2>ليلة التعارف</h2>
          <p>
            الحكم بيعرّف المافيا على بعض والعرّاب على دوره. ما في قتل أو إنقاذ أو
            طلقة.
          </p>
        </div>
      )}
      <div className="alive-list">
        <h3>الأحياء</h3>
        {g.alive.map((p: string) => (
          <span className="pill" key={p}>
            {name(p)}
          </span>
        ))}
      </div>
      {judge && g.roles && (
        <details className="private-panel">
          <summary>لوحة الأدوار — للحكم بس</summary>
          {Object.entries<any>(g.roles).map(([p, r]) => (
            <p key={p}>
              {name(p)} — {roleNames[r.role]}{" "}
              {r.killer ? "(القاتل الحالي)" : ""} {!r.alive ? "(ميت)" : ""}
            </p>
          ))}
        </details>
      )}
      {judge && (
        <div className="judge-controls">
          {["intro", "nightResult"].includes(g.phase) && (
            <Button onClick={() => void act({ type: "day" })}>
              طلع النهار
            </Button>
          )}
          {g.phase === "day" && (
            <Button onClick={() => void act({ type: "openVote" })}>
              افتح التصويت العلني
            </Button>
          )}
          {g.phase === "vote" && (
            <>
              <p>عدّ صوت واحد لكل لاعب حي قدام الكل.</p>
              {g.candidates.map((p: string) => (
                <div className="vote-counter" key={p}>
                  <span>{name(p)}</span>
                  <Button
                    kind="secondary"
                    onClick={() =>
                      void act({ type: "count", target: p, delta: -1 })
                    }
                  >
                    −
                  </Button>
                  <b>{g.votes[p]}</b>
                  <Button
                    kind="secondary"
                    onClick={() =>
                      void act({ type: "count", target: p, delta: 1 })
                    }
                  >
                    +
                  </Button>
                </div>
              ))}
              <p>
                المجموع:{" "}
                {Object.values<number>(g.votes).reduce((a, b) => a + b, 0)} /{" "}
                {g.alive.length}
              </p>
              {!g.mayorUsed && (
                <>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={useMayor}
                      onChange={(e) => setUseMayor(e.target.checked)}
                    />
                    العمدة كشف عن حاله — قوّة 3 أصوات مرة واحدة
                  </label>
                  {useMayor &&
                    select(
                      mayorTarget,
                      setMayorTarget,
                      g.candidates,
                      "لمَن صوّت العمدة بصوته العادي؟",
                    )}
                </>
              )}
              <div className="actions">
                <Button
                  onClick={() =>
                    void act({
                      type: "tally",
                      useMayor: useMayor && !g.mayorUsed,
                      target: mayorTarget,
                    })
                  }
                >
                  احسب النتيجة
                </Button>
                <Button
                  kind="secondary"
                  onClick={() => void act({ type: "clear" })}
                >
                  صفّر العدّ
                </Button>
              </div>
            </>
          )}
          {g.phase === "voteResult" && (
            <>
              {g.leaders.length > 1 ? (
                <>
                  <p>تعادل بين {g.leaders.map(name).join("، ")}</p>
                  <div className="actions">
                    <Button onClick={() => void act({ type: "revote" })}>
                      إعادة التصويت بين المتعادلين
                    </Button>
                    <Button
                      kind="secondary"
                      onClick={() => void act({ type: "skip" })}
                    >
                      تخطّي الإقصاء
                    </Button>
                  </div>
                </>
              ) : (
                <Button
                  kind="danger"
                  onClick={() => void act({ type: "eliminate" })}
                >
                  إقصاء {name(g.leaders[0])} وكشف الدور
                </Button>
              )}
            </>
          )}
          {g.phase === "eliminated" && (
            <Button onClick={() => void act({ type: "night" })}>
              الليل التالي
            </Button>
          )}
          {g.phase === "night" && (
            <div className="private-panel">
              <h3>اختيارات الليل — الحكم بيسجّل إشارات اللاعبين</h3>
              {select(
                kill,
                setKill,
                g.alive.filter((p: string) => g.roles[p].team !== "mafia"),
                "ضحية المافيا",
              )}
              {g.alive.some((p: string) => g.roles[p].role === "doctor") &&
                select(save, setSave, g.alive, "الدكتور بينقذ")}
              {g.shotsLeft > 0 &&
                g.alive.some((p: string) => g.roles[p].role === "vigilante") &&
                select(
                  shot,
                  setShot,
                  g.alive.filter(
                    (p: string) => g.roles[p].role !== "vigilante",
                  ),
                  "القنّاص — طلقة اختيارية واحدة",
                )}
              <Button
                onClick={() =>
                  void act({
                    type: "resolveNight",
                    kill: kill || null,
                    save: save || null,
                    shot: shot || null,
                  })
                }
              >
                احسب نتيجة الليل
              </Button>
            </div>
          )}
          {g.phase === "reveal" && (
            <Button onClick={() => void act({ type: "finish" })}>
              ثبّت فوز {g.winningTeam === "mafia" ? "المافيا" : "المواطنين"}
            </Button>
          )}
        </div>
      )}
      {g.phase === "voteResult" && (
        <div className="score-list">
          {Object.entries<number>(g.counts).map(([p, count]) => (
            <div key={p}>
              <span>{name(p)}</span>
              <b>{count}</b>
            </div>
          ))}
        </div>
      )}
      {g.mayorRevealed && (
        <p className="gold">العمدة كشف عن حاله: {name(g.mayorRevealed)}</p>
      )}
      {!judge && g.phase === "night" && (
        <div className="waiting">
          <h2>الكل يسكّر عيونه</h2>
          <p>الحكم عم يدير الليل.</p>
        </div>
      )}
      {g.phase === "vote" && !judge && (
        <>
          <p>التصويت علني والحكم بيعدّ الأصوات.</p>
          {Object.entries<number>(g.votes).map(([p, n]) => (
            <div className="result-line" key={p}>
              <span>{name(p)}</span>
              <b>{n}</b>
            </div>
          ))}
        </>
      )}
      {g.phase === "reveal" && (
        <h2 className="gold">
          ربحوا {g.winningTeam === "mafia" ? "المافيا" : "المواطنين"}!
        </h2>
      )}
    </>
  );
}
function BidControls({ g, act }: { g: any; act: Send }) {
  const min = g.bid + 1,
    max = g.openEnded ? 999 : g.answerCount;
  const [raw, setRaw] = useState(min <= max ? String(min) : "");
  const amount = Number(raw);
  const valid = /^\d{1,3}$/.test(raw) && amount >= min && amount <= max;
  return (
    <div>
      {min > max ? (
        <p>وصلنا لأعلى عرض. مرّر لبلّش وقت الجواب.</p>
      ) : (
        <>
          <label htmlFor="auction-count">
            عدد الأجوبة · من {min} لـ {max}
          </label>
          <div className="bid-input" dir="ltr">
            <Button
              kind="secondary"
              disabled={!valid || amount <= min}
              onClick={() => setRaw(String(amount - 1))}
            >
              −
            </Button>
            <input
              id="auction-count"
              aria-label="عدد الأجوبة"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={raw}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) =>
                setRaw(
                  e.target.value
                    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
                    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
                    .trim(),
                )
              }
            />
            <Button
              kind="secondary"
              disabled={valid && amount >= max}
              onClick={() => setRaw(String(valid ? amount + 1 : min))}
            >
              +
            </Button>
          </div>
          {raw && !valid && (
            <p role="alert">
              اختار عدد صحيح بين {min} و{max}.
            </p>
          )}
        </>
      )}
      <div className="actions">
        <Button
          disabled={!valid}
          onClick={() => void act({ type: "bid", amount })}
        >
          زايد
        </Button>
        <Button
          disabled={!g.bid}
          kind="secondary"
          onClick={() => void act({ type: "pass" })}
        >
          مرّر
        </Button>
      </div>
    </div>
  );
}
export function ThirtyView({ room, act, name }: Props) {
  const g = room.game,
    id = room.selfId,
    judge = id === room.match.judge,
    team = g.teams.findIndex((members: string[]) => members.includes(id));
  const teamName = (i: number) => g.teams[i].map(name).join(" و ");
  const [scoreA, setScoreA] = useState(0),
    [scoreB, setScoreB] = useState(0);
  return (
    <>
      <div className="team-scores">
        {g.teams.map((_: string[], i: number) => (
          <div key={i}>
            <span>{teamName(i)}</span>
            <strong>{g.teamScores[i]}</strong>
            <small>الفريق {i + 1}</small>
          </div>
        ))}
      </div>
      <div className="question">
        <span>
          {
            ["ماذا تعرف؟", "المزاد", "الجرس", "التعويض", "السؤال الذهبي"][
              g.stage
            ]
          }{" "}
          — {g.index + 1}
        </span>
        {g.question ? (
          <h2>{g.question}</h2>
        ) : (
          <h2>
            {[2, 4].includes(g.stage)
              ? "إسمع السؤال من الحكم"
              : "جاهزين للتحدّي؟"}
          </h2>
        )}
        {g.currentTeam !== null && g.currentTeam !== undefined && (
          <p>الدور لـ {teamName(g.currentTeam)}</p>
        )}
      </div>
      {g.answer && (
        <div className="private-panel">
          <small>
            جواب الحكم{" "}
            {g.openEnded ? "— هيدي أمثلة. فيك تقبل غيرها إذا صحيحة." : ""}
          </small>
          {Array.isArray(g.answer) ? (
            g.answer.map((a: string, i: number) => (
              <p key={i}>
                {i + 1}. {a}
              </p>
            ))
          ) : (
            <h3>{g.answer}</h3>
          )}
        </div>
      )}
      {[2, 4].includes(g.stage) && team >= 0 && (
        <Button
          className="buzz"
          disabled={g.phase !== "buzzerReady"}
          onClick={() => void act({ type: "buzz" })}
        >
          إكبس الجرس
          <small>
            {g.buzzTeam === team ? "الفرصة لفريقك!" : "السؤال عند الحكم"}
          </small>
        </Button>
      )}
      {g.buzzTeam !== null && g.buzzTeam !== undefined && (
        <div className="notice">
          فرصة {teamName(g.buzzTeam)}{" "}
          {g.steal ? "— الفريق التاني جرّب وغلط" : ""}
        </div>
      )}
      {g.phase === "auctionBid" && (
        <>
          <p>
            أعلى عرض: {g.bid || "ما في بعد"}{" "}
            {g.bidTeam !== null ? `لـ ${teamName(g.bidTeam)}` : ""}
          </p>
          <p>
            دور {teamName(g.bidTurn)} —{" "}
            {g.openEnded
              ? "مزاد مفتوح؛ الأمثلة مش حد أقصى"
              : `الحد ${g.answerCount} إجابات`}
          </p>
          {(team === g.bidTurn || judge) && (
            <BidControls key={room.key} g={g} act={act} />
          )}
        </>
      )}
      {g.phase === "auctionAnswer" && (
        <h3>
          {teamName(g.bidTeam)} لازم يعطي {g.bid} أجوبة مختلفة وصحيحة.
        </h3>
      )}
      {judge && (
        <div className="judge-controls">
          <h3>لوحة الحكم</h3>
          {g.phase === "pick" && (
            <Button onClick={() => void act({ type: "draw" })}>
              اسحب سؤال
            </Button>
          )}
          {!["pick", "result"].includes(g.phase) && (
            <>
              <div className="actions">
                <Button
                  kind="secondary"
                  onClick={() => void act({ type: "reveal" })}
                >
                  اكشف الجواب إلي
                </Button>
                <Button
                  kind="secondary"
                  onClick={() => void act({ type: "skipQuestion" })}
                >
                  غيّر السؤال بلا نقاط
                </Button>
              </div>
              {g.phase !== "auctionBid" && (
                <>
                  <div className="actions">
                    <Button onClick={() => void act({ type: "timer" })}>
                      {g.deadline ? "وقّف الوقت" : "شغّل الوقت"}
                    </Button>
                    <Button
                      kind="secondary"
                      onClick={() => void act({ type: "resetTimer" })}
                    >
                      إعادة الوقت
                    </Button>
                  </div>
                  {!g.deadline && (
                    <p className="muted">
                      الوقت: {Math.ceil(g.timerLeft)} ثانية — الحكم بيقرّر نتيجة
                      الجواب الشفهي.
                    </p>
                  )}
                </>
              )}
              {[
                "question",
                "comebackSteal",
                "buzzerJudge",
                "auctionAnswer",
              ].includes(g.phase) && (
                <div className="actions">
                  <Button
                    kind="good"
                    onClick={() => void act({ type: "judge", correct: true })}
                  >
                    {g.stage === 4 ? "صح — يفوز" : "إجابة صحيحة"}
                  </Button>
                  <Button
                    kind="danger"
                    onClick={() => void act({ type: "judge", correct: false })}
                  >
                    إجابة غلط
                  </Button>
                </div>
              )}
            </>
          )}
          {g.phase === "result" && (
            <Button onClick={() => void act({ type: "finish" })}>
              ثبّت فوز {teamName(g.winningTeam)}
            </Button>
          )}
          <Button
            kind="quiet"
            disabled={!g.canUndo}
            onClick={() => {
              if (confirm("نرجّع آخر نتيجة وسؤال؟")) void act({ type: "undo" });
            }}
          >
            تراجع عن آخر نتيجة
          </Button>
          <details>
            <summary>تصحيح النقاط يدويّاً</summary>
            <label>
              الأول
              <input
                type="number"
                min="0"
                max="99999"
                value={scoreA}
                onChange={(e) => setScoreA(+e.target.value)}
              />
            </label>
            <label>
              الثاني
              <input
                type="number"
                min="0"
                max="99999"
                value={scoreB}
                onChange={(e) => setScoreB(+e.target.value)}
              />
            </label>
            <Button
              onClick={() =>
                void act({ type: "editScores", scores: [scoreA, scoreB] })
              }
            >
              اعتمد التصحيح
            </Button>
          </details>
        </div>
      )}
      {g.log.length > 0 && (
        <details>
          <summary>سجل النتائج</summary>
          {g.log.map((l: any, i: number) => (
            <p key={i}>
              {["ماذا تعرف؟", "المزاد", "الجرس", "التعويض", "الذهبي"][l.stage]}:{" "}
              {l.team !== null ? teamName(l.team) : "بلا نقاط"} +{l.delta}
            </p>
          ))}
        </details>
      )}
    </>
  );
}
