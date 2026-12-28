import { useState } from "react";
import { Button } from "../common";
import { DrawingCanvas } from "../Canvas";
import type { Send } from "../net";
type Props = { room: any; act: Send; name: (id: string) => string };
export function ArtistView({ room, act, name }: Props) {
  const classic = room.match.settings.artistMode !== "free";
  const g = room.game,
    id = room.selfId,
    playing = room.match.participants.includes(id);
  const [guess, setGuess] = useState(""),
    [highlight, setHighlight] = useState("");
  return (
    <>
      {playing && g.phase !== "reveal" && (
        <details className="secret">
          <summary>اكشف المعلومة السرية</summary>
          <h2>{g.isFake ? "إنت المزيف. ما معك الكلمة!" : g.word}</h2>
        </details>
      )}
      <div className="question">
        <span>
          المرور{" "}
          {Math.min(Number(g.passes), Math.floor(g.turn / g.order.length) + 1)}{" "}
          / {g.passes}
        </span>
        <h2>
          {g.phase === "draw"
            ? `دور ${name(g.current)}`
            : "مين المزيف بيناتنا؟"}
        </h2>
      </div>
      {g.phase === "draw" && <p className="muted">
        {classic ? "خط واحد. بس ترفع إصبعك بينتهي دورك." : "رسم حرّ ضمن الوقت."} ممنوع حروف أو أرقام أو كلمات.
      </p>}
      <DrawingCanvas
        key={g.turn}
        singleStroke={classic}
        strokes={g.strokes}
        enabled={g.phase === "draw" && g.current === id && !room.paused}
        live
        onStroke={act}
        highlight={highlight}
      />
      {!classic && g.phase === "draw" && g.current === id && (
        <div className="actions">
          <Button kind="secondary" onClick={() => void act({ type: "undo" })}>
            تراجع عن خطّي
          </Button>
          <Button onClick={() => void act({ type: "endTurn" })}>
            خلّصت رسمي
          </Button>
        </div>
      )}
      {g.phase === "vote" && (
        <>
          <p>تصويت سرّي. ما فيك تصوّت لحالك.</p>
          <div className="options">
            {g.candidates.map((p: string) => (
              <Button
                key={p}
                kind="option"
                disabled={!playing || g.voted || p === id}
                onClick={() => void act({ type: "vote", target: p })}
              >
                {name(p)}
              </Button>
            ))}
          </div>
        </>
      )}
      {g.phase === "revote" && (
        <>
          <p>
            تعادل بين: {g.candidates.map(name).join("، ")}. ناقشوا ونعيد التصويت
            بيناتن.
          </p>
          {id === room.hostId && (
            <Button onClick={() => void act({ type: "reopen" })}>
              افتح إعادة التصويت
            </Button>
          )}
        </>
      )}
      {g.phase === "guess" && (
        <>
          <h2>كشفنا {name(g.accused)}!</h2>
          {g.isFake ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act({ type: "guess", text: guess });
              }}
            >
              <label>
                عندك 15 ثانية. شو الكلمة؟
                <input
                  value={guess}
                  onChange={(e) => setGuess(e.target.value)}
                  maxLength={100}
                />
              </label>
              <Button>ثبّت التخمين</Button>
            </form>
          ) : (
            <p>إذا عرف الكلمة بيسرق الفوز.</p>
          )}
        </>
      )}
      {g.phase === "reveal" && (
        <>
          <div className="answer-reveal">
            <p>المزيف: {name(g.fake)}</p>
            <h2>{g.word}</h2>
            <p>{g.winners.map(name).join("، ")} ربحوا!</p>
            {g.guess && <p>تخمين المزيف: {g.guess}</p>}
          </div>
          {id === room.hostId && (
            <Button onClick={() => void act({ type: "finish" })}>
              ثبّت النتيجة
            </Button>
          )}
        </>
      )}
      {["vote", "revote", "guess", "reveal"].includes(g.phase) && (
        <label>
          شوف خطوط لاعب واحد
          <select
            value={highlight}
            onChange={(e) => setHighlight(e.target.value)}
          >
            <option value="">كل الخطوط</option>
            {g.order.map((p: string) => (
              <option key={p} value={p}>
                {name(p)}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
export function TelephoneView({ room, act, name }: Props) {
  const g = room.game,
    id = room.selfId,
    playing = room.match.participants.includes(id),
    host = id === room.hostId;
  const [text, setText] = useState(""),
    [strokes, setStrokes] = useState<any[]>([]),
    [winners, setWinners] = useState<string[]>([]);
  return (
    <>
      {g.phase !== "reveal" && (
        <>
          <div className="question">
            <span>
              الخطوة {g.step + 1} / {g.totalSteps}
            </span>
            <h2>
              {g.phase === "draw" ? "ارسم اللي وصلك" : "شو شايف بالرسمة؟"}
            </h2>
          </div>
          {g.previous && playing && !g.submitted && (
            <>
              {g.previous.type === "text" ? (
                <div className="prompt">{g.previous.text}</div>
              ) : (
                <DrawingCanvas strokes={g.previous.strokes} />
              )}{" "}
              {g.phase === "draw" ? (
                <>
                  <DrawingCanvas
                    key={g.step}
                    enabled={!room.paused}
                    onChange={setStrokes}
                  />
                  <Button
                    disabled={!strokes.length}
                    onClick={() => void act({ type: "submit", strokes })}
                  >
                    ابعث الرسمة
                  </Button>
                </>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act({ type: "submit", text });
                  }}
                >
                  <label>
                    تخمينك
                    <input
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      maxLength={160}
                    />
                  </label>
                  <Button disabled={!text.trim()}>ابعث التخمين</Button>
                </form>
              )}
            </>
          )}
          {g.submitted && (
            <div className="waiting">
              <h2>وصلت!</h2>
              <p>رفقاتك عم يكمّلوا سلاسلن…</p>
            </div>
          )}
          <p className="muted">
            خلّص {g.received} / {room.match.participants.length}
          </p>
        </>
      )}
      {g.reveal && (
        <>
          <div className="question">
            <span>
              السلسلة {g.reveal.chain} / {g.reveal.total}
            </span>
            <h2>كارثة {name(g.reveal.owner)}</h2>
          </div>
          <div className="chain">
            {g.reveal.steps.map((step: any, i: number) => (
              <article key={i}>
                <small>{i === 0 ? "الفكرة الأصلية" : name(step.owner)}</small>
                {step.type === "drawing" ? (
                  <DrawingCanvas strokes={step.strokes} />
                ) : (
                  <h3>{step.text}</h3>
                )}
                {step.timeout && <small>خلص الوقت قبل ما يوصل الجواب</small>}
              </article>
            ))}
          </div>
          {host &&
            (!g.reveal.done ? (
              <Button onClick={() => void act({ type: "revealNext" })}>
                اكشف الخطوة التالية
              </Button>
            ) : (
              <div>
                <h3>مين أصحاب أحلى سلسلة؟</h3>
                <p className="muted">
                  اختيار جماعي. كل فائز مختار بياخد نقطة سهرة واحدة.
                </p>
                {room.match.participants.map((p: string) => (
                  <label className="check" key={p}>
                    <input
                      type="checkbox"
                      checked={winners.includes(p)}
                      onChange={(e) =>
                        setWinners((v) =>
                          e.target.checked
                            ? [...v, p]
                            : v.filter((x) => x !== p),
                        )
                      }
                    />
                    {name(p)}
                  </label>
                ))}
                <Button
                  disabled={!winners.length}
                  onClick={() => void act({ type: "finish", winners })}
                >
                  اعتمدوا اختيار السهرة
                </Button>
              </div>
            ))}
        </>
      )}
    </>
  );
}
