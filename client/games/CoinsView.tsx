import { useState } from "react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";

export default function CoinsView({
  room,
  act,
  name,
}: {
  room: any;
  act: Send;
  name: (p: string) => string;
}) {
  const [raw, setRaw] = useState(""),
    [choice, setChoice] = useState<number | null>(null),
    [stake, setStake] = useState(100);
  const g = room.game,
    id = room.selfId,
    players: string[] = room.match.participants,
    playing = players.includes(id);
  const cap = Math.min(500, g.scores[id] || 0),
    amount = Math.min(stake, cap);
  return (
    <>
      <div className="question">
        <span>
          الجولة {g.round} / {room.match.settings.rounds}{" "}
          {playing && <> · 🪙 رصيدك {g.scores[id]}</>}
        </span>
        <h2>{g.question}</h2>
      </div>
      {g.phase === "estimate" && (
        <>
          <p>الأقرب بياخد ١٠٠ قطعة. بعدها فيك تراهن عأي تخمين.</p>
          {playing &&
            (g.mine !== undefined ? (
              <p className="success">ثبّتنا تخمينك · {g.mine}</p>
            ) : (
              <>
                <label>
                  خمّن رقم صحيح
                  <input
                    dir="ltr"
                    inputMode="numeric"
                    autoComplete="off"
                    value={raw}
                    onChange={(e) =>
                      setRaw(
                        e.target.value
                          .replace(/[٠-٩]/g, (d) =>
                            String(d.charCodeAt(0) - 1632),
                          )
                          .replace(/[۰-۹]/g, (d) =>
                            String(d.charCodeAt(0) - 1776),
                          )
                          .trim(),
                      )
                    }
                  />
                </label>
                {raw && !/^[0-9]{1,12}$/.test(raw) && (
                  <p>اكتب رقم صحيح بلا فواصل، لحدّ ١٢ خانة.</p>
                )}
                <Button
                  disabled={!/^[0-9]{1,12}$/.test(raw)}
                  onClick={() =>
                    void act({ type: "estimate", value: Number(raw) })
                  }
                >
                  ثبّت التخمين
                </Button>
              </>
            ))}
        </>
      )}
      {g.phase === "wager" && (
        <>
          <p>اختار الرقم الأقرب. بتربح قدّ الرهان أو بتخسره.</p>
          <div className="options">
            {g.options.map((v: number) => (
              <Button
                key={v}
                kind={(g.bet?.value ?? choice) === v ? "good" : "option"}
                disabled={!playing || !!g.bet || !cap}
                onClick={() => setChoice(v)}
              >
                <bdi dir="ltr">{v}</bdi>
              </Button>
            ))}
          </div>
          {playing &&
            (g.bet ? (
              <p className="success">
                {g.bet.amount
                  ? "راهنت " + g.bet.amount + " عالرقم " + g.bet.value
                  : "مرّقت الدور"}
              </p>
            ) : cap ? (
              <>
                <label>
                  قيمة الرهان · {amount} 🪙
                  <input
                    type="range"
                    min={1}
                    max={cap}
                    value={amount}
                    onChange={(e) => setStake(+e.target.value)}
                  />
                </label>
                <div className="actions">
                  <Button
                    disabled={choice === null}
                    onClick={() =>
                      void act({ type: "wager", value: choice, amount })
                    }
                  >
                    راهن بـ{amount}
                  </Button>
                  <Button
                    kind="option"
                    onClick={() =>
                      void act({
                        type: "wager",
                        value: g.options[0],
                        amount: 0,
                      })
                    }
                  >
                    بلا رهان
                  </Button>
                </div>
              </>
            ) : (
              <p>فيك ترجّع رصيدك بتخمين قريب بالجولة الجاية.</p>
            ))}
        </>
      )}
      {g.phase === "reveal" && (
        <>
          <div className="answer-reveal">
            الجواب الصح<h3 dir="ltr">{g.answer}</h3>
            {g.explanation && <p>{g.explanation}</p>}
            {g.calculation && <p dir="ltr">{g.calculation}</p>}
            {!g.closest.length ? (
              "ما حدا خمّن"
            ) : g.closest.includes(g.answer) ? (
              "في تخمين مطابق للجواب الصح"
            ) : (
              <p>
                ما حدا جابها بالضبط. الأقرب من بين التخمينات{" "}
                {g.closest.join(" و ")} · الفرق{" "}
                {Math.abs(g.answer - g.closest[0])}
              </p>
            )}
            {g.options.length < 2 && <p>ما في خيارات كافية للرهان</p>}
          </div>
          {players.map((p) => (
            <p key={p}>
              <strong>{name(p)}</strong> · خمّن {g.guesses[p] ?? "—"}{" "}
              {g.bets[p]?.amount > 0 && (
                <>
                  {" "}
                  · راهن {g.bets[p].amount} على {g.bets[p].value}
                </>
              )}{" "}
              ·{" "}
              <b dir="ltr">
                {g.changes[p] > 0 ? "+" : ""}
                {g.changes[p]}
              </b>
            </p>
          ))}
          {id === room.hostId && (
            <Button onClick={() => void act({ type: "next" })}>
              {g.round >= room.match.settings.rounds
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
