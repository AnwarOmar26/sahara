import { useEffect, useState, type ReactNode } from "react";
export function Button({
  children,
  onClick,
  disabled = false,
  kind = "",
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  kind?: string;
  className?: string;
}) {
  return (
    <button
      className={`button ${kind} ${className}`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function Timer({
  deadline,
  serverTime,
}: {
  deadline?: number;
  serverTime: number;
}) {
  const [now, setNow] = useState(Date.now());
  const [offset, setOffset] = useState(serverTime - Date.now());
  useEffect(() => {
    setOffset(serverTime - Date.now());
  }, [serverTime]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  if (!deadline) return null;
  const left = Math.max(0, Math.ceil((deadline - now - offset) / 1000));
  return (
    <div
      className={`timer ${left <= 3 ? "urgent" : ""}`}
      role="timer"
      aria-label={`${left} ثانية`}
    >
      {left}
      <small>ثانية</small>
    </div>
  );
}
export function ScoreList({
  scores,
  name,
}: {
  scores: Record<string, number>;
  name: (id: string) => string;
}) {
  return (
    <div className="score-list">
      {Object.entries(scores || {})
        .sort((a, b) => b[1] - a[1])
        .map(([id, score]) => (
          <div key={id}>
            <span>{name(id)}</span>
            <b>{score}</b>
          </div>
        ))}
    </div>
  );
}
export const phases: Record<string, string> = {
  estimate: "خمّن الرقم",
  wager: "حطّ مصرياتك",
  question: "وقت السؤال",
  answer: "وقت الجواب",
  write: "اكتب كذبتك",
  vote: "وقت التصويت",
  revote: "تعادل بالتصويت",
  guess: "التخمين الأخير",
  draw: "وقت الرسم",
  talk: "اسألوا بعض",
  reveal: "وقت الكشف",
  voteResult: "نتيجة التصويت",
  voteTie: "تعادل بالتصويت",
  tie: "تعادل بالنقاط",
  ready: "جاهزين؟",
  roles: "توزيع الأدوار",
  play: "اللعب",
  accuse: "وقت الاتهام",
  boom: "بوم!",
  waveClue: "وقت التلميح",
  waveGuess: "وقت التخمين",
  waveReveal: "الكشف",
  waveTie: "تعادل الفريقين",
  laughWrite: "اكتب جوابك",
  laughVote: "مبارزة التصويت",
  laughVoteRunoff: "جولة فاصلة بالتصويت",
  laughVoteResult: "نتيجة المبارزة",
  laughRoundReveal: "نتيجة الجولة",
  courtProsecution: "مرافعة الاتهام",
  courtDefense: "مرافعة الدفاع",
  courtDefendant: "كلمة المتهم",
  courtVote: "تصويت هيئة المحكمة",
  courtVerdict: "الحكم",
  msgReady: "الجاهزية والشرح",
  msgClue: "كتابة التلاخيص السرّية",
  msgGuess: "التخمين والاعتراض",
  msgReveal: "كشف الرسالة",
  msgFinished: "النتيجة النهائية",
  msgTie: "تعادل الفريقين",
  missionPlay: "وقت المهمّات السرّية",
  missionReveal: "كشف المهمّات",
  qPlaying: "وقت التخمين",
  qResults: "النتيجة",
  turn: "دور الشرح",
  between: "استراحة بين الأدوار",
  teamTie: "تعادل الفريقين",
  intro: "ليلة التعارف",
  day: "النهار",
  night: "الليل",
  nightResult: "نتيجة الليل",
  eliminated: "نتيجة الإقصاء",
  pick: "اسحبوا سؤال",
  auctionBid: "المزاد",
  auctionAnswer: "وقت التعداد",
  buzzerReady: "الجرس مفتوح",
  buzzerJudge: "قرار الحكم",
  comebackSteal: "فرصة الفريق التاني",
  result: "نتيجة المباراة",
};
export const roleNames: Record<string, string> = {
  godfather: "العرّاب",
  mafia: "مافيا",
  doctor: "الدكتور",
  mayor: "العمدة السري",
  vigilante: "القنّاص",
  citizen: "مواطن",
};
