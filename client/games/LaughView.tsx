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
  const percent = (votes: number) => {
    const total = result ? result.counts[result.a] + result.counts[result.b] : 0;
    if (!total) return 0;
    return Math.round((votes / total) * 100);
  };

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

      {g.phase === "laughVote" && g.matchup && (
        <>
          <div className="laugh-status">
            <span className="pill">
              <Swords size={14} /> مبارزة {g.matchNumber} من {g.matchTotal}
            </span>
            <span className="pill">
              أصوات: {g.votesReceived} / {g.votesTotal}
            </span>
          </div>
          <div className="laugh-duel">
            {[g.matchup.a, g.matchup.b].map((option: any, index: number) => (
              <button
                key={option.id}
                className={`laugh-option ${index === 0 ? "one" : "two"}`}
                disabled={!g.canVote || g.voted}
                onClick={() => void act({ type: "vote", target: option.id })}
              >
                <small>الجواب {index === 0 ? "أ" : "ب"}</small>
                <span>{option.text}</span>
              </button>
            ))}
          </div>
          {g.voted && (
            <p className="success">صوّتك مسجّل. ناطرين باقي الرفقة.</p>
          )}
          {!g.voted && playing && !g.canVote && (
            <p className="notice">
              إنت من أصحاب أحد الجوابين بهالمبارزة — استنّى الباقيين يصوّتوا.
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
            اختاروا الجواب الأضحك. صاحب الجوابين ما بيصوّت بمبارزته.
          </p>
        </>
      )}

      {g.phase === "laughVoteResult" && result && (
        <>
          <div className="answer-reveal laugh-result-title">
            <p>نتيجة المبارزة</p>
            <h2>{result.winnerText}</h2>
            <p>
              {result.tie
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
          <p className="muted laugh-progress">
            أصوات محسوبة: {result.votesCast} من {result.eligible}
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
                قال: <b>{name(g.champion.author)}</b> · +١ نقطة
              </p>
            </div>
          ) : (
            <div className="answer-reveal">
              <p>نتيجة الجولة</p>
              <h2>{g.roundPoints > 0 ? "جواب وحيد خد النقطة!" : "ما في أجوبة هالجولة"}</h2>
              <p>
                {g.roundPoints > 0
                  ? "جواب واحد بس وصل، فخد صاحبه النقطة."
                  : "ما وصل ولا جواب قبل ما يخلص الوقت."}
              </p>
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
