import { useState, type CSSProperties } from "react";
import { Shirt, Flag, Cake, ScanLine, LetterText } from "lucide-react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";
import "./career.css";
const help = [
  ["country", "البلد", Flag],
  ["position", "المركز", ScanLine],
  ["born", "المواليد", Cake],
  ["initial", "أوّل حرف", LetterText],
] as const;
const positions: Record<string, string> = {
  Attack: "هجوم",
  Midfield: "وسط",
  Defender: "دفاع",
  Goalkeeper: "حارس",
};
function Badge({ club }: { club: string }) {
  const hash = Array.from(club).reduce(
    (a, c) => (a * 31 + c.charCodeAt(0)) % 360,
    0,
  );
  const letters = club.includes(" ")
    ? club
        .split(" ")
        .map((x) => x[0])
        .join("")
        .slice(0, 3)
    : club.slice(0, 3);
  return (
    <i aria-hidden="true" style={{ "--hue": hash } as CSSProperties}>
      {letters.toUpperCase()}
    </i>
  );
}
export default function CareerView({
  room,
  act,
  name,
}: {
  room: any;
  act: Send;
  name: (id: string) => string;
}) {
  const g = room.game,
    id = room.selfId,
    cfg = room.match.settings,
    judge = !!id && id === room.match.judge,
    bet = cfg.careerMode === "bet";
  const group = (who: string): string[] =>
    g.groups.find((m: string[]) => m.includes(who)) || [];
  const playing = group(id).length > 0,
    cap = Math.min(500, g.scores[id] || 0);
  const [text, setText] = useState(""),
    [stake, setStake] = useState(100),
    [busy, setBusy] = useState(false);
  const amount = Math.min(cap, stake);
  const submit = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    try {
      const result = await act({ type: "guess", text, amount });
      if (result?.ok) setText("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="career">
      <div className="pitch">
        <header>
          <span>
            المسيرة {g.round} من {cfg.rounds}
          </span>
          <strong>
            {g.phase === "reveal"
              ? "انكشف النجم"
              : bet
                ? "الربح ×" + g.points / 100
                : g.points + " نقطة"}
          </strong>
        </header>
        <div className="career-stage">
          <Shirt size={23} />
          {cfg.careerReverse ? "من الأحدث للأقدم" : "من الأقدم للأحدث"} ·{" "}
          {g.step}/{g.steps}
        </div>
        <ol dir="ltr">
          {g.clubs.map((c: any, i: number) => (
            <li key={i}>
              <Badge club={c.club} />
              <span>{c.club}</span>
              <small>{c.year}</small>
            </li>
          ))}
          {g.step < g.steps && g.phase !== "reveal" && g.phase !== "tie" && (
            <li className="mystery">?</li>
          )}
        </ol>
      </div>
      {g.answer && (
        <div
          className={
            g.phase === "question" || g.phase === "answer"
              ? "private-panel"
              : "answer-reveal"
          }
        >
          {g.phase === "question" || g.phase === "answer"
            ? "للحكم بس"
            : "الجواب الصح"}
          <h2>{g.answer.ar}</h2>
          <bdi dir="ltr">
            {g.answer.name} · {g.answer.country} · {g.answer.born}
          </bdi>
        </div>
      )}
      {judge && g.canReplace && (
        <Button
          kind="secondary"
          onClick={() => void act({ type: "replacePlayer" })}
        >
          بدّل اللاعب بنفس الجولة
        </Button>
      )}
      {judge && g.phase === "question" && g.step === g.steps && (
        <Button onClick={() => void act({ type: "next" })}>
          {g.round === cfg.rounds
            ? "احسم النتيجة بلا نقاط لهالجولة"
            : "اللاعب اللي بعده — بلا نقاط"}
        </Button>
      )}
      {g.phase === "question" && playing && (
        <>
          {g.locked ? (
            <p className="success">تثبّت الرهان. النتيجة بآخر الجولة.</p>
          ) : g.blocked ? (
            <p className="notice">
              {cfg.careerMode === "buzz" && "انخصم ٥٠ نقطة. "}
              {g.step === g.steps
                ? "مش هو! ناطرين باقي اللاعبين."
                : "مش هو! جرّب مع الكشف الجايي."}
            </p>
          ) : bet && !cap ? (
            <p>خلص رصيدك، فيك تتابع السهرة.</p>
          ) : (
            <>
              {bet && (
                <label>
                  الرهان {amount} من رصيد {g.scores[id]} · الربح المحتمل{" "}
                  <bdi dir="ltr">+{(amount * g.points) / 100}</bdi>
                  <input
                    type="range"
                    min="1"
                    max={cap}
                    value={amount}
                    onChange={(e) => setStake(+e.target.value)}
                  />
                </label>
              )}
              {cfg.careerMode === "buzz" ? (
                <Button
                  className="buzz"
                  onClick={() => void act({ type: "buzz" })}
                >
                  إكبس الجرس
                  <small>غلط أو خلص وقت الجواب؟ بتخسر ٥٠ نقطة</small>
                </Button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submit();
                  }}
                >
                  <input
                    dir="auto"
                    aria-label="اسم اللاعب"
                    placeholder="اسم اللاعب بالعربي أو بالإنكليزي"
                    value={text}
                    autoComplete="off"
                    maxLength={90}
                    onChange={(e) => setText(e.target.value)}
                  />
                  <button className="button" disabled={!text.trim() || busy}>
                    {bet ? "راهن" : "جاوب"}
                  </button>
                </form>
              )}
              <small>
                {bet ? "رهان واحد بالجولة" : "محاولة بكل كشف"} · كل مساعدة بتخصم
                ٥٠ فوراً
              </small>
              <div className="career-help">
                {help.map(([k, label, Icon]) => (
                  <button
                    key={k}
                    type="button"
                    disabled={!!g.hints[k] || (bet && cap <= 50)}
                    onClick={() => void act({ type: "hint", hint: k })}
                  >
                    <Icon size={16} />
                    {g.hints[k] ? positions[g.hints[k]] || g.hints[k] : label}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
      {g.phase === "answer" && (
        <>
          <p className="notice">الجواب لـ {name(g.buzz)}</p>
          {judge && (
            <div className="actions">
              <Button
                kind="good"
                onClick={() => void act({ type: "judge", correct: true })}
              >
                صح
              </Button>
              <Button
                kind="danger"
                onClick={() => void act({ type: "judge", correct: false })}
              >
                غلط −٥٠
              </Button>
            </div>
          )}
        </>
      )}
      {g.phase === "reveal" && (
        <>
          {bet ? (
            g.bets.map((b: any) => (
              <p key={b.id}>
                {name(b.id)} · {b.guess} ·{" "}
                <bdi dir="ltr">
                  {b.delta > 0 ? "+" : ""}
                  {b.delta}
                </bdi>
              </p>
            ))
          ) : (
            <p>
              {g.winner
                ? name(g.winner) + " جابها! +" + g.award
                : "ما حدا جابها"}
            </p>
          )}
          {(judge || id === room.hostId) && (
            <Button onClick={() => void act({ type: "next" })}>
              {g.round === cfg.rounds ? "احسم النتيجة" : "اللاعب اللي بعده"}
            </Button>
          )}
        </>
      )}
      {cfg.careerTeams ? (
        <div className="team-scores">
          {g.groups.map((m: string[], i: number) => (
            <div key={i}>
              فريق {i + 1}
              <strong>{g.scores[m[0]]}</strong>
              <small>{m.map(name).join("، ")}</small>
            </div>
          ))}
        </div>
      ) : (
        <ScoreList name={name} scores={g.scores} />
      )}
    </section>
  );
}
