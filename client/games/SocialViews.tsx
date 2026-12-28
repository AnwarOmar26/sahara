import { useState } from "react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";
type Props = { room: any; act: Send; name: (id: string) => string };
export function BluffView({ room, act, name }: Props) {
  const [text, setText] = useState("");
  const g = room.game,
    id = room.selfId,
    playing = room.match.participants.includes(id);
  return (
    <>
      <div className="question">
        <span>
          الجولة {g.round} / {room.match.settings.rounds}
        </span>
        <h2>{g.question}</h2>
      </div>
      {g.phase === "write" && playing && !g.submitted && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void act({ type: "fake", text });
          }}
        >
          <label>
            جوابك الكذّاب
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={160}
              placeholder="خلّيها كذبة بتقنع…"
            />
          </label>
          <Button disabled={!text.trim()}>ثبّت الكذبة</Button>
        </form>
      )}
      {g.submitted && g.phase === "write" && (
        <p className="success">وصلت الكذبة. ما حدا بيعرف إنها إلك.</p>
      )}
      {g.phase === "vote" && (
        <div className="options">
          {g.options.map((o: any) => (
            <Button
              key={o.id}
              kind="option"
              disabled={!playing || g.voted || o.own}
              onClick={() => void act({ type: "vote", target: o.id })}
            >
              {o.text}
              {o.own ? " (جوابك)" : ""}
            </Button>
          ))}
        </div>
      )}
      {g.phase === "reveal" && (
        <>
          <div className="answer-reveal">
            الحقيقة<h3>{g.answer}</h3>
          </div>
          {g.options.map((o: any) => (
            <div className="result-line" key={o.id}>
              <span>{o.text}</span>
              <small>
                {o.truth ? "الجواب الصح" : o.owners.map(name).join(" و ")}
              </small>
            </div>
          ))}
          {id === room.hostId && (
            <Button onClick={() => void act({ type: "next" })}>كمّل</Button>
          )}
        </>
      )}
      <p className="muted">
        وصل {g.received} / {room.match.participants.length}
      </p>
      <ScoreList scores={g.scores} name={name} />
    </>
  );
}
export function BaraView({ room, act, name }: Props) {
  const g = room.game,
    id = room.selfId,
    host = id === room.hostId,
    playing = room.match.participants.includes(id);
  return (
    <>
      <div className="question">
        <span>{g.topic}</span>
        <h2>مين برا السالفة؟</h2>
      </div>
      {playing && !["reveal", "tie"].includes(g.phase) && (
        <details className="secret">
          <summary>اكشف دوري لحالي</summary>
          <h3>{g.isSpy ? "إنت برا السالفة!" : g.word}</h3>
          <p>
            {g.isSpy ? "إسأل وكأنّك بتعرف السالفة." : "إسأل بلا ما تفضح الكلمة."}
          </p>
        </details>
      )}
      {g.phase === "talk" && (
        <>
          <p>بلّشوا الأسئلة بين بعض. كل واحد بيحاول يعرف مين عم يمثّل.</p>
          {host && (
            <Button onClick={() => void act({ type: "openVote" })}>
              خلصنا أسئلة — صوّتوا
            </Button>
          )}
        </>
      )}
      {g.phase === "vote" && (
        <>
          <p>
            كل لاعب باقي إله صوت واحد. {g.received} / {g.eligible.length}
          </p>
          <div className="options">
            {g.eligible.map((p: string) => (
              <Button
                key={p}
                kind="option"
                disabled={!g.eligible.includes(id) || g.voted}
                onClick={() => void act({ type: "vote", target: p })}
              >
                {name(p)}
              </Button>
            ))}
          </div>
        </>
      )}
      {g.phase === "voteTie" && (
        <>
          <p>تعادل! لازم نعيد التصويت.</p>
          {host && (
            <Button onClick={() => void act({ type: "revote" })}>
              إعادة التصويت
            </Button>
          )}
        </>
      )}
      {g.phase === "voteResult" && (
        <div className="answer-reveal">
          <h2>{name(g.selected)}</h2>
          <p>
            {g.caught
              ? "مسكتوه! برا السالفة فعلاً"
              : "طلعتوا غلط… مش برا السالفة"}
          </p>
          {host && (
            <Button onClick={() => void act({ type: "next" })}>
              التصويت التالي / التخمين
            </Button>
          )}
        </div>
      )}
      {g.phase === "guess" && (
        <>
          {g.isSpy && !g.guessed ? (
            <>
              <h2>شو كانت السالفة؟</h2>
              <div className="options">
                {g.options.map((word: string, i: number) => (
                  <Button
                    key={i}
                    kind="option"
                    onClick={() => void act({ type: "guess", option: i })}
                  >
                    {word}
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <p>ناطرين التخمين الأخير من اللي برا السالفة.</p>
          )}
        </>
      )}
      {["reveal", "tie"].includes(g.phase) && (
        <>
          <div className="answer-reveal">
            السالفة<h2>{g.word}</h2>
            <p>برا السالفة: {g.spies.map(name).join("، ")}</p>
          </div>
          <ScoreList scores={g.scores} name={name} />
          {Object.entries(g.guessResults || {}).map(([p, correct]) => (
            <p key={p}>
              {name(p)}: {correct ? "عرف السالفة +1" : "ما عرف السالفة"}
            </p>
          ))}
          {host && g.phase === "reveal" && (
            <Button onClick={() => void act({ type: "finish" })}>
              احسم النقاط
            </Button>
          )}
        </>
      )}
      {g.out.length > 0 && (
        <p className="muted">طلعوا بالتصويت: {g.out.map(name).join("، ")}</p>
      )}
    </>
  );
}
export function TabooView({ room, act, name }: Props) {
  const g = room.game,
    id = room.selfId;
  return (
    <>
      <div className="team-scores">
        {g.teams.map((team: string[], i: number) => (
          <div key={i}>
            <span>الفريق {i + 1}</span>
            <strong>{g.teamScores[i]}</strong>
            <small>{team.map(name).join("، ")}</small>
          </div>
        ))}
      </div>
      <div className="question">
        <span>
          الدور {g.turn + 1} / {room.match.settings.turns}
        </span>
        <h2>{name(g.speaker)} بيشرح</h2>
      </div>
      {g.phase === "turn" && (
        <p className="notice">
          {g.role === "monitor" ? "إنت من الفريق الخصم. راقب الشرح وما تحزّر أو تلمّح."
            : g.role === "speaker" ? "إشرح لفريقك بلا ما تقول الكلمة أو الممنوعات."
            : g.role === "guesser" ? "دورك تحزّر! اسمع الشرح وقول جوابك بصوت عالي."
            : "إنت متفرّج. بس رفقات الشارح بيحزّروا."}
        </p>
      )}
      {g.card && (
        <div className="taboo-card">
          <span>الكلمة</span>
          <h2>{g.card.word}</h2>
          <p>ممنوع تقول</p>
          {g.card.forbidden.map((w: string) => (
            <div key={w}>{w}</div>
          ))}
        </div>
      )}
      {g.phase === "turn" && (
        <>
          {(g.role === "speaker" || g.role === "monitor") && (
            <div className="actions">
              <Button kind="good" onClick={() => void act({ type: "correct" })}>
                صح +1
              </Button>
              <Button
                kind="secondary"
                onClick={() => void act({ type: "skip" })}
              >
                تخطّي
              </Button>
              <Button
                kind="danger"
                onClick={() => void act({ type: "violation" })}
              >
                قال الممنوع −1
              </Button>
            </div>
          )}
        </>
      )}
      {["ready", "between"].includes(g.phase) &&
        (id === g.speaker || id === room.hostId) && (
          <Button onClick={() => void act({ type: "next" })}>بلّش الدور</Button>
        )}
      {g.phase === "teamTie" && (
        <>
          <p>تعادل. منلعب دور زيادة لكل فريق.</p>
          {id === room.hostId && (
            <Button onClick={() => void act({ type: "overtime" })}>
              جولة فاصلة للفريقين
            </Button>
          )}
        </>
      )}
      {g.log &&
        g.log.slice(-8).map((l: any, i: number) => (
          <p className="muted" key={i}>
            {l.word}:{" "}
            {l.result === "correct"
              ? "صح"
              : l.result === "skip"
                ? "تخطّي"
                : "مخالفة"}
          </p>
        ))}
    </>
  );
}
