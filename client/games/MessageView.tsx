import { useEffect, useState } from "react";
import { KeyRound, Lock, Mail, ShieldAlert, Trophy } from "lucide-react";
import { Button } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };

const roleLabel: Record<string, string> = {
  sender: "المرسل",
  receiver: "فكّ الترميز",
  interceptor: "اعتراض",
  spectator: "شاشة العرض",
};

export default function MessageView({ room, act, name }: Props) {
  const g = room.game;
  const host = room.selfId === room.hostId;
  const [clueText, setClueText] = useState("");
  const [guessText, setGuessText] = useState("");
  useEffect(() => {
    setClueText("");
    setGuessText("");
  }, [g.round]);

  const active = Number(g.activeTeam);
  const teamName = (i: number) => `فريق ${i + 1}`;

  return (
    <div className="message">
      <div className="message-status">
        <span className="pill">
          <Mail size={14} /> الجولة {g.round} من {g.rounds}
        </span>
        <span className="pill">{teamName(active)} عم يبثّ</span>
        <span className="pill">دورك: {roleLabel[g.role] || g.role}</span>
      </div>

      <div className="message-teams">
        {g.teams.map((team: string[], i: number) => (
          <div
            key={i}
            className={`message-team ${i === active ? "active" : ""} ${i === g.winnerTeam ? "winner" : ""}`}
          >
            <div className="message-team-head">
              <b>{teamName(i)}</b>
              <strong>{g.teamScores[i]}</strong>
            </div>
            <div className="message-team-members">
              {team.map((p: string) => (
                <span
                  key={p}
                  className={`message-member ${p === g.sender ? "sender" : ""}`}
                >
                  {name(p)}
                  {p === g.sender && <small>المرسل</small>}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {g.phase === "msgClue" && (
        <>
          {g.role === "sender" && (
            <>
              <div className="message-secret panel">
                <span className="pill">
                  <Lock size={14} /> سرّي — إنت بس شايفها
                </span>
                <p>الكلمة السرّية</p>
                <h2>{g.keyword}</h2>
                <small className="muted">
                  اكتب تلميح من كلمة أو كلمتين يوصل رفقتك للكلمة، بدون ما
                  تحتوي التلميح على الكلمة نفسها أو جزء منها.
                </small>
              </div>
              <form
                className="message-form panel"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act({ type: "clue", text: clueText });
                }}
              >
                <label>
                  تلميحك
                  <input
                    value={clueText}
                    onChange={(e) => setClueText(e.target.value)}
                    maxLength={40}
                    placeholder="كلمة أو كلمتين بس…"
                    autoComplete="off"
                  />
                </label>
                <Button disabled={clueText.trim().length < 2} kind="option">
                  ابعث التلميح
                </Button>
                <small className="muted">
                  كلمة أو كلمتين كحد أقصى. ما بتقدر تقول الكلمة السرّية أو جزء
                  منها.
                </small>
              </form>
            </>
          )}
          {g.role === "receiver" && (
            <div className="question">
              <span>
                <Mail size={14} /> فريق {active + 1} عم يبثّ
              </span>
              <h2>{name(g.sender)} عم يجهّز التلميح</h2>
              <p>
                إنت من فريق البثّ. استنّى التلميح، وبعدها خمّن الكلمة السرّية
                قبل فريق الاعتراض — فكّ الترميز بيعطي فريقك نقطتين!
              </p>
            </div>
          )}
          {g.role === "interceptor" && (
            <div className="question">
              <span>
                <ShieldAlert size={14} /> فريق {active + 1} عم يبثّ
              </span>
              <h2>راقب… الرسالة جاية</h2>
              <p>
                إنت من فريق الاعتراض. أول ما يوصل التلميح، عندك محاولة وحدة
                تعترض فيها الكلمة السرّية — إذا عرفتها، فريقك بياخد ٣ نقاط!
              </p>
            </div>
          )}
          {!room.selfId && (
            <p className="muted">
              شاشة العرض — المرسل عم يكتب تلميح سرّي لكلمة مخفية.
            </p>
          )}
        </>
      )}

      {g.phase === "msgGuess" && (
        <>
          <div className="message-clue panel">
            <span className="pill">
              <KeyRound size={14} /> التلميح
            </span>
            <h2>«{g.clue}»</h2>
            <p className="muted">
              فريق البثّ يفكّ الترميز (+٢) · فريق الاعتراض يعترض (+٣) · أول
              جواب صح بيحسم الجولة!
            </p>
          </div>

          {g.role === "sender" && (
            <div className="message-secret small panel">
              <p>
                الكلمة السرّية عندك: <b>{g.keyword}</b>
              </p>
              <p className="muted">
                إنت المرسل — ما بتخمّن. ناطر رفقتك يفكّوا الترميز أو فريق
                الاعتراض يحاول يسرقها.
              </p>
            </div>
          )}

          {g.canGuess && (
            <form
              className="message-form panel"
              onSubmit={(e) => {
                e.preventDefault();
                void act({ type: "guess", text: guessText });
              }}
            >
              <label>
                تخمين الكلمة السرّية
                <input
                  value={guessText}
                  onChange={(e) => setGuessText(e.target.value)}
                  maxLength={40}
                  placeholder="شو الكلمة؟"
                  autoComplete="off"
                />
              </label>
              <Button disabled={!guessText.trim()} kind="option">
                ابعث التخمين
              </Button>
              <small className="muted">
                محاولة وحدة بس! إذا الجواب صح بتحسم الجولة فوراً.
              </small>
            </form>
          )}

          {g.guessed && (
            <p className="notice message-wait">
              محاولتك مسجّلة. إذا الجولة لسا مكمّلة، يعني الجواب مش صح —
              ناطر الباقيين.
            </p>
          )}

          {!room.selfId && (
            <p className="muted">
              شاشة العرض — اللاعبون عم يحاولوا يفكّوا الترميز أو يعترضوا
              الرسالة.
            </p>
          )}

          <p className="muted message-progress">
            تخمينات: {g.guessesReceived} / {g.guessersTotal}
          </p>
        </>
      )}

      {g.phase === "msgReveal" && (
        <>
          <div className="answer-reveal message-reveal">
            <p>نتيجة الجولة</p>
            <h2>
              {g.roundWinner === "active"
                ? "فريق البثّ فكّ الترميز! +٢"
                : g.roundWinner === "interceptor"
                  ? "اعتراض ناجح! +٣ لفريق الاعتراض"
                  : "ما حدا عرف الكلمة السرّية!"}
            </h2>
            <p>
              الكلمة السرّية كانت: <b>{g.keyword}</b>
            </p>
            {g.clue && (
              <p>
                التلميح كان: <b>«{g.clue}»</b>
              </p>
            )}
            {g.solvedBy && (
              <p>
                حلّها: <b>{name(g.solvedBy)}</b>
              </p>
            )}
            {!g.solvedBy && <p>ما في نقاط هالجولة.</p>}
          </div>

          <div className="message-guesses panel">
            <h3>
              <Trophy size={15} /> التخمينات
            </h3>
            {g.guesses.length === 0 ? (
              <p className="muted">ما في تخمينات بهالجولة.</p>
            ) : (
              g.guesses.map((guess: any) => (
                <div
                  key={guess.player}
                  className={`message-guess ${guess.correct ? "correct" : ""}`}
                >
                  <span>
                    {name(guess.player)}: {guess.text}
                  </span>
                  {guess.correct && <b>صح!</b>}
                </div>
              ))
            )}
          </div>

          {host ? (
            <Button onClick={() => void act({ type: "next" })}>
              {g.round >= g.rounds ? "اعلن النتيجة" : "الجولة الجاية"}
            </Button>
          ) : (
            <p className="muted">
              ناطرين المضيف يكمل للجولة الجاية.
            </p>
          )}
        </>
      )}

      {g.phase === "msgTie" && (
        <>
          <div className="answer-reveal">
            <p>النتيجة</p>
            <h2>
              تعادل الفرق! {g.teamScores[0]} — {g.teamScores[1]}
            </h2>
            <p>بدنا جولة إضافية لنعرف مين بيوصل الرسالة لمين!</p>
          </div>
          {host ? (
            <Button onClick={() => void act({ type: "overtime" })}>
              جولة إضافية
            </Button>
          ) : (
            <p className="muted">ناطرين المضيف يفتح جولة إضافية.</p>
          )}
        </>
      )}

    </div>
  );
}
