import { useEffect, useState } from "react";
import { Waves, Lightbulb, SlidersHorizontal, Check } from "lucide-react";
import { Button } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };
type Scoring = { distance: number; points: number }[];

const slotPos = (value: number) => ((value - 0.5) / 10) * 100;

function Spectrum({
  left,
  right,
  target,
  guess,
  scoring,
  interactive,
  value,
  onChange,
}: {
  left: string;
  right: string;
  target?: number;
  guess?: number | null;
  scoring: Scoring;
  interactive?: boolean;
  value?: number;
  onChange?: (n: number) => void;
}) {
  return (
    <div className="wave-spectrum">
      <div className="wave-poles" dir="ltr">
        <span>{left}</span>
        <span>{right}</span>
      </div>
      <div className="wave-track-wrap" dir="ltr">
        <div className="wave-track">
          {typeof target === "number" &&
            [...scoring]
              .sort((a, b) => b.distance - a.distance)
              .map((zone) => {
                const low = Math.max(1, target - zone.distance);
                const high = Math.min(10, target + zone.distance);
                return (
                  <span
                    key={zone.points}
                    className={`wave-zone zone-${zone.points}`}
                    style={{
                      left: `${((low - 1) / 10) * 100}%`,
                      width: `${((high - low + 1) / 10) * 100}%`,
                    }}
                  />
                );
              })}
          {typeof target === "number" && (
            <span
              className="wave-marker target"
              style={{ left: `${slotPos(target)}%` }}
              title="الهدف"
            >
              <i />
            </span>
          )}
          {typeof guess === "number" && (
            <span
              className="wave-marker guess"
              style={{ left: `${slotPos(guess)}%` }}
              title="تخمين الفريق"
            >
              <i />
            </span>
          )}
        </div>
        <div className="wave-ticks discrete" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
        {interactive && (
          <div
            className="wave-scale-grid"
            role="group"
            aria-label="اختر رقم من ١ ل١٠"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <button
                key={n}
                type="button"
                className={`wave-scale-button ${value === n ? "selected" : ""}`}
                aria-label={`الموضع ${n}`}
                aria-pressed={value === n}
                onClick={() => onChange?.(n)}
              >
                {n}
              </button>
            ))}
          </div>
        )}
      </div>
      {interactive && (
        <div className="wave-guess-value">
          <span>تخمينك</span>
          <b>{value}</b>
        </div>
      )}
    </div>
  );
}

const pointsText = (g: any) => {
  if (g.guess === null || g.guess === undefined)
    return "ما حدى ثبّت التخمين قبل ما يخلص الوقت!";
  if (g.points === 4) return "بالضبط! ٤ نقاط للفريق";
  if (g.points === 3) return "قريب كتير! ٣ نقاط للفريق";
  if (g.points === 2) return "قريب! نقطتين للفريق";
  if (g.points === 1) return "ع الطرف! نقطة للفريق";
  return "بعيد عن الهدف… صفر هالجولة";
};

