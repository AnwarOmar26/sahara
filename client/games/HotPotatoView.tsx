import { useEffect, useMemo, useState } from "react";
import { Bomb, Heart, Megaphone } from "lucide-react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };

export default function HotPotatoView({ room, act, name }: Props) {
  const g = room.game;
  const id = room.selfId;
  const host = id === room.hostId;
  const [clock, setClock] = useState(() => Date.now());
  const [offset, setOffset] = useState(
    () => (room.serverTime || Date.now()) - Date.now(),
  );
  useEffect(() => {
    setOffset((room.serverTime || Date.now()) - Date.now());
  }, [room.serverTime]);
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  const serverNow = clock + offset;
  const wait = g.passAt
    ? Math.max(0, Math.ceil((g.passAt - serverNow) / 1000))
    : 0;
  const canPass =
    g.phase === "play" && g.isHolder && g.aliveHere && wait === 0;
  const targets: string[] = useMemo(
    () => (Array.isArray(g.targets) ? g.targets : []),
    [g.targets],
  );
  const history: any[] = useMemo(
    () => (Array.isArray(g.history) ? g.history.slice(-5).reverse() : []),
    [g.history],
  );
  const participants: string[] = room.match?.participants || [];

  return (
    <div className="hotpotato">
      <div className="hotpotato-status">
        <span className="pill">الجولة {g.round}</span>
        <span className="pill">{g.livesSetting} قلوب للاعب</span>
        <span className="pill">قنبلة {g.speedLabel}</span>
        <span className="pill">وقت مخفي</span>
      </div>

      {g.phase === "play" && (
        <>
          <div
            className={
              g.isHolder ? "hotpotato-hero holder" : "hotpotato-hero"
            }
          >
            <div className="hotpotato-bomb" aria-hidden="true">
              <img src="/art/hotpotato.svg" alt="" width="110" height="110" />
            </div>
            <div>
              {g.isHolder ? (
                <>
                  <span className="gold">القنبلة عندك!</span>
                  <h2>خلّص التحدّي ومرّرها قبل ما تنفجر</h2>
                </>
              ) : (
                <>
                  <span className="gold">القنبلة دوّارة</span>
                  <h2>{name(g.holder)} ماسك القنبلة هلّق</h2>
                </>
              )}
              <p>
                {g.isHolder
                  ? "الوقت سرّ! جهّز حالك، ولمّا تفتح الخانة اختار مين بتمرّرها إله."
                  : `استنّى دورك بهدوء وراقب ${name(g.holder)}… ما حدى بيعرف وقّت الانفجار.`}
              </p>
            </div>
          </div>

          {g.challenge && (
            <div className="hotpotato-challenge panel">
              <span className="pill">
                <Megaphone size={14} /> {g.challenge.title}
              </span>
              <h3>
                {g.isHolder
                  ? "تحدّيك"
                  : `تحدّي ${name(g.holder)}`}
              </h3>
              <p>{g.challenge.text}</p>
              <small className="muted">
                التحدّي للتسلية — الرفقة هي اللي بتحكم إذا خلّصه!
              </small>
            </div>
          )}

          {g.isHolder && g.aliveHere && (
            <div className="hotpotato-pass panel">
              {wait > 0 ? (
                <div className="notice">
                  <h3>
                    <Bomb size={18} /> استنّى {wait} ثواني
                  </h3>
                  <p>
                    خُد نفس واقرأ التحدّي. بفتح لك التمرير بعد ثواني قليلة.
                  </p>
                </div>
              ) : (
                <div className="notice ready">
                  <h3>
                    <Bomb size={18} /> جاهز! مرّرها بسرعة
                  </h3>
                  <p>اختار لاعب متصل من تحت.</p>
                </div>
              )}
              <div className="options hotpotato-targets">
                {targets.length === 0 ? (
                  <p className="muted">
                    ما في لاعب متصل تاني هلّق. استنّى حدى يرجع…
                  </p>
                ) : (
                  targets.map((p) => (
                    <Button
                      key={p}
                      kind="option"
                      disabled={!canPass}
                      onClick={() => void act({ type: "pass", target: p })}
                    >
                      {name(p)}
                    </Button>
                  ))
                )}
              </div>
            </div>
          )}

          {!g.isHolder && g.aliveHere && (
            <p className="notice hotpotato-wait">
              إنت باللعبة. لمّا توصلك القنبلة بتشوف تحدّيك وتقدر تمرّرها.
            </p>
          )}
          {!g.aliveHere && id && (
            <p className="muted">
              إنت خارج اللعبة. راقب الباقيين وشجّعهم!
            </p>
          )}
          {!id && (
            <p className="muted">
              شاشة العرض — اللاعبون عم يمرّروا القنبلة على تلفوناتهم.
            </p>
          )}
        </>
      )}

      {g.phase === "play" && (
        <div className="hotpotato-players panel">
          <h3>القلوب</h3>
          <div className="hotpotato-lives">
            {participants.map((p) => {
              const left = g.lives[p] ?? 0;
              return (
                <div
                  key={p}
                  className={`hotpotato-life ${left <= 0 ? "out" : ""} ${p === g.holder ? "holding" : ""}`}
                >
                  <span>{name(p)}</span>
                  <span className="hearts" aria-label={`${left} قلوب`}>
                    {left > 0 ? (
                      Array.from({ length: left }).map((_, i) => (
                        <Heart key={i} size={13} fill="currentColor" />
                      ))
                    ) : (
                      <small>خرج</small>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {g.phase === "boom" && g.lastBoom && (
        <>
          <div className="hotpotato-boom panel">
            <span className="hotpotato-boom-mark">بوم!</span>
            <h2>القنبلة انفجرت عند {name(g.lastBoom.player)}</h2>
            <p>
              {g.lastBoom.eliminated
                ? `${name(g.lastBoom.player)} خسر آخر قلب وخرج من اللعبة!`
                : `${name(g.lastBoom.player)} خسر قلب. ضلّ معه ${g.lastBoom.livesLeft}.`}
            </p>
            <div className="hotpotato-lives">
              {participants.map((p) => {
                const left = g.lives[p] ?? 0;
                return (
                  <div
                    key={p}
                    className={`hotpotato-life ${left <= 0 ? "out" : ""} ${g.lastBoom.player === p ? "blown" : ""}`}
                  >
                    <span>{name(p)}</span>
                    <span className="hearts" aria-label={`${left} قلوب`}>
                      {left > 0 ? (
                        Array.from({ length: left }).map((_, i) => (
                          <Heart key={i} size={13} fill="currentColor" />
                        ))
                      ) : (
                        <small>خرج</small>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
            {host ? (
              <Button onClick={() => void act({ type: "next" })}>
                كمّل اللعبة
              </Button>
            ) : (
              <p className="muted">
                ناطرين المضيف يكمّل، أو بيكمّل لحاله بعد ثواني.
              </p>
            )}
          </div>
        </>
      )}

      {g.phase === "reveal" && g.winner && (
        <>
          <div className="answer-reveal">
            <p>النتيجة</p>
            <h2>{name(g.winner)} ربح!</h2>
            <p>آخر واحد ضلّ معه قلب. مبروك!</p>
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

      {g.phase === "reveal" &&
        g.lastBoom &&
        g.winner &&
        g.lastBoom.player !== g.winner && (
          <div className="notice">
            <h3>آخر انفجار</h3>
            <p>
              {name(g.lastBoom.player)}{" "}
              {g.lastBoom.eliminated
                ? `خرج من اللعبة`
                : `خسر آخر قلب`}
              .
            </p>
          </div>
        )}

      {(g.phase === "play" || g.phase === "boom") && history.length > 0 && (
        <div className="hotpotato-history panel">
          <h3>سجل الانفجارات</h3>
          <ul>
            {history.map((h: any, i: number) => (
              <li key={`${h.at}-${i}`}>
                <span>جولة {h.round}</span>
                <b>{name(h.player)}</b>
                <small>
                  {h.eliminated
                    ? "خرج من اللعبة"
                    : `ضلّ معه ${h.livesLeft} قلوب`}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
