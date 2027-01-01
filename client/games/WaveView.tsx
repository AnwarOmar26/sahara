import { useEffect, useState } from "react";
import { Waves, Lightbulb, SlidersHorizontal, Check } from "lucide-react";
import { Button } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };
type Zones = { radius: number; points: number }[];

function Spectrum({
  left,
  right,
  target,
  guess,
  zones,
  interactive,
  value,
  onChange,
}: {
  left: string;
  right: string;
  target?: number;
  guess?: number | null;
  zones: Zones;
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
          {typeof target === "number" && zones && (
            <>
              {[...zones]
                .sort((a, b) => b.radius - a.radius)
                .map((zone) => (
                  <span
                    key={zone.points}
                    className={`wave-zone zone-${zone.points}`}
                    style={{
                      left: `${Math.max(0, target - zone.radius)}%`,
                      width: `${Math.min(100, target + zone.radius) - Math.max(0, target - zone.radius)}%`,
                    }}
                  />
                ))}
              <span
                className="wave-marker target"
                style={{ left: `${target}%` }}
                title="الهدف"
              >
                <i />
              </span>
            </>
          )}
          {typeof guess === "number" && (
            <span
              className="wave-marker guess"
              style={{ left: `${guess}%` }}
              title="تخمين الفريق"
            >
              <i />
            </span>
          )}
        </div>
        <div className="wave-ticks">
          <span>0</span>
          <span>25</span>
          <span>50</span>
          <span>75</span>
          <span>100</span>
        </div>
        {interactive && (
          <input
            className="wave-slider"
            type="range"
            min={0}
            max={100}
            step={1}
            value={value}
            aria-label="موضع التخمين"
            onChange={(e) => onChange?.(Number(e.target.value))}
          />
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
  if (g.points === 3) return "بالمركز! ٣ نقاط للفريق";
  if (g.points === 2) return "قريب كتير! نقطتين للفريق";
  if (g.points === 1) return "ع الطرف! نقطة للفريق";
  return "بعيد عن الهدف… صفر هالجولة";
};

export default function WaveView({ room, act, name }: Props) {
  const g = room.game;
  const host = room.selfId === room.hostId;
  const [guessValue, setGuessValue] = useState(50);
  useEffect(() => {
    setGuessValue(50);
  }, [g.round, g.spectrum?.left, g.spectrum?.right]);

  const active = Number(g.activeTeam);
  const teamName = (i: number) => `فريق ${i + 1}`;
  const reveal = g.phase === "waveReveal";
  const showTarget =
    g.targetCenter !== undefined &&
    (g.isGuide || reveal || g.phase === "waveClue" || g.phase === "waveGuess");

  return (
    <div className="wave">
      <div className="wave-status">
        <span className="pill">
          <Waves size={14} /> الجولة {g.round} من {g.rounds}
        </span>
        <span className="pill">{teamName(active)} عليهم الدور</span>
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
                <h2>شوف الهدف… وقل تلميح واحد بس</h2>
                <p>
                  قل كلمة أو جملة قصيرة بصوت عالي بتوصّل رفقتك عالهدف. ما تقول
                  الرقم، وما تعطي تلميح تاني بعدها!
                </p>
              </>
            ) : (
              <>
                <h2>{name(g.guide)} عم يفكّر بتلميح</h2>
                <p>
                  الموجّه بيشوف الهدف على الخط بين الكلمتين. استنّوا تلميحه،
                  وبعدها فريقكم بيخمّن المكان.
                </p>
              </>
            )}
          </div>
          <Spectrum
            left={g.spectrum.left}
            right={g.spectrum.right}
            target={showTarget ? g.targetCenter : undefined}
            zones={g.zones}
          />
          <div className="wave-actions">
            {g.role === "guide" && (
              <Button onClick={() => void act({ type: "clueReady" })}>
                قلت التلميح — افتح التخمين
              </Button>
            )}
            {host && g.role !== "guide" && (
              <Button
                kind="secondary"
                onClick={() => void act({ type: "clueReady" })}
              >
                تخطّي التلميح — افتح التخمين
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
                <h2>وين الهدف برايكم؟</h2>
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
                  الموجّه هو {name(g.guide)}. الفريق بيتشاور وبيختار مكان
                  عالخط.
                </p>
              </>
            )}
          </div>
          <Spectrum
            left={g.spectrum.left}
            right={g.spectrum.right}
            target={showTarget ? g.targetCenter : undefined}
            zones={g.zones}
            interactive={g.role === "guesser"}
            value={guessValue}
            onChange={setGuessValue}
          />
          {g.role === "guesser" && (
            <div className="wave-actions">
              <Button
                onClick={() =>
                  void act({ type: "guess", target: guessValue })
                }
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
              الهدف كان عند <b>{g.targetCenter}</b>
            </p>
          </div>
          <Spectrum
            left={g.spectrum.left}
            right={g.spectrum.right}
            target={g.targetCenter}
            guess={g.guess}
            zones={g.zones}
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
            <span>المركز ٣ نقاط · قريب ٢ · الطرف ١</span>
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

      {g.phase === "waveTie" && (
        <>
          <div className="answer-reveal">
            <p>النتيجة</p>
            <h2>تعادل الفرق! {g.teamScores[0]} — {g.teamScores[1]}</h2>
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
