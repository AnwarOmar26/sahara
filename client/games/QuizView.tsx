import { Button, ScoreList } from "../common";
import type { Send } from "../net";
export default function QuizView({
  room,
  act,
  name,
}: {
  room: any;
  act: Send;
  name: (id: string) => string;
}) {
  const g = room.game,
    m = room.match,
    id = room.selfId;
  const playing = m.participants.includes(id),
    judge = !!id && m.judge === id,
    controller = judge || id === room.hostId;
  return (
    <>
      <div className="question">
        <span>
          السؤال {g.round} / {m.settings.rounds}
        </span>
        {g.question ? (
          <h2>{g.question}</h2>
        ) : g.phase === "question" ? (
          <h2>اسمع السؤال من الحكم</h2>
        ) : null}
      </div>
      {g.buzz && <div className="notice">الجواب لـ {name(g.buzz)}</div>}
      {m.game === "finger" && playing && g.phase === "question" && (
        <Button
          className="buzz"
          disabled={g.blocked.includes(id)}
          onClick={() => void act({ type: "buzz" })}
        >
          إكبس الجرس
          <small>
            {g.blocked.includes(id)
              ? "جرّبت هالسؤال"
              : "أول كبسة بتوصل عالسيرفر بتربح"}
          </small>
        </Button>
      )}
      {m.game === "quick" && g.phase === "question" && (
        <div className="options">
          {g.options.map((o: string, i: number) => (
            <Button
              key={i}
              kind="option"
              disabled={!playing || g.submitted}
              onClick={() => void act({ type: "answer", option: i })}
            >
              <span>{["أ", "ب", "ج", "د"][i]}</span>
              {o}
            </Button>
          ))}
        </div>
      )}
      {g.submitted && <p className="success">تثبّت جوابك. ناطرين الباقيين.</p>}
      {judge && m.game === "finger" && g.phase === "answer" && (
        <div className="private-panel">
          <p>للحكم بس: {g.answer}</p>
          <div className="actions">
            <Button
              kind="good"
              onClick={() => void act({ type: "judge", correct: true })}
            >
              صحيح +100
            </Button>
            <Button
              kind="danger"
              onClick={() => void act({ type: "judge", correct: false })}
            >
              غلط — فرصة لغيره
            </Button>
          </div>
        </div>
      )}
      {g.phase === "reveal" && (
        <>
          <div className="answer-reveal">
            الجواب الصح<h3>{g.answer}</h3>
          </div>
          {controller && (
            <Button onClick={() => void act({ type: "next" })}>
              {g.round >= m.settings.rounds
                ? "احسم النتيجة"
                : "السؤال اللي بعده"}
            </Button>
          )}
        </>
      )}
      <ScoreList scores={g.scores} name={name} />
    </>
  );
}
