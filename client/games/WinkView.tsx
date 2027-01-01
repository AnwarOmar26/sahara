import { useEffect, useState } from "react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };

const reasonText = (reason: string) =>
  reason === "accused_killer"
    ? "البرّاء عرفوا القاتل!"
    : reason === "killer_eliminated"
      ? "القاتل انشال!"
      : reason === "only_one_innocent"
        ? "ما ضلّ غير برّي واحد!"
        : "خلص وقّت الجولة!";

export default function WinkView({ room, act, name }: Props) {
  const g = room.game;
  const id = room.selfId;
  const host = id === room.hostId;
  const playing = room.match.participants.includes(id);
  const alive = g.alive.includes(id);
  const [accuseOpen, setAccuseOpen] = useState(false);

  useEffect(() => {
    setAccuseOpen(false);
  }, [g.phase, g.accusation?.id, g.accusationsStarted, g.eliminated.length]);

  const others = g.alive.filter((p: string) => p !== id);
  const restricted = Boolean(g.accuseAfterFirst && g.eliminated.length === 0);
  const noAttemptsLeft =
    g.mode === "double" &&
    (g.accusationsStarted >= g.maxAccusations || g.accusationUsedByYou);
  const accuseDisabled =
    restricted ||
    noAttemptsLeft ||
    (g.mode === "double" && g.alive.length < 3) ||
    !playing ||
    !alive ||
    !g.canStartAccusation;
  const accusation = g.accusation;

  return (
    <div className="wink">
      <div className="wink-status">
        <span className="pill">
          أحياء: {g.alive.length} / {g.total}
        </span>
        {g.timerMinutes > 0 && (
          <span className="pill">وقّت الجولة: {g.timerMinutes} د</span>
        )}
        <span className="pill">
          {g.mode === "double" ? "اتهام مزدوج" : "اتهام فردي"}
        </span>
        <span className="pill">
          اتهامات مزدوجة: {g.accusationsStarted} / {g.maxAccusations}
        </span>
      </div>

      {g.phase === "roles" && (
        <>
          <div className="question">
            <span>توزيع الأدوار</span>
            <h2>كل واحد يشوف دوره بهدوء</h2>
            <p>
              واحد منكم هو القاتل. ما تفرجي حدى على الشاشة، وضغط «فهمت دوري»
              لمّا تخلص. كل اللاعبين الأحياء بيمشوا على نفس القواعد: يفتحوا
              اتهام، ينضمّوا، يختاروا مشتبه، أو يسجّلوا حالهم كضحية — بغضّ
              النظر عن الدور السري.
            </p>
          </div>
          {playing && !g.confirmed && g.role && (
            <details className="secret wink-role">
              <summary>اضغط لتشوف دورك بسرعة</summary>
              <h2>{g.role === "killer" ? "إنت القاتل" : "إنت برّي"}</h2>
              <p>
                {g.role === "killer"
                  ? "غمز بهدوء للضحية. البرّي إذا شاف الغمزة بيقول انقتلت بعد ٥ ثواني. إنت كمان بتقدر تفتح اتهام أو تنضم لإتهام أو تسجّل حالك كضحية بنفس القواعد — بس إذا انشلت بينتهي دورك لصالح البرّاء، فخبّي دورك!"
                  : "استنّى الغمزة. إذا شفت القاتل بيغمز عليك، استنّى ٥ ثواني وضغط «انقتلت». وإنت بتقدر تفتح اتهام ضد مشتبهك أو تنضم لإتهام قائم."}
              </p>
            </details>
          )}
          {playing && (
            <div className="wink-confirm">
              {!g.confirmed ? (
                <Button onClick={() => void act({ type: "confirm" })}>
                  فهمت دوري
                </Button>
              ) : (
                <p className="success">تمام، دورك محفوظ. ناطرين الرفقة.</p>
              )}
              <p className="muted">
                جاهزين: {g.confirmedCount} / {g.total}
              </p>
            </div>
          )}
          {!playing && (
            <p className="muted">
              اللاعبون عم يشوفوا أدوارهم. {g.confirmedCount} / {g.total}{" "}
              جاهزين.
            </p>
          )}
        </>
      )}

      {g.phase === "play" && (
        <>
          <div className="question">
            <span>غمزة</span>
            <h2>القاتل عم يغمز بهدوء</h2>
            <p>
              {restricted
                ? "الاتهام بيفتح بعد أول انقتالة."
                : noAttemptsLeft
                  ? "خلص عدد الاتهامات المسموحة بهاللعبة — كمّلوا بالغمزات."
                  : "إذا شفت الغمزة، استنّى ٥ ثواني وبعدها اضغط «انقتلت». الاتهام متاح لكل اللاعبين الأحياء بنفس القواعد، وكل لاعب بيقدر يفتح اتهام مرة وحدة."}
            </p>
          </div>

          {playing && alive && g.role && (
            <details className="secret wink-role">
              <summary>تذكير بدوري</summary>
              <h3>{g.role === "killer" ? "إنت القاتل" : "إنت برّي"}</h3>
            </details>
          )}

          {playing && alive && (
            <div className="wink-controls">
              <div className="actions">
                <Button
                  kind="danger"
                  onClick={() => void act({ type: "die" })}
                >
                  انقتلت
                </Button>
                <Button
                  disabled={accuseDisabled}
                  onClick={() => {
                    if (g.mode === "double") {
                      void act({ type: "accuseStart" });
                    } else {
                      setAccuseOpen((v) => !v);
                    }
                  }}
                >
                  بدي اتّهم
                </Button>
              </div>
              {restricted && (
                <p className="muted">
                  الاتهام بيفتح بعد أول انقتالة.{" "}
                </p>
              )}
              {g.individualEndgame && (
                <p className="muted">من هلّق الاتهام فردي. إذا غلطت، بتطلع من الجولة.</p>
              )}
              {g.accusationCoolingDown && (
                <p className="muted">استنّوا شوي ليَفتح الاتهام من جديد.</p>
              )}
              {!restricted && noAttemptsLeft && (
                <p className="muted">
                  {g.accusationUsedByYou
                    ? "فتحت اتهامك مرة وحدة بهاللعبة — ما بتقدر تفتح تاني."
                    : `خلص عدد الاتهامات المسموحة (${g.maxAccusations}) بهاللعبة.`}
                </p>
              )}
              {accuseOpen && g.mode === "individual" && !accuseDisabled && (
                <div className="wink-accuse-list">
                  <h3>مين بتتّهم؟</h3>
                  <p className="muted">
                    اختيارك بيضلّ مخفي. إذا كان صح البرّاء بيفوزوا، وإذا كان غلط
                    إنت بتنشال من اللعبة (وإذا كان المتّهم هو القاتل بينتهي دورو
                    لصالح البرّاء). عندك محاولة وحدة بس!
                  </p>
                  <div className="options">
                    {others.map((p: string) => (
                      <Button
                        key={p}
                        kind="option"
                        onClick={() => {
                          setAccuseOpen(false);
                          void act({ type: "accuse", target: p });
                        }}
                      >
                        {name(p)}
                      </Button>
                    ))}
                  </div>
                  <Button
                    kind="secondary"
                    onClick={() => setAccuseOpen(false)}
                  >
                    رجوع
                  </Button>
                </div>
              )}
            </div>
          )}

          {playing && !alive && (
            <p className="notice">
              إنت خارج اللعبة. راقب الباقيين بهدوء وما تفشي أسرار.
            </p>
          )}
          {!playing && (
            <p className="muted">
              إنت متفرّج بهالجولة. اللعبة بتمرق على تلفونات اللاعبين.
            </p>
          )}

          <div className="wink-players">
            <h3>اللي بعدهم باللعبة</h3>
            <div className="wink-pills">
              {g.alive.map((p: string) => (
                <span className="pill" key={p}>
                  {name(p)}
                </span>
              ))}
            </div>
          </div>
          {g.eliminated.length > 0 && (
            <div className="wink-players">
              <h3>اللي خرجوا</h3>
              <div className="wink-pills">
                {g.eliminated.map((p: string) => (
                  <span className="pill out" key={p}>
                    {name(p)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {g.phase === "accuse" && accusation && (
        <>
          <div className="question">
            <span>اتهام</span>
            <h2>
              {accusation.accusers.length === 1
                ? `${name(accusation.initiator)} عم يتّهم — مين رح ينضم؟`
                : "الاتهام صار مزدوج"}
            </h2>
            <p>
              اختيارات جاهزة: {accusation.selectedCount} / 2. الاختيارات بتضلّ
              مخفية لحد ما يقدّموا التنين. الاتهام محدود بوقت ثابت ١٥ ثانية —
              الانضمام ما بيمدّده، وما في إلغاء بعد ما ينضم لاعب تاني.
            </p>
          </div>
          <div className="wink-pills">
            {accusation.accusers.map((p: string) => (
              <span className="pill" key={p}>
                {name(p)}
              </span>
            ))}
          </div>
          {playing && alive && accusation.canJoin && (
            <Button
              onClick={() =>
                void act({
                  type: "accuseJoin",
                  accusationId: accusation.id,
                })
              }
            >
              انضم للاتهام
            </Button>
          )}
          {playing && alive && accusation.canSelect && (
            <div className="wink-accuse-list">
              <h3>اختار مشتبهك بهدوء</h3>
              <div className="options">
                {others.map((p: string) => (
                  <Button
                    key={p}
                    kind="option"
                    onClick={() =>
                      void act({
                        type: "accuseSelect",
                        target: p,
                        accusationId: accusation.id,
                      })
                    }
                  >
                    {name(p)}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {playing &&
            alive &&
            accusation.accusers.includes(id) &&
            accusation.selected && (
              <p className="success">
                اخترت مشتبهك. اختيارك مخفي لحد ما يخلص الاتهام.
              </p>
            )}
          {playing && alive && accusation.canCancel && (
            <Button
              kind="secondary"
              onClick={() =>
                void act({
                  type: "accuseCancel",
                  accusationId: accusation.id,
                })
              }
            >
              إلغاء الاتهام
            </Button>
          )}
          {playing &&
            alive &&
            accusation.accusers.includes(id) &&
            accusation.accusers.length === 2 &&
            !accusation.selected && (
              <p className="muted">
                الاتهام صار مزدوج — اختار مشتبهك بسرعة قبل ما يخلص الوقت.
              </p>
            )}
          {(!playing || !alive) && (
            <p className="muted">
              ناطرين اللاعبين يكمّلوا الاتهام. الوقت بيمرق من فوق.
            </p>
          )}
        </>
      )}

      {g.phase === "reveal" && g.result && (
        <>
          <div className="answer-reveal">
            <p>النتيجة</p>
            <h2>
              {g.result.winnerSide === "innocents"
                ? "البرّاء ربحوا!"
                : "القاتل ربح!"}
            </h2>
            <p>{reasonText(g.result.reason)}</p>
            <p>
              القاتل كان: <b>{name(g.killer)}</b>
            </p>
          </div>
          {g.lastAccusation && !g.lastAccusation.aborted && (
            <div className="notice">
              <h3>
                {g.lastAccusation.success
                  ? "الاتهام كان صح"
                  : "الاتهام كان غلط"}
              </h3>
              {g.lastAccusation.accusers.map((p: string) => (
                <p key={p}>
                  {name(p)} اتّهم:{" "}
                  {g.lastAccusation.targets[p]
                    ? name(g.lastAccusation.targets[p])
                    : "ما اختار"}
                </p>
              ))}
            </div>
          )}
          <div className="wink-players">
            <h3>الأدوار</h3>
            <div className="wink-pills">
              {room.match.participants.map((p: string) => (
                <span className="pill" key={p}>
                  {name(p)} · {g.roles[p] === "killer" ? "القاتل" : "برّي"}
                </span>
              ))}
            </div>
          </div>
          <ScoreList scores={g.scores} name={name} />
          {host ? (
            <Button onClick={() => void act({ type: "finish" })}>
              اعلن النتيجة
            </Button>
          ) : (
            <p className="muted">ناطرين المضيف يعلن النتيجة.</p>
          )}
        </>
      )}

      {g.lastAccusation && g.phase === "play" && (
        <div className="notice">
          <h3>
            {g.lastAccusation.aborted
              ? "الاتهام انلغى"
              : g.lastAccusation.success
                ? "الاتهام كان صح"
                : "الاتهام كان غلط"}
          </h3>
          {g.lastAccusation.aborted ? (
            <p>ما انضم لاعب تاني للاتهام، فرجعنا عاللعب.</p>
          ) : (
            g.lastAccusation.accusers.map((p: string) => (
              <p key={p}>
                {name(p)} اتّهم:{" "}
                {g.lastAccusation.targets[p]
                  ? name(g.lastAccusation.targets[p])
                  : "ما اختار"}
              </p>
            ))
          )}
        </div>
      )}
    </div>
  );
}
