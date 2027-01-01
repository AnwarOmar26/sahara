import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RotateCcw,
  ShieldAlert,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { Button } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };
type Keyword = { number: number; id: string; word: string };

const teamName = (team: number) => `فريق ${team + 1}`;

const roleLabel: Record<string, string> = {
  sender: "المرسل",
  teammate: "رفيق بالفريق",
  interceptor: "اعتراض",
  spectator: "متفرّج",
};

const outcomeReasons: Record<string, string> = {
  threshold: "وصل فريق لهدف الاعتراضين أو استغل فشل رسالتين عند الخصم.",
  threshold_tiebreak:
    "الفريقين حقّقوا شرط الفوز بنفس الجولة، والترتيب الحاسم (اعتراضات، فشل الخصم، رسائل ناجحة) حسمها.",
  shared_threshold:
    "الفريقين حقّقوا شرط الفوز بنفس الجولة وتعادلوا بكل المقاييس — الفوز مشترك!",
  max_rounds_tiebreak:
    "خلصت الجولات القصوى، والترتيب الحاسم (اعتراضات، فشل الخصم، رسائل ناجحة) حدّد الفايز.",
  shared_max_rounds_tie:
    "خلصت الجولات القصوى والتعادل تام بكل المقاييس — الفوز مشترك بين الفريقين!",
};

function SequenceChips({
  sequence,
  empty = "؟",
}: {
  sequence: number[] | null | undefined;
  empty?: string;
}) {
  if (!sequence || sequence.length === 0)
    return <span className="message-seq-empty">{empty}</span>;
  return (
    <span className="message-inline-sequence" dir="ltr">
      {sequence.map((number, index) => (
        <span
          key={index}
          className="message-sequence-chip"
          data-sequence-number={number}
        >
          {number}
        </span>
      ))}
    </span>
  );
}

function SequenceSelector({
  value,
  onChange,
  disabled = false,
  label,
}: {
  value: number[];
  onChange: (next: number[]) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div className="message-selector">
      <div className="message-seq-slots" aria-label={`${label}: التسلسل المختار`}>
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className={`message-seq-slot ${value[index] ? "filled" : ""}`}
          >
            {value[index] ?? index + 1}
          </span>
        ))}
      </div>
      <div className="message-seq-grid" role="group" aria-label={label}>
        {[1, 2, 3, 4].map((number) => {
          const used = value.includes(number);
          return (
            <button
              key={number}
              type="button"
              className={`message-seq-btn ${used ? "used" : ""}`}
              data-seq-number={number}
              aria-pressed={used}
              aria-label={`رقم ${number}`}
              disabled={disabled || used || value.length >= 3}
              onClick={() => onChange([...value, number])}
            >
              {number}
            </button>
          );
        })}
      </div>
      {value.length > 0 && (
        <div className="message-seq-actions">
          <button
            type="button"
            className="message-seq-tool"
            disabled={disabled || value.length === 0}
            onClick={() => onChange(value.slice(0, -1))}
          >
            <RotateCcw size={14} /> تراجع
          </button>
          <button
            type="button"
            className="message-seq-tool"
            disabled={disabled}
            onClick={() => onChange([])}
          >
            مسح الكل
          </button>
        </div>
      )}
    </div>
  );
}

function KeywordBoard({ keywords }: { keywords: Keyword[] }) {
  return (
    <div className="message-keywords-grid">
      {keywords.map((keyword) => (
        <div
          className="message-keyword"
          key={keyword.number}
          data-keyword-number={keyword.number}
        >
          <span className="message-keyword-number">{keyword.number}</span>
          <b>{keyword.word}</b>
        </div>
      ))}
    </div>
  );
}

function ClueCards({ clues }: { clues: string[] | null | undefined }) {
  if (!clues)
    return (
      <p className="muted message-no-clues">
        ما وصلت تلاخيص لهالرسالة — المرسل ما كتبها قبل انتهاء الوقت.
      </p>
    );
  return (
    <div className="message-clues-public">
      {clues.map((clue, index) => (
        <div className="message-clue-card" key={index}>
          <span className="message-clue-index">{index + 1}</span>
          <b>{clue}</b>
        </div>
      ))}
    </div>
  );
}

