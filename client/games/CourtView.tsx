import { Gavel, Scale, Shield, Users, Megaphone } from "lucide-react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };

const roleLabel: Record<string, string> = {
  judge: "القاضي",
  prosecutor: "محامي الاتهام",
  defense: "محامي الدفاع",
  defendant: "المتهم",
  juror: "هيئة المحكمة",
  spectator: "شاشة العرض",
};

const roleHint: Record<string, string> = {
  judge:
    "إنت القاضي: نظّم الجلسة وخلّي الطرفين يحكوا، ولمّا يخلص الكلام افتح تصويت هيئة المحكمة.",
  prosecutor:
    "إنت محامي الاتهام: حاول تقنع هيئة المحكمة إن الأدلة تثبت إن المتهم مجرم.",
  defense:
    "إنت محامي الدفاع: قدّم رواية بديلة تبرّئ المتهم وبيّن ضعف الأدلة.",
  defendant:
    "إنت المتهم: اسمع الأدلة ودافع عن حالك بآخر كلمة مقنعة.",
  juror:
    "إنت من هيئة المحكمة: اسمع الطرفين، وبعدين صوّت بسرّية: مجرم ولا بريء؟",
  spectator: "شاشة العرض — الجلسة عم تمشي على تلفونات اللاعبين.",
};

