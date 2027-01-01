import { useEffect, useState } from "react";
import { ArrowLeft, KeyRound, PartyPopper, QrCode, Wifi } from "lucide-react";
import { Button } from "./common";

const messages: Record<string, string> = {
  INVITE_INVALID: "الدعوة غير صالحة أو ملغاة. اطلب دعوة جديدة من المضيف.",
  INVITE_EXPIRED: "انتهت صلاحية الدعوة. اطلب دعوة جديدة من المضيف.",
  SESSION_CLOSED: "السهرة انقفلت. فيك تبلّش سهرة جديدة أو تفوت بدعوة.",
  IDENTITY_INVALID: "هويتك بهالمتصفح ما عادت صالحة بهالسهرة. فوت بدعوة جديدة.",
  IDENTITY_ACTIVE:
    "هالهوية مفتوحة بتبويب تاني. سكّر التبويب الآخر ومنرجع نتّصل تلقائياً.",
  IDENTITY_UNAVAILABLE: "ما قدرنا نرجّع هويتك هلق. منجرّب تلقائياً.",
  RATE_LIMIT: "محاولات كتيرة. استنّى دقيقة وجرّب من جديد.",
  SERVER_UNAVAILABLE: "السيرفر مش متاح هلق. منجرّب نرجع الاتصال تلقائياً.",
  JOIN_FAILED: "ما قدرنا نفوّتك عالسهرة. جرّب من جديد.",
};

export default function CloudEntry({
  sessionActive,
  initialCode,
  status,
  hasCredential,
  onCreated,
  onJoin,
  onForget,
  onStatus,
}: {
  sessionActive: boolean;
  initialCode: string;
  status: string;
  hasCredential: boolean;
  onCreated: (identity: { id: string }) => void;
  onJoin: (name: string, code: string) => Promise<void>;
  onForget: () => void;
  onStatus: (status: string) => void;
}) {
  const [tab, setTab] = useState<"create" | "join">(
    initialCode || sessionActive ? "join" : "create",
  );
  const [name, setName] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [roomCode, setRoomCode] = useState(initialCode.toUpperCase());
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  useEffect(() => setBusy(false), [status]);
  const error = localError || messages[status] || status;

  const create = async () => {
    setBusy(true);
    setLocalError("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, accessCode }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          setTab("join");
          setLocalError("في سهرة شغّالة هلق. فيك تفوت عليها بدعوة من المضيف.");
        } else if (response.status === 401) {
          setLocalError("رمز الوصول المشترك مش صحيح.");
        } else if (response.status === 429) {
          setLocalError(messages.RATE_LIMIT);
        } else {
          setLocalError(
            "ما قدرنا نفتح السهرة. راجع الاسم والرمز وجرّب من جديد.",
          );
        }
        return;
      }
      onCreated(result);
    } catch {
      setLocalError(messages.SERVER_UNAVAILABLE);
    } finally {
      setBusy(false);
    }
  };

  if (hasCredential && !status)
    return (
      <main className="cloud-entry panel">
        <div className="join-art" aria-hidden="true">
          <img
            className="join-art-img"
            src="/art/lobby.webp"
            alt=""
            width="1024"
            height="1024"
          />
        </div>
        <span className="connection-label">إعادة الاتصال</span>
        <h1>عم نرجعك عالسهرة…</h1>
        <p>عم نستخدم هويتك المحفوظة بهالمتصفح. لا تسكّر الصفحة.</p>
        <Button kind="quiet" onClick={onForget}>
          استخدم هوية أو دعوة تانية
        </Button>
      </main>
    );

  return (
    <main className="cloud-entry">
      <div className="join-art" aria-hidden="true">
        <img
          className="join-art-img"
          src="/art/lobby.webp"
          alt=""
          width="320"
          height="320"
        />
      </div>
      <div className="cloud-entry-copy">
        <span className="connection-label">
          <Wifi size={15} /> سهرة خاصة أونلاين
        </span>
        <h1>{tab === "create" ? "افتح سهرة جديدة" : "الرفقة ناطرتك."}</h1>
        <p>١١ لعبة. تلفونك بإيدك. سهرة وحدة بتجمع الرفقة.</p>
        <div className="cloud-tabs" role="tablist" aria-label="طريقة الدخول">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "create"}
            className={tab === "create" ? "selected" : ""}
            onClick={() => {
              setTab("create");
              setLocalError("");
              onStatus("");
            }}
          >
            <PartyPopper size={17} /> سهرة جديدة
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "join"}
            className={tab === "join" ? "selected" : ""}
            onClick={() => {
              setTab("join");
              setLocalError("");
              onStatus("");
            }}
          >
            <QrCode size={17} /> عندي دعوة
          </button>
        </div>
        {error && (
          <div className="notice cloud-status" role="alert">
            {error}
          </div>
        )}
        {tab === "create" ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <label>
              شو منناديلك؟
              <input
                autoComplete="nickname"
                value={name}
                onChange={(event) => setName(event.target.value)}
                minLength={2}
                maxLength={28}
                placeholder="إسمك بالسهرة"
                required
              />
            </label>
            <label>
              رمز الوصول المشترك
              <input
                type="password"
                autoComplete="off"
                value={accessCode}
                onChange={(event) => setAccessCode(event.target.value)}
                placeholder="الرمز المتفق عليه مع الرفقة"
                required
              />
            </label>
            <Button className="full" disabled={busy || name.trim().length < 2}>
              {busy ? "عم نفتح السهرة…" : "افتح السهرة وكن المضيف"}
              <ArrowLeft size={18} />
            </Button>
            <small className="muted">
              رمز الوصول لفتح سهرة بس. ما بينفع لاسترجاع إدارة سهرة موجودة.
            </small>
          </form>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setLocalError("");
              setBusy(true);
              void onJoin(name, roomCode.trim().toUpperCase()).finally(() =>
                setBusy(false),
              );
            }}
          >
            <label>
              شو منناديلك؟
              <input
                autoComplete="nickname"
                value={name}
                onChange={(event) => setName(event.target.value)}
                minLength={2}
                maxLength={28}
                placeholder="إسمك بالسهرة"
                required
              />
            </label>
            <label>
              رمز الدعوة
              <input
                dir="ltr"
                className="invitation-input"
                autoComplete="off"
                value={roomCode}
                onChange={(event) =>
                  setRoomCode(event.target.value.toUpperCase())
                }
                maxLength={8}
                placeholder="ABC23456"
                required
              />
            </label>
            <Button
              className="full"
              disabled={
                busy || name.trim().length < 2 || roomCode.trim().length !== 8
              }
            >
              {busy ? "عم نفوّت…" : "فوت عالسهرة"}
              <ArrowLeft size={18} />
            </Button>
            <small className="muted">
              <KeyRound size={14} /> خليك ع نفس المتصفح لنحفظ هويتك ونرجعك
              تلقائياً.
            </small>
          </form>
        )}
      </div>
    </main>
  );
}
