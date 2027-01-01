import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  Bomb,
  Check,
  Heart,
  Megaphone,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { Button, ScoreList } from "../common";
import type { Send } from "../net";

type Props = { room: any; act: Send; name: (id: string) => string };

type ColorInfo = {
  id: string;
  name: string;
  symbol: string;
  hex: string;
};

function ShapeIcon({ shape, size = 42 }: { shape: string; size?: number }) {
  const common = {
    viewBox: "0 0 64 64",
    width: size,
    height: size,
    "aria-hidden": true,
    focusable: false,
    className: "hotpotato-shape-svg",
  } as const;
  switch (shape) {
    case "circle":
      return (
        <svg {...common}>
          <circle cx="32" cy="32" r="24" fill="currentColor" />
        </svg>
      );
    case "square":
      return (
        <svg {...common}>
          <rect x="9" y="9" width="46" height="46" rx="4" fill="currentColor" />
        </svg>
      );
    case "triangle":
      return (
        <svg {...common}>
          <path d="M32 7 58 55H6Z" fill="currentColor" />
        </svg>
      );
    case "star":
      return (
        <svg {...common}>
          <path
            d="M32 5l8.3 17.7 19.4 2.3-14.3 13 4 19.2L32 47.4 14.6 57.2l4-19.2-14.3-13 19.4-2.3Z"
            fill="currentColor"
          />
        </svg>
      );
    case "diamond":
      return (
        <svg {...common}>
          <path d="M32 5 59 32 32 59 5 32Z" fill="currentColor" />
        </svg>
      );
    case "hexagon":
      return (
        <svg {...common}>
          <path d="M18 8h28l14 24-14 24H18L4 32Z" fill="currentColor" />
        </svg>
      );
    case "pentagon":
      return (
        <svg {...common}>
          <path d="M32 5 58 25 48 58H16L6 25Z" fill="currentColor" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M24 5h16v19h19v16H40v19H24V40H5V24h19Z" fill="currentColor" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="32" cy="32" r="20" fill="currentColor" />
        </svg>
      );
  }
}

const ARROW_ROTATION: Record<string, number> = {
  up: 0,
  upRight: 45,
  right: 90,
  downRight: 135,
  down: 180,
  downLeft: 225,
  left: 270,
  upLeft: 315,
};

function ArrowIcon({
  direction,
  size = 44,
}: {
  direction: string;
  size?: number;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className="hotpotato-arrow-svg"
      style={{
        transform: `rotate(${ARROW_ROTATION[direction] ?? 0}deg)`,
      }}
    >
      <path
        d="M32 5 55 31H43v27H21V31H9Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ExpressionView({
  expression,
  claimed,
}: {
  expression: { terms: number[]; ops: string[] };
  claimed?: number;
}) {
  return (
    <span className="hotpotato-expression" dir="ltr">
      {expression.terms.map((term, index) => (
        <span className="hotpotato-term" key={index}>
          {index > 0 && (
            <span className="hotpotato-op">{expression.ops[index - 1]}</span>
          )}
          <b>{term}</b>
        </span>
      ))}
      {claimed !== undefined && (
        <span className="hotpotato-term">
          <span className="hotpotato-op">=</span>
          <b>{claimed}</b>
        </span>
      )}
    </span>
  );
}

function ColorSwatch({
  color,
  compact = false,
}: {
  color: ColorInfo;
  compact?: boolean;
}) {
  return (
    <span className={`hotpotato-swatch ${compact ? "compact" : ""}`}>
      <i
        className="hotpotato-color-dot"
        style={{ "--chip": color.hex } as CSSProperties}
        aria-hidden="true"
      >
        {color.symbol}
      </i>
      <span>{color.name}</span>
    </span>
  );
}

