import { useEffect, useState } from "react";
import { Laugh as LaughIcon, PenLine, Swords, Trophy } from "lucide-react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };

export default function LaughView({ room, act, name }: Props) {
  const g = room.game;
  const id = room.selfId;
  const host = id === room.hostId;
  const playing = room.match.participants.includes(id);
  const [text, setText] = useState("");
  useEffect(() => {
    setText("");
  }, [g.round]);

  const result = g.result;
  const runoff = g.phase === "laughVoteRunoff";
  const percent = (votes: number) => {
    const total = result ? result.counts[result.a] + result.counts[result.b] : 0;
    if (!total) return 0;
    return Math.round((votes / total) * 100);
  };
  const roundPointEntries = Object.entries<number>(g.roundPoints || {}).filter(
    ([, points]) => points > 0,
  );

  return (
    <div className="laugh">
      <div className="question laugh-prompt">
        <span>
          <LaughIcon size={15} /> الجولة {g.round} من {g.rounds}
        </span>
        <h2>{g.prompt}</h2>
      </div>

      {g.phase === "laughWrite" && (
        <>
          {playing && !g.submitted && (
            <form
              className="laugh-write panel"
              onSubmit={(e) => {
                e.preventDefault();
                void act({ type: "answer", text });
              }}
            >
              <label>
                جوابك المضحك
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={120}
                  placeholder="اكتب شي بيضحّك الرفقة…"
                  autoComplete="off"
                />
              </label>
              <Button disabled={!text.trim()} kind="option">
                <PenLine size={17} /> ابعث الجواب
              </Button>
              <small className="muted">
                جوابك سرّي: حدا ما بيشوفه ولا بيعرف إنه إلك لحد الكشف.
              </small>
            </form>
          )}
          {playing && g.submitted && (
            <p className="success laugh-done">
              وصل جوابك! بيضلّ سرّ لحد ما تبلّش المبارزات.
            </p>
          )}
          {!playing && (
            <p className="muted">
              {id
                ? "إنت متفرّج بهالجولة. اللاعبون عم يكتبوا أجوبتهم."
                : "شاشة العرض — اللاعبون عم يكتبوا أجوبة سرّية."}
            </p>
          )}
          <p className="muted laugh-progress">
            وصلوا {g.received} من {g.total} أجوبة
          </p>
        </>
      )}

      {(g.phase === "laughVote" || runoff) && g.matchup && (
        <>
          <div className="laugh-status">
            <span className="pill">
              <Swords size={14} /> مبارزة {g.matchNumber} من {g.matchTotal}
            </span>
            <span className="pill">
              أصوات: {g.votesReceived} / {g.votesTotal}
            </span>
            {runoff && <span className="pill">جولة فاصلة</span>}
          </div>
          {runoff && (
            <p className="notice">
              {g.normalTie &&
              g.normalTie[g.matchup.a] === 0 &&
              g.normalTie[g.matchup.b] === 0
                ? "ما وصّل ولا صوت بالمبارزة الأصلية — جولة فاصلة: أول صوت صحيح بيحسم!"
                : `تعادل ${g.normalTie?.[g.matchup.a] ?? 0} — ${g.normalTie?.[g.matchup.b] ?? 0} بالتصويت — جولة فاصلة: أول صوت صحيح بيحسم المبارزة!`}
            </p>
          )}
          <div className="laugh-duel">
            {[g.matchup.a, g.matchup.b].map((option: any, index: number) => (
              <button
                key={option.id}
                className={`laugh-option ${index === 0 ? "one" : "two"}`}
                disabled={!g.canVote || g.voted}
                onClick={() =>
                  void act({
                    type: "vote",
                    target: option.id,
                    matchupId: g.matchupId,
                  })
                }
              >
                <small>الجواب {index === 0 ? "أ" : "ب"}</small>
                <span>{option.text}</span>
              </button>
            ))}
          </div>
          {g.voted && (
            <p className="success">صوّتك مسجّل. ناطرين باقي المتصلين.</p>
          )}
          {!g.voted && playing && !g.canVote && (
            <p className="notice">
              {room.players.find((p: any) => p.id === id)?.connected === false
                ? "إنترنتك فاصل — لازم ترجع تتصل لتصوّت."
                : "إنت من أصحاب أحد الجوابين بهالمبارزة — استنّى الباقيين يصوّتوا."}
            </p>
          )}
          {!playing && (
            <p className="muted">
              {id
                ? "إنت متفرّج بهالجولة."
                : "شاشة العرض — الرفقة عم تصوّت على الأضحك."}
            </p>
          )}
          <p className="muted laugh-progress">
            تصويت صح للجواب الرابح: +{g.rewards?.vote ?? 1} · فوز بمبارزة: +
            {g.rewards?.win ?? 2} لصاحب الجواب. صاحب الجوابين ما بيصوّت
            بمبارزته.
          </p>
        </>
      )}

      {g.phase === "laughVoteResult" && result && (
        <>
          <div className="answer-reveal laugh-result-title">
            <p>نتيجة المبارزة</p>
            <h2>{result.winnerText}</h2>
            <p>
              {result.noVote
                ? "ما في أصوات — القرعة قدّمت هالجواب بلا نقاط."
                : result.runoff
                  ? "الجولة الفاصلة حسمت المبارزة!"
                  : result.tie
                    ? "تعادل بالأصوات — القرعة اختارت هالجواب!"
                    : "هالجواب كسب المبارزة!"}
            </p>
          </div>
          <div className="laugh-result-bars">
            {[
              { id: result.a, text: result.textA },
              { id: result.b, text: result.textB },
            ].map((option) => {
              const votes = result.counts[option.id] || 0;
              const pct = percent(votes);
              const won = option.id === result.winner;
              return (
                <div
                  key={option.id}
                  className={`laugh-bar ${won ? "won" : ""}`}
                >
                  <div className="laugh-bar-text">
                    <span>{option.text}</span>
                    {won && <b>الكسبان</b>}
                  </div>
                  <div className="laugh-bar-track" dir="ltr">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                  <small>
                    {votes} صوت · {pct}%
                  </small>
                </div>
              );
            })}
          </div>
          <div className="notice laugh-result-rewards">
            {result.noVote ? (
              <p>ما في نقاط بهالمبارزة لأنها انحسمت بلا أصوات.</p>
            ) : (
              <>
                <p>
                  فوز المبارزة: +{result.winRewardPoints} لصاحب الجواب الرابح.
                </p>
                <p>
                  {result.voteRewards.length
                    ? `تصويت صح: +${result.voteRewardPoints} لـ ${result.voteRewards
                        .map((pid: string) => name(pid))
                        .join("، ")}`
                    : "ما في تصويت صح بهالمبارزة."}
                </p>
              </>
            )}
            <small className="muted">
              النقاط بتنضاف لنتيجة الجولة وقت الكشف — الأجوبة بتضلّ سرّية.
            </small>
          </div>
          <p className="muted laugh-progress">
            أصوات محسوبة: {result.votesCast} من {result.connectedEligible}{" "}
            متصل
          </p>
          {host ? (
            <Button onClick={() => void act({ type: "next" })}>كمّل</Button>
          ) : (
            <p className="muted">
              ناطرين المضيف يكمّل، أو بيكمّل لحاله بعد ثواني.
            </p>
          )}
        </>
      )}

      {g.phase === "laughRoundReveal" && (
        <>
          {g.champion ? (
            <div className="answer-reveal">
              <p>الأضحك هالجولة</p>
              <h2>{g.champion.text}</h2>
              <p>
                قال: <b>{name(g.champion.author)}</b>
              </p>
            </div>
          ) : (
            <div className="answer-reveal">
              <p>نتيجة الجولة</p>
              <h2>ما في أجوبة هالجولة</h2>
              <p>ما وصل ولا جواب قبل ما يخلص الوقت.</p>
            </div>
          )}
          {g.byeAwards && g.byeAwards.length > 0 && (
            <div className="notice laugh-byes">
              <h3>تأهّل مباشر (Bye)</h3>
              {g.byeAwards.map((b: any) => (
                <p key={b.answerId}>
                  {name(b.author)} تأهّل مباشرة وربح +{b.points} بدون مبارزة.
                </p>
              ))}
            </div>
          )}
          {g.answers.length > 0 && (
            <div className="laugh-answer-list panel">
              <h3>
                <Trophy size={15} /> كل الأجوبة
              </h3>
              {g.answers.map((a: any) => (
                <div
                  key={a.id}
                  className={`laugh-answer-row ${a.id === g.championId ? "champion" : ""}`}
                >
                  <span>{a.text}</span>
                  <small>{name(a.author)}</small>
                </div>
              ))}
            </div>
          )}
          {roundPointEntries.length > 0 && (
            <div className="laugh-answer-list panel">
              <h3>نقاط هالجولة</h3>
              {roundPointEntries.map(([pid, points]) => (
                <div className="laugh-answer-row" key={pid}>
                  <span>{name(pid)}</span>
                  <small>+{points}</small>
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

      {g.phase === "tie" && (
        <>
          <ScoreList scores={g.scores} name={name} />
          <p className="muted">تعادل بالنقاط — المضيف بيحسم الفايز من تحت.</p>
        </>
      )}
    </div>
  );
}
