import { Check, ClipboardList, Lock, Target, Trophy } from "lucide-react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };

export default function MissionView({ room, act, name }: Props) {
  const g = room.game;
  const host = room.selfId === room.hostId;
  const id = room.selfId;
  const pct = g.total ? Math.round((g.completedCount / g.total) * 100) : 0;

  return (
    <div className="mission">
      <div className="mission-status">
        <span className="pill">
          <Target size={14} /> الجولة {g.round} من {g.rounds}
        </span>
        <span className="pill">
          <Lock size={13} /> مهمّات سرّية
        </span>
      </div>

      {g.phase === "missionPlay" && (
        <>
          {g.mission && id && (
            <div className="mission-secret panel">
              <div className="mission-art" aria-hidden="true">
                <img src="/art/mission.svg" alt="" width="96" height="96" />
              </div>
              <span className="pill">
                <Lock size={13} /> إنت بس شايفها
              </span>
              <p>مهمّتك السرّية</p>
              <h2>{g.mission.text}</h2>
              <small className="muted">
                ما تفرجي حدى على شاشتك. نفّذ مهمّتك بين الرفقة بهدوء، واضغط
                الزر لمّا تخلص — بلا ما تنكشف!
              </small>
            </div>
          )}

          {g.mission && id && !g.completed && (
            <div className="mission-actions panel">
              <p>
                <b>قد ما تقدر تنفّذها بسرّية.</b> لمّا تحسّ إنك خلّصتها، سجّل
                إنجازك.
              </p>
              <Button
                kind="option"
                onClick={() => void act({ type: "complete" })}
              >
                <Check size={18} /> خلصت المهمّة!
              </Button>
              <small className="muted">
                اللعبة على ثقة الرفقة: اضغط بس إذا نفّذت مهمّتك فعلاً.
              </small>
            </div>
          )}

          {g.mission && id && g.completed && (
            <p className="success mission-done">
              <Check size={18} /> سجّلت إنجازك! خفّف ضغطك وخلّي الباقيين
              يكمّلوا مهمّاتهم.
            </p>
          )}

          {!g.mission && id && (
            <p className="muted">
              إنت متفرّج بهالجولة. اللاعبون عم ينفّذوا مهمّاتهم السرّية بهدوء.
            </p>
          )}

          {!id && (
            <div className="mission-display panel">
              <div className="mission-art" aria-hidden="true">
                <img src="/art/mission.svg" alt="" width="110" height="110" />
              </div>
              <h2>كل لاعب عنده مهمّة سرّية!</h2>
              <p>
                المهمّات مخفية على التلفونات. راقبوا حركات الرفقة… لمّا يخلص
                الوقت بتنكشف كل المهمّات!
              </p>
            </div>
          )}

          <div className="mission-progress panel">
            <div className="mission-progress-head">
              <span>
                <ClipboardList size={15} /> خلّصوا {g.completedCount} من{" "}
                {g.total} مهمّة
              </span>
              <b>{pct}%</b>
            </div>
            <div className="mission-progress-track" dir="ltr">
              <i style={{ width: `${pct}%` }} />
            </div>
            <small className="muted">
              لمّا يخلّص الكل بتنكشف المهمّات فوراً، وإلا بتنكشف لمّا يخلص
              الوقت.
            </small>
          </div>

          <div className="mission-tips">
            <p>
              <strong>تذكير:</strong> لفّوا على بعض، احكوا واعملوا أشياء
              طبيعية. راقبوا الرفقة — يمكن حدا عم يحاول يخلّيك تقول كلمة معينة!
            </p>
          </div>
        </>
      )}

      {g.phase === "missionReveal" && (
        <>
          <div className="answer-reveal">
            <p>خلص وقت المهمّات</p>
            <h2>
              {g.completedCount === g.total
                ? "الكل خلّص مهمّته!"
                : g.completedCount === 0
                  ? "ولا واحد سجّل إنجازه!"
                  : `شوفوا مين خلّص مهمّته!`}
            </h2>
            <p>
              المهمّات صارت علنية — كل مهمّة منجزة أعطت صاحبها نقطة.
            </p>
          </div>

          <div className="mission-reveal-list panel">
            <h3>
              <Trophy size={15} /> المهمّات السرّية
            </h3>
            {g.missions.map((m: any) => (
              <div
                key={m.player}
                className={`mission-row ${m.completed ? "done" : "missed"} ${m.player === id ? "own" : ""}`}
              >
                <div className="mission-row-head">
                  <b>{name(m.player)}</b>
                  <span className={`mission-badge ${m.completed ? "done" : "missed"}`}>
                    {m.completed ? "خلّصها +١" : "ما لحق"}
                  </span>
                </div>
                <p>{m.text}</p>
              </div>
            ))}
          </div>

          <ScoreList scores={g.scores} name={name} />
          {host ? (
            <Button onClick={() => void act({ type: "next" })}>
              {g.round >= g.rounds ? "اعلن النتيجة" : "الجولة الجاية"}
            </Button>
          ) : (
            <p className="muted">ناطرين المضيف يكمل.</p>
          )}
        </>
      )}

      {g.phase === "tie" && (
        <>
          <ScoreList scores={g.scores} name={name} />
          <p className="muted">تعادل بالنقاط — المضيف بيحسم الفايز من تحت.</p>
        </>
      )}
    </div>
  );
}