export default function CourtView({ room, act, name }: Props) {
  const g = room.game;
  const host = room.selfId === room.hostId;
  const roleOf = (pid: string) => {
    if (pid === g.roles.judge) return "judge";
    if (pid === g.roles.prosecutor) return "prosecutor";
    if (pid === g.roles.defense) return "defense";
    if (pid === g.roles.defendant) return "defendant";
    if (g.jury.includes(pid)) return "juror";
    return "spectator";
  };

  return (
    <div className="court">
      <div className="court-status">
        <span className="pill">
          <Scale size={14} /> الجلسة {g.round} من {g.rounds}
        </span>
        <span className="pill">دورك: {roleLabel[g.role] || g.role}</span>
      </div>

      <div className="court-case panel">
        <span className="pill">
          <Scale size={14} /> القضية
        </span>
        <h2>{g.case.title}</h2>
        <p className="court-charge">
          <b>التهمة:</b> {g.case.charge}
        </p>
        <div className="court-evidence">
          <h3>الأدلة</h3>
          <ol>
            {g.case.evidence.map((line: string, i: number) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </div>
      </div>

      <div className="court-roster panel">
        <h3>
          <Users size={15} /> أدوار الجلسة
        </h3>
        <div className="court-role-chips">
          {(["judge", "prosecutor", "defense", "defendant"] as const).map(
            (r) => (
              <div
                key={r}
                className={`court-role-chip role-${r} ${g.roles[r] === room.selfId ? "own" : ""}`}
              >
                <small>{roleLabel[r]}</small>
                <b>{name(g.roles[r])}</b>
              </div>
            ),
          )}
        </div>
        <div className="court-jury-row">
          <small>هيئة المحكمة</small>
          <div className="court-jury-chips">
            {g.jury.map((p: string) => (
              <span
                key={p}
                className={p === room.selfId ? "juror own" : "juror"}
              >
                {name(p)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className={`court-myrole role-${g.role}`}>
        <h3>
          <Gavel size={16} /> {roleLabel[g.role] || g.role}
          {room.selfId && g.role !== "spectator" ? " · إنت" : ""}
        </h3>
        <p>{roleHint[g.role] || roleHint.spectator}</p>
      </div>

      {g.phase === "courtOpen" && (
        <div className="court-actions panel">
          {g.role === "judge" && (
            <>
              <p>
                <Megaphone size={16} /> خلّي الاتهام والدفاع يحكوا بصوت عالي
                قدّام الكل، وبعدين افتح التصويت.
              </p>
              {g.canOpenVote && (
                <Button onClick={() => void act({ type: "openVote" })}>
                  افتح تصويت هيئة المحكمة
                </Button>
              )}
            </>
          )}
          {g.role !== "judge" && room.selfId && (
            <p className="muted">
              {g.role === "juror"
                ? "استمع للطرفين بهدوء… القاضي رح يفتح التصويت لمّا يخلص الكلام."
                : "احكي وترافع بصوت عالي. القاضي رح يفتح التصويت لمّا يخلص الكلام."}
            </p>
          )}
          {!room.selfId && (
            <p className="muted">
              شاشة العرض — القضية والأدلة ظاهرة للكل.
            </p>
          )}
        </div>
      )}

      {g.phase === "courtVote" && (
        <div className="court-actions panel">
          <div className="court-vote-status">
            <span className="pill">
              <Shield size={14} /> أصوات هيئة المحكمة: {g.votesReceived} /{" "}
              {g.juryTotal}
            </span>
          </div>
          {g.canVote && (
            <>
              <p>
                <b>شو حكمك؟</b> اختار بسرّية — ما حدى بيشوف صوتك غير بعد إعلان
                الحكم.
              </p>
              <div className="court-vote-grid">
                <Button
                  kind="danger"
                  onClick={() =>
                    void act({ type: "vote", verdict: "guilty" })
                  }
                >
                  <Gavel size={18} /> مجرم
                </Button>
                <Button
                  kind="option"
                  onClick={() =>
                    void act({ type: "vote", verdict: "innocent" })
                  }
                >
                  <Shield size={18} /> بريء
                </Button>
              </div>
            </>
          )}
          {g.isJuror && g.voted && (
            <p className="success">
              صوّتك مسجّل بسرّية. ناطرين باقي هيئة المحكمة.
            </p>
          )}
          {room.selfId && g.role !== "juror" && (
            <p className="muted">
              هيئة المحكمة عم تصوّت بسرّية هلّق. استنّوا الحكم.
            </p>
          )}
          {!room.selfId && (
            <p className="muted">
              شاشة العرض — هيئة المحكمة عم تصوّت بسرّية.
            </p>
          )}
        </div>
      )}

      {g.phase === "courtVerdict" && (
        <>
          <div className="answer-reveal court-verdict">
            <p>الحكم</p>
            <h2>{g.verdict === "guilty" ? "مجرم!" : "بريء!"}</h2>
            <p>
              {g.tie
                ? "تعادل الأصوات — الشك بيفيد المتهم فطلع بريء."
                : g.verdict === "guilty"
                  ? "هيئة المحكمة اقتنعت بأدلة الاتهام."
                  : "هيئة المحكمة شافت إن الأدلة مش كافية."}
            </p>
          </div>
          <div className="court-vote-bars">
            {[
              {
                key: "guilty",
                label: "مجرم",
                value: g.counts.guilty,
                cls: "guilty",
              },
              {
                key: "innocent",
                label: "بريء",
                value: g.counts.innocent,
                cls: "innocent",
              },
            ].map((row) => {
              const total = g.counts.guilty + g.counts.innocent;
              const pct = total ? Math.round((row.value / total) * 100) : 0;
              const winner =
                g.verdict === row.key &&
                !(g.tie && row.key === "guilty");
              return (
                <div
                  key={row.key}
                  className={`court-vote-bar ${row.cls} ${winner ? "won" : ""}`}
                >
                  <div>
                    <b>{row.label}</b>
                    <span>
                      {row.value} صوت · {pct}%
                    </span>
                  </div>
                  <div className="court-vote-track" dir="ltr">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="court-voters panel">
            <h3>أصوات هيئة المحكمة</h3>
            <div className="court-voter-chips">
              {g.jury.map((j: string) => (
                <span
                  key={j}
                  className={`court-voter ${g.votes[j] || "none"}`}
                >
                  {name(j)} ·{" "}
                  {g.votes[j] === "guilty"
                    ? "مجرم"
                    : g.votes[j] === "innocent"
                      ? "بريء"
                      : "ما صوّت"}
                </span>
              ))}
            </div>
          </div>
          <div className="court-awards panel">
            <h3>نقاط هالجلسة</h3>
            {Object.entries<number>(g.roundPoints || {})
              .filter(([, points]) => points > 0)
              .map(([pid, points]) => (
                <div className="court-award" key={pid}>
                  <span>
                    {name(pid)} · {roleLabel[roleOf(pid)]}
                  </span>
                  <b>+{points}</b>
                </div>
              ))}
          </div>
          <ScoreList scores={g.scores} name={name} />
          {host ? (
            <Button onClick={() => void act({ type: "next" })}>
              {g.round >= g.rounds ? "اعلن النتيجة" : "الجلسة الجاية"}
            </Button>
          ) : (
            <p className="muted">ناطرين المضيف يكمل للجلسة الجاية.</p>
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