export default function WaveView({ room, act, name }: Props) {
  const g = room.game;
  const host = room.selfId === room.hostId;
  const [guessValue, setGuessValue] = useState(5);
  useEffect(() => {
    setGuessValue(5);
  }, [g.round, g.spectrum?.left, g.spectrum?.right]);

  const active = Number(g.activeTeam);
  const teamName = (i: number) => `فريق ${i + 1}`;
  const reveal = g.phase === "waveReveal";
  const showTarget =
    g.targetCenter !== undefined &&
    (g.isGuide ||
      reveal ||
      g.phase === "waveClue" ||
      g.phase === "waveGuess");

  return (
    <div className="wave">
      <div className="wave-status">
        <span className="pill">
          <Waves size={14} /> الجولة {g.round} من {g.rounds}
        </span>
        <span className="pill">{teamName(active)} عليهم الدور</span>
        <span className="pill">
          {g.timerEnabled ? `وقت التخمين: ${g.seconds} ث` : "بدون وقّت"}
        </span>
      </div>

      <div className="wave-teams">
        {g.teams.map((team: string[], i: number) => (
          <div
            key={i}
            className={`wave-team ${i === active ? "active" : ""} ${i === g.winnerTeam ? "winner" : ""}`}
          >
            <div className="wave-team-head">
              <b>{teamName(i)}</b>
              <strong>{g.teamScores[i]}</strong>
            </div>
            <div className="wave-team-members">
              {team.map((p: string) => (
                <span
                  key={p}
                  className={`wave-member ${p === g.guide ? "guide" : ""}`}
                >
                  {name(p)}
                  {p === g.guide && <small>الموجّه</small>}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {g.phase === "waveClue" && (
        <>
          <div className="question">
            <span>
              <Lightbulb size={14} /> وقت التلميح
            </span>
            {g.role === "guide" ? (
              <>
                <h2>شوف الهدف من ١ لـ١٠… وقل تلميح واحد بس</h2>
                <p>
                  الهدف رقم سري بين ١ و١٠ على الخط بين الكلمتين. قل كلمة أو
                  جملة قصيرة بصوت عالي بتوصّل رفقتك عالرقم الصح — ما تقول الرقم
                  نفسه، وما تعطي تلميح تاني بعدها!
                </p>
              </>
            ) : (
              <>
                <h2>{name(g.guide)} عم يفكّر بتلميح</h2>
                <p>
                  الموجّه بيشوف رقم الهدف من ١ لـ١٠ على الخط بين الكلمتين.
                  استنّوا تلميحه، وبعدها فريقكم بيخمّن الرقم.
                </p>
              </>
            )}
          </div>
          {!g.guideConnected && g.phase === "waveClue" && (
            <p className="notice">
              الموجّه فاصل. إذا في لاعب متصل بنفس الفريق، الدور بينتقل إله
              تلقائياً؛ وإذا ما في، المضيف بيفتح وقت التخمين.
            </p>
          )}
          <Spectrum
            left={g.spectrum.left}
            right={g.spectrum.right}
            target={showTarget ? g.targetCenter : undefined}
            scoring={g.scoring}
          />
          <div className="wave-actions">
            {g.canReady && g.role === "guide" && (
              <Button onClick={() => void act({ type: "clueReady" })}>
                قلت التلميح — افتح التخمين
              </Button>
            )}
            {host && g.role !== "guide" && g.canReady && (
              <Button
                kind="secondary"
                onClick={() => void act({ type: "clueReady" })}
              >
                الموجّه فاصل — افتح التخمين
              </Button>
            )}
            {g.role === "waiting" && (
              <p className="muted">
                إنت من الفريق التاني هالجولة. راقب واستمتع!
              </p>
            )}
            {g.role === "spectator" && (
              <p className="muted">
                شاشة العرض — الموجّه عم يفكّر بتلميح.
              </p>
            )}
          </div>
        </>
      )}

      {g.phase === "waveGuess" && (
        <>
          <div className="question">
            <span>
              <SlidersHorizontal size={14} /> وقت التخمين
            </span>
            {g.role === "guesser" ? (
              <>
                <h2>وين الهدف من ١ لـ١٠؟</h2>
                <p>
                  تشاوروا بصوت عالي. أول واحد من فريقكم يثبّت التخمين بيحسم
                  للفريق كله.
                </p>
              </>
            ) : g.role === "guide" ? (
              <>
                <h2>تلميحك وصل — استنّوا رفقتك تخمّن</h2>
                <p>إنت الموجّه هالجولة وما بتخمّن.</p>
              </>
            ) : (
              <>
                <h2>{teamName(active)} عم يخمّن…</h2>
                <p>
                  الموجّه هو {name(g.guide)}. الفريق بيتشاور وبعدين بيختار رقم
                  من ١ لـ١٠.
                </p>
              </>
            )}
          </div>
          <Spectrum
            left={g.spectrum.left}
            right={g.spectrum.right}
            target={showTarget ? g.targetCenter : undefined}
            scoring={g.scoring}
            interactive={g.role === "guesser"}
            value={guessValue}
            onChange={setGuessValue}
          />
          {g.role === "guesser" && (
            <div className="wave-actions">
              <Button
                onClick={() => void act({ type: "guess", target: guessValue })}
              >
                <Check size={18} /> ثبّت التخمين
              </Button>
            </div>
          )}
        </>
      )}

      {g.phase === "waveReveal" && (
        <>
          <div className="answer-reveal wave-reveal">
            <p>الكشف</p>
            <h2>{pointsText(g)}</h2>
            <p>
              {g.guess !== null && g.guess !== undefined && (
                <>
                  تخمين الفريق: <b>{g.guess}</b> ·{" "}
                </>
              )}
              الهدف كان: <b>{g.targetCenter}</b> من ١٠
            </p>
          </div>
          <Spectrum
            left={g.spectrum.left}
            right={g.spectrum.right}
            target={g.targetCenter}
            guess={g.guess}
            scoring={g.scoring}
          />
          <div className="wave-legend">
            <span>
              <i className="dot target" /> الهدف
            </span>
            {g.guess !== null && g.guess !== undefined && (
              <span>
                <i className="dot guess" /> تخمينكم
              </span>
            )}
            <span>
              ٤ إذا مطابق · ٣ فرق ١ · ٢ فرق ٢ · ١ فرق ٣ · ٠ أبعد
            </span>
          </div>
          {host ? (
            <Button onClick={() => void act({ type: "next" })}>
              {g.round >= g.rounds ? "اعلن النتيجة" : "الجولة الجاية"}
            </Button>
          ) : (
            <p className="muted">ناطرين المضيف يكمل للجولة الجاية.</p>
          )}
        </>
      )}

      {g.phase === "waveTie" && (
        <>
          <div className="answer-reveal">
            <p>النتيجة</p>
            <h2>
              تعادل الفريقين! {g.teamScores[0]} — {g.teamScores[1]}
            </h2>
            <p>بدنا جولة إضافية لحتى نعرف مين على نفس الموجة!</p>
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