function HistoryPanel({
  history,
  name,
}: {
  history: any[];
  name: (id: string) => string;
}) {
  const sorted = [...(history || [])].reverse();
  return (
    <div className="message-history panel">
      <div className="message-section-head">
        <h3>
          <KeyRound size={15} /> سجل التلاخيص والتسلسلات
        </h3>
        <span className="pill">{history.length} رسالة</span>
      </div>
      {sorted.length === 0 ? (
        <p className="muted">
          لسّا ما انكشفت رسائل. سجل التلاخيص والتسلسلات بيبني هون بعد كل كشف.
        </p>
      ) : (
        <div className="message-history-list">
          {sorted.map((entry: any) => (
            <div
              className={`message-history-item ${entry.intercepted ? "intercepted" : ""}`}
              key={entry.id}
              data-transmission-id={entry.id}
            >
              <div className="message-history-head">
                <b>الرسالة {entry.number}</b>
                <span>
                  جولة {entry.round} · {teamName(entry.activeTeam)}
                </span>
                {entry.sender && <span>المرسل: {name(entry.sender)}</span>}
                {entry.protected && (
                  <span className="message-protect-tag">محمية</span>
                )}
              </div>
              <div className="message-history-clues">
                {entry.clues ? (
                  entry.clues.map((clue: string, index: number) => (
                    <span key={index}>
                      {index + 1}. {clue}
                    </span>
                  ))
                ) : (
                  <span className="muted">ما في تلاخيص</span>
                )}
              </div>
              <div className="message-history-sequences">
                <span>
                  التسلسل الصحيح:{" "}
                  <SequenceChips sequence={entry.actualSequence} />
                </span>
                <span>
                  تخمين {teamName(entry.activeTeam)}:{" "}
                  <SequenceChips sequence={entry.activeGuess} empty="ما في" />
                </span>
                <span>
                  اعتراض {teamName(1 - entry.activeTeam)}:{" "}
                  <SequenceChips
                    sequence={entry.interceptGuess}
                    empty={entry.protected ? "محمية" : "ما في"}
                  />
                </span>
              </div>
              <div className="message-history-tags">
                <span
                  className={`message-tag ${entry.activeSuccess ? "good" : "bad"}`}
                >
                  {entry.activeSuccess ? "رسالة ناجحة" : "رسالة فاشلة"}
                </span>
                {entry.protected ? (
                  <span className="message-tag protected">
                    أول رسالة محمية
                  </span>
                ) : entry.intercepted ? (
                  <span className="message-tag intercepted">
                    اعتراض ناجح!
                  </span>
                ) : (
                  <span className="message-tag muted-tag">ما في اعتراض</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MessageTutorial({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<"" | "right" | "wrong">("");
  const [intercept, setIntercept] = useState<number[]>([]);
  const [interceptFeedback, setInterceptFeedback] = useState<
    "" | "right" | "wrong"
  >("");
  const exampleKeywords: Keyword[] = [
    { number: 1, id: "example-1", word: "تفاحة" },
    { number: 2, id: "example-2", word: "قطار" },
    { number: 3, id: "example-3", word: "شمس" },
    { number: 4, id: "example-4", word: "كتاب" },
  ];
  const exampleClues = ["سكة وحركة", "صفحات وقصة", "فاكهة حمراء"];
  const actual = [2, 4, 1];
  const check = () => {
    setFeedback(
      answer.length === 3 &&
        answer.every((value, index) => value === actual[index])
        ? "right"
        : "wrong",
    );
  };
  const checkIntercept = () => {
    setInterceptFeedback(
      intercept.length === 3 &&
        intercept.every((value, index) => value === actual[index])
        ? "right"
        : "wrong",
    );
  };
  return (
    <div className="modal-backdrop">
      <div
        className="modal message-tutorial"
        role="dialog"
        aria-modal="true"
        aria-labelledby="message-tutorial-title"
      >
        <div className="message-tutorial-head">
          <span className="pill">
            <Mail size={14} /> شرح تفاعلي
          </span>
          <div className="message-tutorial-head-actions">
            <button
              type="button"
              className="message-tutorial-skip"
              onClick={onClose}
            >
              تخطّي الشرح
            </button>
            <button
              type="button"
              className="message-tutorial-close"
              aria-label="إغلاق الشرح"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
        </div>
        <h2 id="message-tutorial-title">كيف تلعب الرسالة السرّية؟</h2>
        <div className="message-tutorial-steps" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <span key={index} className={step === index ? "active" : ""} />
          ))}
        </div>
        {step === 0 && (
          <div className="message-tutorial-body">
            <p>
              كل فريق عنده <b>٤ كلمات سرّية مرقّمة</b> من ١ لـ٤، ثابتة طول
              المباراة. هالكلمات خاصة بفريقك — الخصم ما بيشوفها أبداً.
            </p>
            <div className="message-tutorial-board">
              <span className="muted">مثال كلمات فريق (مش كلمات اللعبة):</span>
              <KeywordBoard keywords={exampleKeywords} />
            </div>
            <p>
              بالرسالة، <b>المرسل</b> بياخد سرّاً تسلسل من ٣ أرقام مختلفة (مثلاً
              2 ← 4 ← 1) وبيكتب <b>٣ تلاخيص</b> بالترتيب — تلميح لكل رقم. ممنوع
              التلميح يحتوي كلمات فريقكم السرّية أو أرقامها أو تشابه واضح منها.
            </p>
            <p>
              بعدها رفقة المرسل بيتناقشوا ويثبّتوا <b>تسلسل واحد</b>، وفريق
              الخصم بيحاول <b>يعترض</b> بنفس الوقت تسلسل خاص فيه بناءً على
              التلاخيص والتسلسلات السابقة. التخمينين سرّيين لحد الكشف.
            </p>
            <div className="message-tutorial-actions">
              <Button
                className="message-tutorial-next"
                onClick={() => setStep(1)}
              >
                جرّب مثال رسالة
              </Button>
            </div>
          </div>
        )}
        {step === 1 && (
          <div className="message-tutorial-body">
            <p>
              <b>مثال:</b> المرسل أخد التسلسل السرّي{" "}
              <SequenceChips sequence={actual} /> وكتب هالتلاخيص:
            </p>
            <ClueCards clues={exampleClues} />
            <div className="message-tutorial-note">
              <span>2: سكة وحركة → قطار</span>
              <span>4: صفحات وقصة → كتاب</span>
              <span>1: فاكهة حمراء → تفاحة</span>
            </div>
            <p>
              تخيّل إنك رفيق بالبثّ. شوف التلاخيص واختار التسلسل الصحيح:
            </p>
            <SequenceSelector
              value={answer}
              onChange={(next) => {
                setAnswer(next);
                setFeedback("");
              }}
              label="تسلسل المثال"
            />
            <div className="message-tutorial-actions">
              <Button
                className="message-tutorial-prev"
                kind="secondary"
                onClick={() => setStep(0)}
              >
                رجوع
              </Button>
              <Button
                className="message-tutorial-check"
                kind="option"
                disabled={answer.length !== 3}
                onClick={check}
              >
                تأكّد من الجواب
              </Button>
              {feedback && (
                <span
                  className={`message-tutorial-feedback ${feedback}`}
                  role="status"
                >
                  {feedback === "right"
                    ? "صحّ! 2 ← 4 ← 1. هيدا التسلسل اللي لازم يثبّتوه."
                    : "غلط — جرّب ترتيب تاني. تذكّر: التلاخيص بترتيب أرقام التسلسل."}
                </span>
              )}
              {feedback === "wrong" && answer.length === 3 && (
                <Button
                  className="message-tutorial-reset"
                  kind="secondary"
                  onClick={() => {
                    setAnswer([]);
                    setFeedback("");
                  }}
                >
                  <RotateCcw size={15} /> جرّب من جديد
                </Button>
              )}
              {feedback === "right" && (
                <Button
                  className="message-tutorial-next"
                  onClick={() => setStep(2)}
                >
                  جرّب دور الاعتراض
                </Button>
              )}
            </div>
          </div>
        )}
        {step === 2 && (
          <div className="message-tutorial-body">
            <p>
              <b>الاعتراض:</b> فريق الخصم شاف نفس التلاخيص وسجل الرسائل السابقة،
              وعنده تخمين واحد سرّي. جرّب اختار التسلسل الصحيح:
            </p>
            <SequenceSelector
              value={intercept}
              onChange={(next) => {
                setIntercept(next);
                setInterceptFeedback("");
              }}
              label="اعتراض المثال"
            />
            <div className="message-tutorial-actions">
              <Button
                className="message-tutorial-check-intercept"
                kind="option"
                disabled={intercept.length !== 3}
                onClick={checkIntercept}
              >
                ابعت الاعتراض
              </Button>
              {interceptFeedback && (
                <span
                  className={`message-tutorial-feedback ${interceptFeedback}`}
                  role="status"
                >
                  {interceptFeedback === "right"
                    ? "اعتراض ناجح! بس تذكّر: أول رسالة من كل فريق محمية من الاعتراض."
                    : "مو هيدا التسلسل. جرّب ترتيب تاني أو رجّع للتلاخيص."}
                </span>
              )}
            </div>
            <div className="message-tutorial-rules">
              <p>
                <b>لتحسم المباراة:</b> اعتراضان ناجحان بيربّحوا فريق الاعتراض.
                فشل رسالتين لفريق بيعطي الفريق التاني الفوز — بس بعد جولة
                مزدوجة كاملة (كل فريق بياخد فرصته). ما في اختيار فايز من
                المضيف: إذا ما انحسمت بالحد الأقصى للجولات، الترتيب: اعتراضات
                أكتر، فشل أكتر للخصم، رسائل ناجحة أكتر، فشل أقل، والتعادل التام
                فوز مشترك.
              </p>
              <p>
                <b>الخصوصية:</b> كلمات فريقك والتسلسل السرّي وتخمينات الفريقين
                بتضل مخفية لحد وقت الكشف. استعمل أزرار «اظهر / خبّي» بسهولة.
              </p>
            </div>
            <div className="message-tutorial-actions">
              <Button
                className="message-tutorial-prev"
                kind="secondary"
                onClick={() => setStep(1)}
              >
                رجوع
              </Button>
              <Button className="message-tutorial-next" onClick={onClose}>
                فهمت، يلّا نلعب!
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MessageView({ room, act, name }: Props) {
  const g = room.game;
  const host = room.selfId === room.hostId;
  const [clueTexts, setClueTexts] = useState<string[]>(["", "", ""]);
  const [guessSeq, setGuessSeq] = useState<number[]>([]);
  const [interceptSeq, setInterceptSeq] = useState<number[]>([]);
  const [showKeywords, setShowKeywords] = useState(false);
  const [showSequence, setShowSequence] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setClueTexts(["", "", ""]);
    setGuessSeq([]);
    setInterceptSeq([]);
    setShowKeywords(false);
    setShowSequence(false);
    setBusy(false);
  }, [g.transmissionId]);

  useEffect(() => {
    setGuessSeq([]);
    setInterceptSeq([]);
    setShowSequence(false);
  }, [g.phase]);

  const run = async (action: any) => {
    if (busy) return { ok: false };
    setBusy(true);
    try {
      const result: any = await act(action);
      if (result?.ok === false) return result;
      return result;
    } finally {
      setBusy(false);
    }
  };

  const active = Number(g.activeTeam);
  const role = g.role as string;
  const reveal = g.reveal;
  const protectedTransmission = !!g.protectedTransmission;
  const clueReady =
    clueTexts.length === 3 &&
    clueTexts.every((text) => text.trim().length >= 2) &&
    !busy;

  const submitClues = async (event: FormEvent) => {
    event.preventDefault();
    if (!clueReady) return;
    const result = await run({
      type: "clue",
      transmissionId: g.transmissionId,
      clues: clueTexts.map((text) => text.trim()),
    });
    if (result?.ok !== false) setClueTexts(["", "", ""]);
  };

  const submitGuess = async () => {
    if (guessSeq.length !== 3 || !g.canGuess || busy) return;
    const result = await run({
      type: "guess",
      transmissionId: g.transmissionId,
      sequence: guessSeq,
    });
    if (result?.ok !== false) setGuessSeq([]);
  };

  const submitIntercept = async () => {
    if (interceptSeq.length !== 3 || !g.canIntercept || busy) return;
    const result = await run({
      type: "intercept",
      transmissionId: g.transmissionId,
      sequence: interceptSeq,
    });
    if (result?.ok !== false) setInterceptSeq([]);
  };

  const teamKeywordsPanel = () => {
    if (!g.myTeamKeywords) return null;
    return (
      <div className="message-private panel">
        <div className="message-section-head">
          <h3>
            <Lock size={15} /> كلمات {teamName(Number(g.myTeam))} السرّية
          </h3>
          <button
            type="button"
            className="message-private-toggle"
            data-private="keywords"
            aria-pressed={showKeywords}
            onClick={() => setShowKeywords((value) => !value)}
          >
            {showKeywords ? (
              <>
                <EyeOff size={16} /> خبّي الكلمات
              </>
            ) : (
              <>
                <Eye size={16} /> اظهر كلماتنا السرّية
              </>
            )}
          </button>
        </div>
        {showKeywords ? (
          <div className="message-keywords-visible">
            <KeywordBoard keywords={g.myTeamKeywords} />
            <small className="muted">
              هالكلمات ثابتة طول المباراة وخاصة بفريقك — الخصم ما بيشوفها.
            </small>
          </div>
        ) : (
          <div className="message-private-hidden">
            <Lock size={18} />
            <p>كلمات فريقك السرّية مخفية. اضغط الزر لعرضها بهدوء.</p>
          </div>
        )}
      </div>
    );
  };

  const sequencePanel = () => {
    if (role !== "sender" || !g.sequence) return null;
    return (
      <div className="message-sequence-panel panel">
        <div className="message-section-head">
          <h3>
            <KeyRound size={15} /> تسلسلك السرّي
          </h3>
          <button
            type="button"
            className="message-sequence-toggle"
            data-private="sequence"
            aria-pressed={showSequence}
            onClick={() => setShowSequence((value) => !value)}
          >
            {showSequence ? (
              <>
                <EyeOff size={16} /> خبّي التسلسل
              </>
            ) : (
              <>
                <Eye size={16} /> اظهر التسلسل السرّي
              </>
            )}
          </button>
        </div>
        {showSequence ? (
          <div className="message-secret-sequence" dir="ltr">
            {g.sequence.map((number: number, index: number) => (
              <span
                key={index}
                className="message-sequence-chip large"
                data-sequence-number={number}
              >
                {number}
              </span>
            ))}
          </div>
        ) : (
          <div className="message-private-hidden compact">
            <Lock size={17} />
            <p>التسلسل مخفي — إنت المرسل بس اللي بيشوفه.</p>
          </div>
        )}
        <small className="muted">
          اكتب ٣ تلاخيص بالترتيب: التلميح الأول للرقم الأول، والتاني للتاني،
          والتالت للتالت. رفقتك رح تفكّ التسلسل من تلاخيصك.
        </small>
      </div>
    );
  };

  const revealTitle = () => {
    if (!reveal) return "كشف الرسالة";
    if (reveal.protected)
      return reveal.activeSuccess
        ? "أول رسالة محمية — فريق البثّ وصّل التسلسل!"
        : "أول رسالة محمية — بس فريق البثّ ما وصّل التسلسل";
    if (reveal.intercepted && reveal.activeSuccess)
      return "اعتراض ناجح! وفريق البثّ كمان وصّل — الكل شاف التسلسل";
    if (reveal.intercepted)
      return "اعتراض ناجح! فريق الاعتراض سرق التسلسل";
    if (reveal.activeSuccess) return "فريق البثّ وصّل التسلسل!";
    return "رسالة فاشلة — ما في حدا وصّل أو اعترض";
  };

  return (
    <div className="message">
      <div className="message-status">
        <span className="pill">
          <Mail size={14} /> جولة {g.round} من {g.rounds}
        </span>
        {g.phase === "msgFinished" ? (
          <span className="pill">
            <Trophy size={14} /> خلصت المباراة
          </span>
        ) : g.phase === "msgReady" ? (
          <span className="pill">
            <Mail size={14} /> الجاهزية والشرح
          </span>
        ) : (
          <>
            <span className="pill">
              {g.slot === 0 ? "الرسالة الأولى" : "الرسالة الثانية"} بالجولة
            </span>
            <span className="pill">{teamName(active)} عم يبثّ</span>
            <span className="pill">دورك: {roleLabel[role] || role}</span>
            {protectedTransmission && (
              <span className="pill message-protect-pill">
                <ShieldAlert size={14} /> أول رسالة — محمية من الاعتراض
              </span>
            )}
          </>
        )}
        <button
          type="button"
          className="message-tutorial-open"
          onClick={() => setTutorialOpen(true)}
        >
          <Mail size={14} /> كيف نلعب؟ شرح تفاعلي
        </button>
      </div>

      <div className="message-teams">
        {g.teams.map((team: string[], teamIndex: number) => (
          <div
            key={teamIndex}
            className={`message-team ${g.phase !== "msgFinished" && g.phase !== "msgReady" && teamIndex === active ? "active" : ""} ${(g.winnerTeams || []).includes(teamIndex) ? "winner" : ""}`}
          >
            <div className="message-team-head">
              <div>
                <b>{teamName(teamIndex)}</b>
                {g.phase !== "msgFinished" && teamIndex === active && (
                  <small className="message-active-label">عم يبثّ هلق</small>
                )}
              </div>
              <Users size={16} />
            </div>
            <div className="message-team-members">
              {team.map((player: string) => (
                <span
                  key={player}
                  className={`message-member ${player === g.sender ? "sender" : ""}`}
                >
                  {name(player)}
                  {player === g.sender && <small>المرسل</small>}
                </span>
              ))}
            </div>
            <div className="message-counters">
              <span className="message-counter shield">
                <ShieldAlert size={14} /> اعتراضات:{" "}
                <b>{g.interceptions[teamIndex]}</b>/2
              </span>
              <span className="message-counter fail">
                <X size={14} /> رسائل فاشلة:{" "}
                <b>{g.failedTransmissions[teamIndex]}</b>/2
              </span>
              <span className="message-counter success">
                <Check size={14} /> رسائل ناجحة:{" "}
                <b>{g.successfulTransmissions[teamIndex]}</b>
              </span>
            </div>
          </div>
        ))}
      </div>

      {g.phase !== "msgFinished" && teamKeywordsPanel()}

      {g.phase === "msgReady" && (
        <div className="message-ready panel">
          <div className="message-section-head">
            <h3>
              <Mail size={16} /> استعدّوا قبل ما يبدأ الوقت
            </h3>
            <span className="pill">
              جاهزين: {g.readyCount} / {g.readyTotal}
            </span>
          </div>
          <p>
            وقت التلاخيص لسا ما بدا. شوفوا الشرح التفاعلي بهدوء، وبعدها سجّلوا
            جاهزيتكم. إذا وصّل الكل جاهزين بتبدأ أول رسالة فوراً — وإذا تأخّر
            حد، الوقت المحدود أو المضيف بيبدأ اللعبة لحاله.
          </p>
          <div className="message-ready-actions">
            {g.canReady && (
              <Button
                className="message-ready-submit"
                kind="option"
                disabled={busy}
                onClick={() => void run({ type: "ready" })}
              >
                <Check size={17} /> جاهز! نبدأ
              </Button>
            )}
            {g.ready && (
              <p className="success message-ready-done">
                <Check size={16} /> جاهزيتك محفوظة — ناطرين الباقيين.
              </p>
            )}
            {g.canSkipReady && (
              <Button
                className="message-skip-ready"
                kind="secondary"
                disabled={busy}
                onClick={() => void run({ type: "skipReady" })}
              >
                تخطّي الجاهزية وابدأ الآن
              </Button>
            )}
          </div>
          <small className="muted">
            زر «شرح اللعبة» فوق متاح دايماً قبل وأثناء الجولة، والعدّاد الظاهر
            هو وقت الجاهزية بس — وقت التلاخيص بيبدأ بعدها.
          </small>
        </div>
      )}

      {g.phase === "msgClue" && (
        <>
          {role === "sender" && (
            <>
              {sequencePanel()}
              <form
                className="message-clue-form panel"
                onSubmit={(event) => void submitClues(event)}
              >
                <div className="message-section-head">
                  <h3>
                    <KeyRound size={15} /> اكتب ثلاث تلاخيص
                  </h3>
                </div>
                <div className="message-clue-fields">
                  {clueTexts.map((value, index) => (
                    <label
                      className="message-clue-field"
                      key={index}
                      data-clue-index={index}
                    >
                      التلميح {index === 0 ? "الأول" : index === 1 ? "الثاني" : "الثالث"}
                      <input
                        className="message-clue-input"
                        value={value}
                        onChange={(event) =>
                          setClueTexts((current) =>
                            current.map((text, i) =>
                              i === index ? event.target.value : text,
                            ),
                          )
                        }
                        maxLength={60}
                        placeholder={
                          index === 0
                            ? "لمحة قصيرة للرقم الأول بالتسلسل..."
                            : index === 1
                              ? "لمحة قصيرة للرقم الثاني..."
                              : "لمحة قصيرة للرقم الثالث..."
                        }
                        autoComplete="off"
                      />
                    </label>
                  ))}
                </div>
                <Button
                  className="message-clue-submit"
                  kind="option"
                  disabled={!clueReady}
                >
                  ثبّت التلاخيص
                </Button>
                <small className="muted">
                  ممنوع التلميح يحتوي كلمات فريقكم السرّية، أرقامها (١–٤ أو
                  أسماؤها)، أو تشابه/جزء واضح منها. التلاخيص بتنكشف للكل بعد
                  ما تثبّتها.
                </small>
              </form>
            </>
          )}
          {role === "teammate" && (
            <div className="question message-waiting-card">
              <span>
                <Mail size={14} /> {teamName(active)} عم يبثّ
              </span>
              <h2>{g.sender ? `${name(g.sender)} عم يكتب التلاخيص` : "ناطرين مرسل متصل"}</h2>
              <p>
                إنت رفيق بالمرسل. استنّى ثلاث التلاخيص، وبعدها اتناقشوا مع
                رفقتك وثبّتوا تسلسل واحد — والخصم عم يحاول يعترضه!
              </p>
            </div>
          )}
          {role === "interceptor" && (
            <div className="question message-waiting-card intercept">
              <span>
                <ShieldAlert size={14} /> فريق الاعتراض
              </span>
              <h2>راقب… رسالة {teamName(active)} جاية</h2>
              <p>
                {protectedTransmission
                  ? "أول رسالة من كل فريق محمية من الاعتراض هالمرة — راقب التلاخيص والتسلسل اللي رح ينكشفوا لتجمع معلومات للرسائل الجاية."
                  : "شوف التلاخيص والتسلسلات السابقة، وجهّز تسلسل الاعتراض. تخمينكم سرّي لحد الكشف."}
              </p>
            </div>
          )}
          {role === "spectator" && (
            <p className="muted message-display-note">
              شاشة العرض — المرسل عم يكتب ثلاث تلاخيص سرّية. ما حدا من الخصم
              شايف كلمات الفريق أو التسلسل.
            </p>
          )}
        </>
      )}

      {g.phase === "msgGuess" && (
        <>
          <div className="message-clues-panel panel">
            <div className="message-section-head">
              <h3>
                <Mail size={15} /> تلاخيص {teamName(active)}
              </h3>
              {protectedTransmission && (
                <span className="pill message-protect-pill">
                  <ShieldAlert size={13} /> محمية من الاعتراض
                </span>
              )}
            </div>
            <ClueCards clues={g.clues} />
          </div>

          {role === "sender" && (
            <>
              {sequencePanel()}
              <div className="question message-waiting-card">
                <span>
                  <KeyRound size={14} /> إنت المرسل
                </span>
                <h2>رفقتك عم تتفق على التسلسل</h2>
                <p>
                  إنت ب تعرف التسلسل، فما بتخمّن. رفقتك بفريقك بتثبّت تسلسل
                  واحد، وفريق {teamName(1 - active)} بيثبّتوا اعتراضهم بالسرّ —
                  التنين بينكشفوا سوا بالكشف.
                </p>
              </div>
            </>
          )}

          {role === "teammate" && (
            <>
              {g.canGuess && (
                <div className="message-guess-form panel">
                  <div className="message-section-head">
                    <h3>
                      <Users size={15} /> اتناقشوا وثبّتوا تخمين الفريق
                    </h3>
                  </div>
                  <p className="muted">
                    اختاروا التسلسل اللي بتظنوا المرسل قصده: ٣ أرقام مختلفة من
                    ١ لـ٤ بالترتيب. تخمين واحد للفريق كله، وبيضل سرّي لحد الكشف.
                  </p>
                  <SequenceSelector
                    value={guessSeq}
                    onChange={setGuessSeq}
                    disabled={busy}
                    label="تخمين فريقك"
                  />
                  <Button
                    className="message-guess-submit"
                    kind="option"
                    disabled={busy || guessSeq.length !== 3}
                    onClick={() => void submitGuess()}
                  >
                    ثبّت تخمين الفريق
                  </Button>
                </div>
              )}
              {g.activeGuessSubmitted && (
                <p className="notice message-locked-note message-guess-locked">
                  <Lock size={15} />
                  {g.youSubmitted
                    ? "تخمينك انثبت وهو سرّي لحد الكشف."
                    : "رفيقك ثبّت تخمين الفريق — التخمين سرّي لحد الكشف."}
                  {protectedTransmission
                    ? " هالرسالة محمية، فالكشف بيصير فوراً."
                    : " ناطرين فريق الاعتراض أو انتهاء الوقت."}
                </p>
              )}
            </>
          )}

          {role === "interceptor" && (
            <>
              {protectedTransmission ? (
                <div className="question message-waiting-card intercept">
                  <span>
                    <ShieldAlert size={14} /> محمية من الاعتراض
                  </span>
                  <h2>هالمرة ما في اعتراض</h2>
                  <p>
                    أول رسالة من كل فريق محمية من الاعتراض. راقب التلاخيص
                    والتسلسل الصحيح لما ينكشفوا — هيدي معلوماتك للرسائل الجاية.
                  </p>
                </div>
              ) : g.canIntercept ? (
                <div className="message-intercept-form panel">
                  <div className="message-section-head">
                    <h3>
                      <ShieldAlert size={15} /> اعتراض الرسالة
                    </h3>
                  </div>
                  <p className="muted">
                    استعمل التلاخيص وتاريخ الرسائل السابقة لتخمين التسلسل
                    الصحيح. فريق الاعتراض عنده تخمين واحد سرّي — ما بتشوفوا
                    تخمين فريق البثّ قبل الكشف.
                  </p>
                  <SequenceSelector
                    value={interceptSeq}
                    onChange={setInterceptSeq}
                    disabled={busy}
                    label="تسلسل الاعتراض"
                  />
                  <Button
                    className="message-intercept-submit"
                    kind="option"
                    disabled={busy || interceptSeq.length !== 3}
                    onClick={() => void submitIntercept()}
                  >
                    ابعت الاعتراض
                  </Button>
                </div>
              ) : g.interceptGuessSubmitted ? (
                <p className="notice message-locked-note message-intercept-locked">
                  <Lock size={15} />
                  {g.youSubmitted
                    ? "اعتراضك انثبت وهو سرّي لحد الكشف."
                    : "فريقك ثبّت الاعتراض — التخمين سرّي لحد الكشف."}{" "}
                  ناطرين فريق البثّ أو انتهاء الوقت.
                </p>
              ) : (
                <div className="question message-waiting-card intercept">
                  <span>
                    <ShieldAlert size={14} /> فريق الاعتراض
                  </span>
                  <h2>استنّى…</h2>
                  <p>فريق الاعتراض لسّا ما ثبّت تخمينه.</p>
                </div>
              )}
            </>
          )}

          {role === "spectator" && (
            <p className="muted message-display-note">
              شاشة العرض — الفريقين عم يثبّتوا تخميناتهم بالسرّ. التخمينات
              بتنكشف بس بعد ما يثبّتوا الاثنين أو يخلص الوقت.
            </p>
          )}
        </>
      )}

      {g.phase === "msgReveal" && reveal && (
        <div className="message-reveal panel">
          <div className="message-reveal-head">
            {reveal.intercepted ? (
              <ShieldAlert size={18} />
            ) : reveal.activeSuccess ? (
              <Check size={18} />
            ) : (
              <X size={18} />
            )}
            <h2>{revealTitle()}</h2>
          </div>
          <div className="message-reveal-grid">
            <div className="message-reveal-block">
              <span>التسلسل الصحيح</span>
              <SequenceChips sequence={reveal.actualSequence} />
            </div>
            <div className="message-reveal-block">
              <span>تخمين {teamName(reveal.activeTeam)}</span>
              <SequenceChips sequence={reveal.activeGuess} empty="ما في" />
            </div>
            <div className="message-reveal-block">
              <span>اعتراض {teamName(1 - reveal.activeTeam)}</span>
              <SequenceChips
                sequence={reveal.interceptGuess}
                empty={reveal.protected ? "محمية — ما في اعتراض" : "ما في"}
              />
            </div>
          </div>
          <div className="message-reveal-clues">
            <span className="message-block-label">التلاخيص</span>
            <ClueCards clues={reveal.clues} />
          </div>
          <div className="message-history-tags">
            <span
              className={`message-tag ${reveal.activeSuccess ? "good" : "bad"}`}
            >
              {reveal.activeSuccess ? "رسالة ناجحة" : "رسالة فاشلة"}
            </span>
            {reveal.protected ? (
              <span className="message-tag protected">
                أول رسالة محمية من الاعتراض
              </span>
            ) : reveal.intercepted ? (
              <span className="message-tag intercepted">اعتراض ناجح!</span>
            ) : (
              <span className="message-tag muted-tag">ما في اعتراض</span>
            )}
          </div>
          {host ? (
            <Button
              className="message-next"
              disabled={busy}
              onClick={() => void run({ type: "next" })}
            >
              الرسالة الجاية
            </Button>
          ) : (
            <p className="muted">
              بينتقل تلقائياً للرسالة الجاية بعد شوي... أو المضيف بيكمّل.
            </p>
          )}
        </div>
      )}

      {g.phase === "msgFinished" && (
        <div className="message-final panel">
          <div className="message-final-head">
            <Trophy size={22} />
            <div>
              <span className="gold">النتيجة النهائية</span>
              <h2>
                {(g.winnerTeams || []).length > 1
                  ? "الفوز مشترك بين الفريقين!"
                  : `${teamName(Number(g.winnerTeams?.[0] ?? 0))} ربح!`}
              </h2>
            </div>
          </div>
          <p className="muted">
            {outcomeReasons[g.outcomeReason] || "انحسمت المباراة."}
          </p>
          <div className="message-final-winners">
            {(g.winners || []).map((player: string) => (
              <span className="pill" key={player}>
                <Trophy size={13} /> {name(player)}
              </span>
            ))}
          </div>
          <div className="message-final-keywords">
            {[0, 1].map((team) => (
              <div
                key={team}
                className={`message-final-team ${(g.winnerTeams || []).includes(team) ? "winner" : ""}`}
              >
                <div className="message-section-head">
                  <h3>
                    <Lock size={14} /> كلمات {teamName(team)} السرّية
                  </h3>
                  <span className="pill">
                    اعتراضات {g.interceptions[team]}/2 · فشل{" "}
                    {g.failedTransmissions[team]}/2
                  </span>
                </div>
                <KeywordBoard
                  keywords={(g.teamKeywords || [])[team] || []}
                />
              </div>
            ))}
          </div>
          <div className="message-final-actions">
            {host ? (
              <Button
                className="message-finish"
                disabled={busy}
                onClick={() => void run({ type: "finish" })}
              >
                اعتماد النتيجة
              </Button>
            ) : (
              <p className="muted">
                ناطرين المضيف يعتمد النتيجة — أو بتنعتمد تلقائياً بعد شوي.
              </p>
            )}
          </div>
        </div>
      )}

      <HistoryPanel history={g.history || []} name={name} />

      {tutorialOpen && (
        <MessageTutorial onClose={() => setTutorialOpen(false)} />
      )}
    </div>
  );
}