function ColorButton({
  color,
  disabled,
  pressed,
  onClick,
  compact = false,
}: {
  color: ColorInfo;
  disabled?: boolean;
  pressed?: boolean;
  onClick?: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      className={`hotpotato-color-button ${compact ? "compact" : ""} ${pressed ? "selected" : ""}`}
      data-option-id={color.id}
      aria-pressed={pressed}
      aria-label={color.name}
      disabled={disabled}
      onClick={onClick}
    >
      <i
        className="hotpotato-color-dot"
        style={{ "--chip": color.hex } as CSSProperties}
        aria-hidden="true"
      >
        {color.symbol}
      </i>
      <span>{color.name}</span>
    </button>
  );
}

export default function HotPotatoView({ room, act, name }: Props) {
  const g = room.game;
  const id = room.selfId;
  const host = id === room.hostId;
  const participants: string[] = room.match?.participants || [];
  const challenge = g.challenge;
  const stage = g.stage as string | undefined;
  const interactive =
    !!id && !!g.isHolder && !!g.aliveHere && !room.paused && g.phase === "play";
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [earlyTap, setEarlyTap] = useState(false);

  useEffect(() => {
    setDraft([]);
    setBusy(false);
    setEarlyTap(false);
  }, [g.challengeId, stage, g.round, g.phase]);

  useEffect(() => {
    if (stage === "go") setEarlyTap(false);
  }, [stage]);

  const submit = async (answer: any) => {
    if (!challenge || busy) return;
    setBusy(true);
    try {
      const result: any = await act({
        type: "answer",
        challengeId: challenge.id,
        answer,
      });
      if (result?.ok === false) setBusy(false);
    } catch {
      setBusy(false);
    }
  };
  const canPress = interactive && !busy;

  const addDraft = (value: string) => {
    if (!canPress) return;
    const next = [...draft, value];
    setDraft(next);
    if (next.length >= Number(challenge.length || challenge.items?.length || 0))
      void submit(next);
  };
  const toggleDraft = (value: string) => {
    if (!canPress) return;
    setDraft((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  };

  const livesLeft = (player: string) => Number(g.lives?.[player] || 0);
  const history: any[] = Array.isArray(g.history)
    ? g.history.slice(-5).reverse()
    : [];

  const choiceButton = (
    option: any,
    content: ReactNode,
    extraClass = "",
    label?: string,
  ) => (
    <button
      key={option.id}
      type="button"
      className={`hotpotato-option ${extraClass}`}
      data-option-id={option.id}
      aria-label={label}
      disabled={!canPress}
      onClick={() => void submit(option.id)}
    >
      {content}
    </button>
  );

  const renderChallengeBody = () => {
    if (!challenge) return null;
    if (g.stage === "cooldown" && g.feedback) {
      return (
        <div
          className={`hotpotato-feedback ${g.feedback.result === "timeout" ? "timeout" : "wrong"}`}
          role="status"
        >
          <span className="hotpotato-feedback-mark">
            <X size={20} />
            {g.feedback.result === "timeout" ? "فات الوقت!" : "غلط!"}
          </span>
          <p>
            الجواب الصح: <b>{g.feedback.correctLabel}</b>
          </p>
          <small>
            {g.isHolder
              ? "القنبلة لسّا عندك... استنّى شوي وبيجي تحدّي جديد."
              : `${name(g.holder)} عم ياخد استراحة قصيرة. القنبلة لسّا عندهم!`}
          </small>
        </div>
      );
    }
    switch (challenge.type) {
      case "arithmetic":
        return (
          <div className="hotpotato-puzzle-arithmetic">
            <div className="hotpotato-big-expression">
              <ExpressionView expression={challenge.expression} />
            </div>
            <div className="hotpotato-options-grid cols-2">
              {challenge.options.map((option: any) =>
                choiceButton(option, <b>{option.value}</b>),
              )}
            </div>
          </div>
        );
      case "numberSequence":
        return (
          <div className="hotpotato-puzzle-sequence">
            <div className="hotpotato-number-sequence" dir="ltr">
              {challenge.shown.map((value: number, index: number) => (
                <span className="hotpotato-seq-chip" key={index}>
                  {value}
                </span>
              ))}
              <span className="hotpotato-seq-chip missing">؟</span>
            </div>
            <div className="hotpotato-options-grid cols-2">
              {challenge.options.map((option: any) =>
                choiceButton(option, <b>{option.value}</b>),
              )}
            </div>
          </div>
        );
      case "colorMemory": {
        if (stage === "show") {
          if (
            !g.isHolder ||
            !g.aliveHere ||
            !Array.isArray(challenge.sequence)
          ) {
            return (
              <div
                className="hotpotato-show-block neutral"
                aria-live="polite"
              >
                <div
                  className="hotpotato-show-neutral-dots"
                  aria-hidden="true"
                >
                  {Array.from({ length: Number(challenge.length) || 0 }).map(
                    (_, index) => (
                      <span
                        className="hotpotato-show-neutral-dot"
                        key={index}
                      />
                    ),
                  )}
                </div>
                <b>{name(g.holder)} عم يشوف التسلسل الآن...</b>
                <small className="muted">
                  انتظروا — العرض بيخلص وبعدها بيبدأ التحدّي.
                </small>
              </div>
            );
          }
          return (
            <div className="hotpotato-show-block" aria-live="polite">
              <div className="hotpotato-show-cards">
                {(challenge.sequence || []).map((colorId: string, index: number) => {
                  const color = challenge.palette.find(
                    (item: ColorInfo) => item.id === colorId,
                  ) as ColorInfo;
                  return (
                    <span
                      className="hotpotato-show-card"
                      key={`${colorId}-${index}`}
                      style={{ animationDelay: `${index * 0.4}s` }}
                    >
                      <i
                        className="hotpotato-color-dot large"
                        style={{ "--chip": color.hex } as CSSProperties}
                        aria-hidden="true"
                      >
                        {color.symbol}
                      </i>
                      <b>{color.name}</b>
                    </span>
                  );
                })}
              </div>
              <small className="muted">
                احفظ الترتيب منيح... التسلسل رح يختفي بعد لحظات!
              </small>
            </div>
          );
        }
        return (
          <div className="hotpotato-sequence-puzzle">
            <div className="hotpotato-draft-row" aria-label="اختياراتك">
              {Array.from({ length: Number(challenge.length) }).map(
                (_, index) => {
                  const colorId = draft[index];
                  const color = challenge.palette.find(
                    (item: ColorInfo) => item.id === colorId,
                  ) as ColorInfo | undefined;
                  return (
                    <span
                      className={`hotpotato-draft-slot ${color ? "filled" : ""}`}
                      key={index}
                    >
                      {color ? (
                        <i
                          className="hotpotato-color-dot"
                          style={{ "--chip": color.hex } as CSSProperties}
                          aria-hidden="true"
                        >
                          {color.symbol}
                        </i>
                      ) : (
                        index + 1
                      )}
                    </span>
                  );
                },
              )}
            </div>
            <div className="hotpotato-color-grid">
              {challenge.palette.map((color: ColorInfo) => (
                <ColorButton
                  key={color.id}
                  color={color}
                  disabled={!canPress || draft.length >= challenge.length}
                  onClick={() => addDraft(color.id)}
                />
              ))}
            </div>
            {draft.length > 0 && (
              <button
                type="button"
                className="hotpotato-clear"
                onClick={() => setDraft([])}
                disabled={!canPress}
              >
                <RotateCcw size={15} /> مسح
              </button>
            )}
          </div>
        );
      }
      case "colorInterference":
        return (
          <div className="hotpotato-stroop">
            <div className="hotpotato-stroop-stage">
              <span
                className="hotpotato-stroop-word"
                style={{ color: challenge.inkHex }}
                aria-label={`الكلمة: ${challenge.word}`}
              >
                {challenge.word}
              </span>
            </div>
            <div className="hotpotato-color-grid">
              {challenge.options.map((color: ColorInfo) =>
                choiceButton(
                  color,
                  <ColorSwatch color={color} />,
                  "color-option",
                  color.name,
                ),
              )}
            </div>
          </div>
        );
      case "numberSorting":
        return (
          <div className="hotpotato-sorting">
            <div className="hotpotato-draft-row">
              {draft.length === 0 ? (
                <small className="muted">اضغط بالأول...</small>
              ) : (
                draft.map((itemId, index) => {
                  const item = challenge.items.find(
                    (entry: any) => entry.id === itemId,
                  );
                  return (
                    <span className="hotpotato-draft-slot filled" key={index}>
                      {item?.value}
                    </span>
                  );
                })
              )}
            </div>
            <div className="hotpotato-options-grid cols-3">
              {challenge.items.map((item: any) => {
                const usedIndex = draft.indexOf(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`hotpotato-option number ${usedIndex >= 0 ? "used" : ""}`}
                    data-option-id={item.id}
                    disabled={!canPress || usedIndex >= 0}
                    onClick={() => addDraft(item.id)}
                  >
                    <b>{item.value}</b>
                    {usedIndex >= 0 && (
                      <small className="hotpotato-order-tag">
                        {usedIndex + 1}
                      </small>
                    )}
                  </button>
                );
              })}
            </div>
            {draft.length > 0 && (
              <button
                type="button"
                className="hotpotato-clear"
                onClick={() => setDraft([])}
                disabled={!canPress}
              >
                <RotateCcw size={15} /> مسح
              </button>
            )}
          </div>
        );
      case "oddShape":
        return (
          <div
            className="hotpotato-shape-grid"
            style={{
              gridTemplateColumns: `repeat(${challenge.columns}, minmax(0, 1fr))`,
            }}
          >
            {challenge.items.map((item: any, index: number) => (
              <button
                key={item.id}
                type="button"
                className="hotpotato-shape-button"
                data-option-id={item.id}
                aria-label={`شكل ${index + 1}`}
                disabled={!canPress}
                onClick={() => void submit(item.id)}
              >
                <ShapeIcon shape={item.shape} size={44} />
              </button>
            ))}
          </div>
        );
      case "reaction":
        return (
          <div className={`hotpotato-reaction ${stage === "go" ? "go" : "waiting"}`}>
            <button
              type="button"
              className="hotpotato-react-button"
              data-action="react"
              disabled={!canPress}
              aria-label={stage === "go" ? "اكبس هلّق" : "استنّى الإشارة"}
              onClick={() => {
                if (!canPress) return;
                if (stage === "waiting") setEarlyTap(true);
                void submit(true);
              }}
            >
              <span className="hotpotato-react-light" aria-hidden="true">
                <Bomb size={34} />
              </span>
              <b>{stage === "go" ? "كبس هلّق!" : "استنّى..."}</b>
            </button>
            <p className="hotpotato-react-copy">
              {stage === "go"
                ? "الإشارة ضوّت! اكبس بأسرع ما فيك."
                : "ما تكبس قبل ما يضوي الضو الأخضر."}
            </p>
            {earlyTap && stage === "waiting" && interactive && (
              <small className="hotpotato-early-warning" role="status">
                مو بعد! استنّى الإشارة.
              </small>
            )}
          </div>
        );
      case "oppositeDirection":
        return (
          <div className="hotpotato-direction-puzzle">
            <div className="hotpotato-direction-stimulus" aria-label="الاتجاه">
              <ArrowIcon direction={challenge.stimulus} size={72} />
            </div>
            <div
              className={`hotpotato-direction-grid count-${challenge.options.length}`}
            >
              {challenge.options.map((option: any) =>
                choiceButton(
                  option,
                  <ArrowIcon direction={option.direction} size={38} />,
                  "direction-option",
                  option.label,
                ),
              )}
            </div>
          </div>
        );
      case "arithmeticComparison":
        return (
          <div className="hotpotato-comparison">
            <div className="hotpotato-options-grid cols-2">
              {challenge.options.map((option: any) =>
                choiceButton(
                  option,
                  <span className="hotpotato-comparison-card">
                    <small>{option.id === "a" ? "أ" : "ب"}</small>
                    <ExpressionView expression={option.expression} />
                  </span>,
                  "expr-option",
                ),
              )}
            </div>
          </div>
        );
      case "counting":
        return (
          <div className="hotpotato-counting">
            <div className="hotpotato-count-target">
              <ShapeIcon shape={challenge.target.id} size={34} />
              <b>{challenge.target.name}</b>
            </div>
            <div className="hotpotato-count-shapes" aria-hidden="true">
              {challenge.items.map((shape: string, index: number) => (
                <ShapeIcon shape={shape} size={30} key={index} />
              ))}
            </div>
            <div className="hotpotato-options-grid cols-2">
              {challenge.options.map((option: any) =>
                choiceButton(option, <b>{option.value}</b>),
              )}
            </div>
          </div>
        );
      case "visualPattern":
        return (
          <div className="hotpotato-pattern">
            <div className="hotpotato-pattern-row">
              {challenge.shown.map((shape: string, index: number) => (
                <span className="hotpotato-pattern-cell" key={index}>
                  <ShapeIcon shape={shape} size={34} />
                </span>
              ))}
              <span className="hotpotato-pattern-cell missing">؟</span>
            </div>
            <div className="hotpotato-options-grid cols-3">
              {challenge.options.map((option: any, index: number) =>
                choiceButton(
                  option,
                  <ShapeIcon shape={option.shape} size={38} />,
                  "pattern-option",
                  `شكل ${index + 1}`,
                ),
              )}
            </div>
          </div>
        );
      case "buttonSequence": {
        const sequence = challenge.sequence || [];
        if (stage === "show") {
          if (
            !g.isHolder ||
            !g.aliveHere ||
            !Array.isArray(challenge.sequence)
          ) {
            return (
              <div
                className="hotpotato-show-block neutral"
                aria-live="polite"
              >
                <div
                  className="hotpotato-show-neutral-dots"
                  aria-hidden="true"
                >
                  {Array.from({ length: Number(challenge.length) || 0 }).map(
                    (_, index) => (
                      <span
                        className="hotpotato-show-neutral-dot"
                        key={index}
                      />
                    ),
                  )}
                </div>
                <b>{name(g.holder)} عم يشوف التسلسل الآن...</b>
                <small className="muted">
                  انتظروا — العرض بيخلص وبعدها بيبدأ التحدّي.
                </small>
              </div>
            );
          }
          return (
            <div className="hotpotato-show-block" aria-live="polite">
              <div
                className="hotpotato-keypad show-keypad"
                style={{
                  gridTemplateColumns: `repeat(${challenge.buttons.length === 4 ? 2 : 3}, minmax(0, 1fr))`,
                }}
              >
                {challenge.buttons.map((button: any) => {
                  const firstIndex = sequence.indexOf(button.id);
                  const lit = firstIndex >= 0;
                  const occurrences = sequence.filter(
                    (entry: string) => entry === button.id,
                  ).length;
                  return (
                    <span
                      key={button.id}
                      className={`hotpotato-key ${lit ? "lit" : ""}`}
                      style={
                        lit
                          ? ({
                              animationDelay: `${firstIndex * 0.4}s`,
                              "--lit-count": occurrences,
                            } as CSSProperties)
                          : undefined
                      }
                    >
                      {button.label}
                    </span>
                  );
                })}
              </div>
              <div className="hotpotato-light-order" aria-hidden="true">
                {sequence.map((buttonId: string, index: number) => {
                  const button = challenge.buttons.find(
                    (entry: any) => entry.id === buttonId,
                  );
                  return (
                    <span
                      key={`${buttonId}-${index}`}
                      className="hotpotato-light-step"
                      style={{ animationDelay: `${index * 0.4}s` }}
                    >
                      {button?.label}
                    </span>
                  );
                })}
              </div>
              <small className="muted">
                احفظ الترتيب المضيء... بعد لحظات بيختفي!
              </small>
            </div>
          );
        }
        return (
          <div className="hotpotato-sequence-puzzle">
            <div className="hotpotato-draft-row">
              {Array.from({ length: Number(challenge.length) }).map(
                (_, index) => {
                  const buttonId = draft[index];
                  const button = challenge.buttons.find(
                    (entry: any) => entry.id === buttonId,
                  );
                  return (
                    <span
                      className={`hotpotato-draft-slot ${button ? "filled" : ""}`}
                      key={index}
                    >
                      {button ? button.label : index + 1}
                    </span>
                  );
                },
              )}
            </div>
            <div
              className="hotpotato-keypad"
              style={{
                gridTemplateColumns: `repeat(${challenge.buttons.length === 4 ? 2 : 3}, minmax(0, 1fr))`,
              }}
            >
              {challenge.buttons.map((button: any) => (
                <button
                  key={button.id}
                  type="button"
                  className="hotpotato-key"
                  data-option-id={button.id}
                  disabled={!canPress || draft.length >= challenge.length}
                  onClick={() => addDraft(button.id)}
                >
                  {button.label}
                </button>
              ))}
            </div>
            {draft.length > 0 && (
              <button
                type="button"
                className="hotpotato-clear"
                onClick={() => setDraft([])}
                disabled={!canPress}
              >
                <RotateCcw size={15} /> مسح
              </button>
            )}
          </div>
        );
      }
      case "trueFalseArithmetic":
        return (
          <div className="hotpotato-truefalse">
            <div className="hotpotato-big-expression">
              <ExpressionView
                expression={challenge.expression}
                claimed={challenge.claimed}
              />
            </div>
            <div className="hotpotato-options-grid cols-2">
              {challenge.options.map((option: any) =>
                choiceButton(
                  option,
                  <>
                    {option.id === "true" ? (
                      <Check size={24} />
                    ) : (
                      <X size={24} />
                    )}
                    <b>{option.label}</b>
                  </>,
                  option.id === "true" ? "true-option" : "false-option",
                ),
              )}
            </div>
          </div>
        );
      case "selectParity":
        return (
          <div className="hotpotato-parity">
            <div className="hotpotato-number-grid">
              {challenge.numbers.map((item: any) => {
                const selected = draft.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`hotpotato-number-toggle ${selected ? "selected" : ""}`}
                    data-option-id={item.id}
                    aria-pressed={selected}
                    disabled={!canPress}
                    onClick={() => toggleDraft(item.id)}
                  >
                    {item.value}
                  </button>
                );
              })}
            </div>
            <div className="hotpotato-parity-actions">
              <Button
                className="hotpotato-submit"
                kind="option"
                disabled={!canPress || draft.length === 0}
                onClick={() => void submit(draft)}
              >
                <Check size={17} /> أكّد الاختيار
              </Button>
              {draft.length > 0 && (
                <button
                  type="button"
                  className="hotpotato-clear"
                  onClick={() => setDraft([])}
                  disabled={!canPress}
                >
                  <RotateCcw size={15} /> مسح
                </button>
              )}
            </div>
          </div>
        );
      case "unrelatedWord":
        return (
          <div className="hotpotato-words">
            {challenge.words.map((word: any) =>
              choiceButton(word, <b>{word.text}</b>, "word-option"),
            )}
          </div>
        );
      default:
        return <p className="muted">عم نحمّل التحدّي...</p>;
    }
  };

  const hero = () => {
    if (g.phase !== "play") return null;
    if (id && g.isHolder && g.aliveHere) {
      return (
        <div className="hotpotato-hero holder">
          <div className="hotpotato-bomb" aria-hidden="true">
            <img src="/art/hotpotato.webp" alt="" width="110" height="110" />
          </div>
          <div>
            <span className="gold">
              <Bomb size={14} /> القنبلة عندك!
            </span>
            <h2>حلّ التحدّي ومرّقها!</h2>
            <p>الجواب الصح بيمرّر القنبلة لحاله. الغلط بيوقّفك ثواني بس.</p>
          </div>
        </div>
      );
    }
    if (!id) {
      return (
        <div className="hotpotato-hero">
          <div className="hotpotato-bomb" aria-hidden="true">
            <img src="/art/hotpotato.webp" alt="" width="110" height="110" />
          </div>
          <div>
            <span className="gold">شاشة العرض</span>
            <h2>القنبلة عند {name(g.holder)}</h2>
            <p>شوفوا التحدّي معهم... وما في حدا بيعرف قدّيش ضلّ عالوقت!</p>
          </div>
        </div>
      );
    }
    if (!g.aliveHere) {
      return (
        <div className="hotpotato-hero">
          <div className="hotpotato-bomb" aria-hidden="true">
            <img src="/art/hotpotato.webp" alt="" width="110" height="110" />
          </div>
          <div>
            <span className="gold">خلص دورك</span>
            <h2>بس ضلّك تتفرّج! 👀</h2>
            <p>
              القنبلة هلّق عند {name(g.holder)}. شجّع الرفقة ولا تفضح الجواب!
            </p>
          </div>
        </div>
      );
    }
    return (
      <div className="hotpotato-hero">
        <div className="hotpotato-bomb" aria-hidden="true">
          <img src="/art/hotpotato.webp" alt="" width="110" height="110" />
        </div>
        <div>
          <span className="gold">القنبلة عند</span>
          <h2>{name(g.holder)}</h2>
          <p>
            {g.holder === id
              ? "جهّز حالك..."
              : "استنّى دورك... التحدّي عندهم هلّق. القنبلة بتدوّر بين الكل."}
          </p>
        </div>
      </div>
    );
  };

  const livesPanel = (blownPlayer?: string) => (
    <div className="hotpotato-lives-wrap hotpotato-players panel">
      <h3>الرفقة والقلوب</h3>
      <div className="hotpotato-lives">
        {participants.map((player) => {
          const left = livesLeft(player);
          return (
            <div
              key={player}
              className={`hotpotato-life ${left <= 0 ? "out" : ""} ${player === g.holder && g.phase === "play" ? "holding" : ""} ${player === blownPlayer ? "blown" : ""}`}
            >
              <span className="hotpotato-life-name">
                {name(player)}
                {player === id && <small> (إنت)</small>}
              </span>
              <span
                className="hearts"
                aria-label={`${name(player)}: ${left} قلوب`}
              >
                {left > 0 ? (
                  Array.from({ length: left }).map((_, index) => (
                    <Heart
                      key={index}
                      size={14}
                      fill="currentColor"
                      aria-hidden="true"
                    />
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
  );

  return (
    <div className="hotpotato">
      <div className="hotpotato-status">
        <span className="pill">
          <Bomb size={14} /> الجولة {g.round}
        </span>
        <span className="pill">{g.difficultyLabel} · {g.speedLabel}</span>
        <span className="pill">
          <Heart size={13} /> {g.livesSetting} قلوب
        </span>
        <span className="pill">الوقت سرّ</span>
      </div>

      {hero()}

      {g.phase === "play" && g.lastPass && g.lastPass.to && (
        <p className="notice hotpotato-last-pass">
          {g.lastPass.to === id
            ? `وصلتك القنبلة${g.lastPass.auto ? " تلقائياً" : ""} من ${name(g.lastPass.from)}.`
            : g.lastPass.from === id
              ? `صحّ! مرّقت القنبلة لـ ${name(g.lastPass.to)}.`
              : `القنبلة انتقلت من ${name(g.lastPass.from)} لـ ${name(g.lastPass.to)}.`}
        </p>
      )}

      {g.phase === "play" && challenge && (
        <div
          className={`hotpotato-challenge panel ${interactive ? "interactive" : "viewing"} ${stage === "cooldown" ? "cooldown" : ""}`}
          data-challenge-id={challenge.id}
          data-challenge-type={challenge.type}
          data-stage={stage}
          data-puzzle={JSON.stringify(challenge)}
        >
          <div className="hotpotato-challenge-head">
            <span className="pill">
              <Megaphone size={14} /> {challenge.title}
            </span>
            {!interactive && id && g.aliveHere && (
              <span className="pill">
                تحدّي {name(g.holder)}
              </span>
            )}
            {interactive && (
              <span className="pill hotpotato-you">
                <Sparkles size={13} /> دورك
              </span>
            )}
          </div>
          <p className="hotpotato-prompt">{challenge.prompt}</p>
          {renderChallengeBody()}
          {!interactive && g.aliveHere && stage !== "cooldown" && (
            <small className="muted hotpotato-view-hint">
              {g.isHolder
                ? "اللعبة موقوفة مؤقتاً..."
                : `${name(g.holder)} عم يحلّ التحدّي. ما في تمرير يدوي — الصح بيمرّرها لحاله.`}
            </small>
          )}
        </div>
      )}

      {(g.phase === "play" || g.phase === "boom") &&
        livesPanel(g.phase === "boom" ? g.lastBoom?.player : undefined)}

      {g.phase === "boom" && g.lastBoom && (
        <div className="hotpotato-boom panel">
          <div className="hotpotato-boom-art" aria-hidden="true">
            <img src="/art/hotpotato.webp" alt="" width="86" height="86" />
          </div>
          <span className="hotpotato-boom-mark">بوم!</span>
          <h2>القنبلة انفجرت عند {name(g.lastBoom.player)}</h2>
          <p>
            {g.lastBoom.eliminated
              ? `${name(g.lastBoom.player)} خرج من اللعبة!`
              : `${name(g.lastBoom.player)} خسر قلب. ضلّ معه ${g.lastBoom.livesLeft}.`}
          </p>
          {g.lastBoom.challengeTitle && (
            <div className="hotpotato-boom-solution">
              <small>التحدّي كان: {g.lastBoom.challengeTitle}</small>
              <span>
                الجواب الصح: <b>{g.lastBoom.correctLabel}</b>
              </span>
            </div>
          )}
          {host ? (
            <Button
              disabled={room.paused}
              onClick={() => void act({ type: "next" })}
            >
              القنبلة الجاية
            </Button>
          ) : (
            <p className="muted">
              القنبلة الجاية بتجهّز بعد شوي... أو المضيف بيكمّل.
            </p>
          )}
        </div>
      )}

      {g.phase === "reveal" && (
        <>
          {g.winner && (
            <div className="answer-reveal hotpotato-reveal">
              <p>آخر واحد بقلب نابض</p>
              <h2>{name(g.winner)} ربح!</h2>
              <p>ضلّ صامد لحدّ آخر قنبلة. مبروك!</p>
            </div>
          )}
          {g.lastBoom && (
            <div className="notice hotpotato-reveal-last">
              <h3>آخر انفجار</h3>
              <p>
                {name(g.lastBoom.player)}{" "}
                {g.lastBoom.eliminated
                  ? "خرج من اللعبة"
                  : `خسر قلب وضلّ معه ${g.lastBoom.livesLeft}`}
                {g.lastBoom.challengeTitle && (
                  <>
                    {" "}— الجواب الصح كان: <b>{g.lastBoom.correctLabel}</b>
                  </>
                )}
                .
              </p>
            </div>
          )}
          <ScoreList scores={g.scores} name={name} />
          {host ? (
            <Button
              disabled={room.paused}
              onClick={() => void act({ type: "finish" })}
            >
              اعتماد النتيجة
            </Button>
          ) : (
            <p className="muted">ناطرين المضيف يعتمد النتيجة.</p>
          )}
        </>
      )}

      {(g.phase === "play" || g.phase === "boom") && history.length > 0 && (
        <div className="hotpotato-history panel">
          <h3>آخر الانفجارات</h3>
          <ul>
            {history.map((entry: any, index: number) => (
              <li key={`${entry.round}-${entry.player}-${index}`}>
                <span>الجولة {entry.round}</span>
                <b>{name(entry.player)}</b>
                <small>
                  {entry.eliminated
                    ? "خرج من اللعبة"
                    : `خسر قلب وضلّ معه ${entry.livesLeft}`}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
