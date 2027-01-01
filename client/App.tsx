import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Wifi,
  Volume2,
  VolumeX,
  Expand,
  ArrowLeft,
  Sun,
  Moon,
} from "lucide-react";
import { catalog } from "../shared/catalog";
import { applyQarrabetUpdate } from "../shared/qarrabet";
import { listenForViews, socket, request, send, type Send } from "./net";
import { Button, Timer, ScoreList, phases } from "./common";
import Lobby from "./Lobby";
import CloudEntry from "./CloudEntry";
const QuizView = lazy(() => import("./games/QuizView"));
const CareerView = lazy(() => import("./games/CareerView"));
const CoinsView = lazy(() => import("./games/CoinsView"));
const WinkView = lazy(() => import("./games/WinkView"));
const HotPotatoView = lazy(() => import("./games/HotPotatoView"));
const WaveView = lazy(() => import("./games/WaveView"));
const LaughView = lazy(() => import("./games/LaughView"));
const CourtView = lazy(() => import("./games/CourtView"));
const MessageView = lazy(() => import("./games/MessageView"));
const MissionView = lazy(() => import("./games/MissionView"));
const QarrabetView = lazy(() => import("./games/QarrabetView"));
const Social = () => import("./games/SocialViews");
const BluffView = lazy(() => Social().then((m) => ({ default: m.BluffView }))),
  BaraView = lazy(() => Social().then((m) => ({ default: m.BaraView }))),
  TabooView = lazy(() => Social().then((m) => ({ default: m.TabooView })));
const Draw = () => import("./games/DrawingViews");
const ArtistView = lazy(() => Draw().then((m) => ({ default: m.ArtistView }))),
  TelephoneView = lazy(() =>
    Draw().then((m) => ({ default: m.TelephoneView })),
  );
const Judges = () => import("./games/JudgeViews");
const MafiaView = lazy(() => Judges().then((m) => ({ default: m.MafiaView }))),
  ThirtyView = lazy(() => Judges().then((m) => ({ default: m.ThirtyView })));
const storage = {
  get(key: string) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch {}
  },
  remove(key: string) {
    try {
      window.localStorage.removeItem(key);
    } catch {}
  },
};
function tone() {
  try {
    const a = new AudioContext(),
      o = a.createOscillator(),
      g = a.createGain();
    o.connect(g);
    g.connect(a.destination);
    o.frequency.setValueAtTime(660, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(880, a.currentTime + 0.08);
    g.gain.setValueAtTime(0.035, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.14);
    o.start();
    o.stop(a.currentTime + 0.15);
    o.onended = () => void a.close();
  } catch {}
}
function HostRecovery({ act }: { act: Send }) {
  const [code, setCode] = useState("");
  return (
    <details className="notice">
      <summary>المضيف مش متصل؟ استرجع إدارة السهرة</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void act({ type: "claimHost", hostCode: code });
        }}
      >
        <label>
          رمز المضيف من اللابتوب
          <input
            type="password"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
          />
        </label>
        <Button disabled={!code}>استلم إدارة السهرة</Button>
      </form>
    </details>
  );
}
export default function App() {
  const [room, setRoom] = useState<any>(null),
    [connected, setConnected] = useState(false),
    [error, setError] = useState(""),
    [info, setInfo] = useState<any>(null),
    [name, setName] = useState(""),
    [hostCode, setHostCode] = useState(""),
    [muted, setMuted] = useState(() => storage.get("sahra-mute") !== "false"),
    [reduce, setReduce] = useState(() => storage.get("sahra-motion") === "true"),
    [cancel, setCancel] = useState(false),
    [newJudge, setNewJudge] = useState(""),
    [theme, setTheme] = useState<"dark" | "light">(() =>
      document.documentElement.dataset.theme === "light" ? "light" : "dark",
    );
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", next === "light" ? "#F5F0E6" : "#201D20");
    storage.set("sahra-theme", next);
  };
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media?.addEventListener) return;
    const onChange = (event: MediaQueryListEvent) => {
      const stored = storage.get("sahra-theme");
      if (stored === "light" || stored === "dark") return;
      const next = event.matches ? "dark" : "light";
      setTheme(next);
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  const display = location.pathname === "/display";
  const winnerRef = useRef<HTMLDivElement>(null);
  const credential = useRef(storage.get("sahra-identity"));
  const cloudPlayerId = useRef<string | null>(null);
  const [mode, setMode] = useState<"lan" | "cloud" | null>(null);
  const [cloudStatus, setCloudStatus] = useState("");
  const [hasCloudIdentity, setHasCloudIdentity] = useState(
    !!cloudPlayerId.current,
  );
  const [joining, setJoining] = useState(false);
  const saveCloudPlayerId = (value: string | null) => {
    cloudPlayerId.current = value;
    setHasCloudIdentity(!!value);
  };
  const initialRoomCode =
    new URLSearchParams(location.search).get("room")?.toUpperCase() || "";
  useEffect(() => {
    let currentMode: "lan" | "cloud" = "lan";
    let retry: number | undefined;
    let retryDelay = 500;
    const onConnect = async () => {
      window.clearTimeout(retry);
      retryDelay = 500;
      setConnected(true);
      setCloudStatus("");
      if (currentMode === "lan" && !display && credential.current) {
        try {
          await request("join", { credential: credential.current });
        } catch (e) {
          if ((e as Error).message === "هالهوية مش موجودة. فوت باسم جديد") {
            credential.current = null;
            storage.remove("sahra-identity");
            return;
          }
          setError((e as Error).message);
        }
      }
    };
    const onConnectError = (cause: Error) => {
      setConnected(false);
      if (currentMode !== "cloud") return;
      const code = cause.message;
      if (code === "IDENTITY_ACTIVE" || code === "IDENTITY_UNAVAILABLE") {
        const auth = socket.auth;
        const saved = cloudPlayerId.current;
        setRoom(null);
        setCloudStatus(code);
        window.clearTimeout(retry);
        retry = window.setTimeout(() => {
          if (saved && saved === cloudPlayerId.current && auth === socket.auth)
            socket.connect();
        }, retryDelay);
        retryDelay = Math.min(5000, retryDelay * 2);
        return;
      }
      if (
        [
          "NO_SESSION",
          "INVITE_INVALID",
          "INVITE_EXPIRED",
          "IDENTITY_INVALID",
          "RATE_LIMIT",
        ].includes(code)
      ) {
        socket.disconnect();
        setRoom(null);
        if (code === "NO_SESSION") {
          if (!display) saveCloudPlayerId(null);
          setCloudStatus("SESSION_CLOSED");
        } else {
          if (code === "IDENTITY_INVALID") saveCloudPlayerId(null);
          setCloudStatus(code);
        }
      } else if (
        !["اكتب اسم من حرفين عالأقل", "هالاسم محجوز. جرّب اسم تاني"].includes(
          code,
        )
      ) {
        setCloudStatus(code);
      } else {
        setCloudStatus("SERVER_UNAVAILABLE");
      }
    };
    const stopViews = listenForViews(setRoom);
    const onStroke = (data: any) =>
      setRoom((s: any) => {
        if (s?.match?.id !== data.matchId || !s.game?.strokes) return s;
        const strokes = [...s.game.strokes],
          i = strokes.findIndex((x: any) => x.id === data.stroke.id);
        if (i >= 0)
          strokes[i] = {
            ...strokes[i],
            points: [...strokes[i].points, ...data.stroke.points],
          };
        else strokes.push(data.stroke);
        return { ...s, game: { ...s.game, strokes } };
      });
    const onQarrabetUpdate = (data: any) =>
      setRoom((s: any) => applyQarrabetUpdate(s, data));
    socket.on("connect", onConnect);
    socket.on("connect_error", onConnectError);
    socket.on("disconnect", () => setConnected(false));
    socket.on("sessionClosed", () => {
      if (!display) saveCloudPlayerId(null);
      setCloudStatus("SESSION_CLOSED");
      setRoom(null);
      socket.disconnect();
    });
    socket.on("identityCleared", () => {
      if (currentMode === "cloud") {
        saveCloudPlayerId(null);
        setRoom(null);
        socket.disconnect();
      } else {
        credential.current = null;
        storage.remove("sahra-identity");
      }
      setError("المضيف شال المستخدمين من الغرفة. فيكن تفوتوا من جديد.");
    });
    socket.on("stroke", onStroke);
    socket.on("qarrabet:update", onQarrabetUpdate);
    fetch("/api/info")
      .then((response) => response.json())
      .then((data) => {
        setInfo(data);
        currentMode = data.mode === "cloud" ? "cloud" : "lan";
        setMode(currentMode);
        if (currentMode === "cloud") storage.remove("sahra-cloud-identity");
        if (currentMode === "lan") {
          socket.auth = { sync: 1 };
          socket.connect();
        } else if (display) {
          if (!initialRoomCode) return setCloudStatus("INVITE_INVALID");
          socket.auth = {
            sync: 1,
            roomCode: initialRoomCode,
            display: true,
          };
          socket.connect();
        } else if (data.playerId) {
          saveCloudPlayerId(data.playerId);
          socket.auth = { sync: 1, playerId: data.playerId };
          socket.connect();
        }
      })
      .catch(() => {
        setCloudStatus("SERVER_UNAVAILABLE");
        setError("ما قدرنا نحمّل عنوان الشبكة");
      });
    return () => {
      window.clearTimeout(retry);
      stopViews();
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [display]);
  useEffect(() => {
    document.documentElement.dataset.reduced = String(reduce);
    storage.set("sahra-motion", String(reduce));
  }, [reduce]);
  useEffect(() => {
    if (
      !room?.lastResult ||
      reduce ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const animations: Animation[] = [];
    const symbol = winnerRef.current?.querySelector(".winner-symbol");
    const copy = winnerRef.current?.querySelector(".winner-copy");
    if (symbol)
      animations.push(
        symbol.animate(
          [
            {
              transform: "translateY(18px) rotate(-12deg) scale(.65)",
              opacity: 0,
            },
            { transform: "translateY(0) rotate(0) scale(1)", opacity: 1 },
          ],
          { duration: 650, easing: "cubic-bezier(.2,.8,.25,1.2)" },
        ),
      );
    if (copy)
      animations.push(
        copy.animate(
          [
            { transform: "translateY(16px)", opacity: 0 },
            { transform: "translateY(0)", opacity: 1 },
          ],
          { duration: 400, delay: 150, fill: "backwards", easing: "ease-out" },
        ),
      );
    return () => animations.forEach((animation) => animation.cancel());
  }, [room?.lastResult?.matchId, reduce]);
  const act: Send = async (data) => {
    try {
      const result = await send(room, data);
      setError("");
      if (!muted) tone();
      return result;
    } catch (e) {
      setError((e as Error).message);
      return { ok: false };
    }
  };
  const join = async () => {
    setJoining(true);
    try {
      const result = await request("join", {
        name,
        hostCode: hostCode || undefined,
      });
      credential.current = result.credential;
      storage.set("sahra-identity", result.credential);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setJoining(false);
    }
  };
  const cloudCreated = (identity: { id: string }) => {
    saveCloudPlayerId(identity.id);
    socket.auth = { sync: 1, playerId: identity.id };
    setCloudStatus("");
    socket.connect();
  };
  const cloudJoin = async (name: string, roomCode: string) => {
    setCloudStatus("");
    try {
      const response = await fetch("/api/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, roomCode }),
      });
      const data = await response.json();
      if (!response.ok) return setCloudStatus(data.error);
      cloudCreated(data);
    } catch {
      setCloudStatus("SERVER_UNAVAILABLE");
    }
  };
  const forgetCloudIdentity = async () => {
    if (!confirm("بدّك تطلع من السهرة وتلغي هويتك؟")) return;
    try {
      const response = await fetch("/api/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: cloudPlayerId.current }),
      });
      if (!response.ok) throw new Error();
      saveCloudPlayerId(null);
      setCloudStatus("");
      setRoom(null);
      socket.disconnect();
      setError("");
    } catch {
      setError("ما قدرنا نطلّعك. خلّص اللعبة وسلّم الإدارة بالأول.");
    }
  };
  const playerName = (id: string) =>
    room?.players.find((p: any) => p.id === id)?.name || "لاعب";
  const host = room?.selfId && room.selfId === room.hostId;
  const owner =
    room?.selfId &&
    room.selfId === (mode === "cloud" ? room.ownerId : room.hostId);
  const temporaryHost = mode === "cloud" && host && !owner;
  const temporaryHostActive =
    mode === "cloud" && !!room?.ownerId && room.hostId !== room.ownerId;
  const judgeConnected =
    !!room?.match?.judge &&
    room.players.some((p: any) => p.id === room.match.judge && p.connected);
  const current = catalog.find((g) => g.id === room?.match?.game);
  const matchKey = room?.match?.id;
  const tieName = (p: string) =>
    room?.match?.game === "career"
      ? room.game.groups
          .find((team: string[]) => team.includes(p))
          .map(playerName)
          .join(" و ")
      : playerName(p);
  const gameViews: any = {
    quick: QuizView,
    career: CareerView,
    coins: CoinsView,
    finger: QuizView,
    bluff: BluffView,
    bara: BaraView,
    taboo: TabooView,
    artist: ArtistView,
    telephone: TelephoneView,
    mafia: MafiaView,
    thirty: ThirtyView,
    wink: WinkView,
    hotpotato: HotPotatoView,
    wave: WaveView,
    laugh: LaughView,
    court: CourtView,
    message: MessageView,
    mission: MissionView,
    qarrabet: QarrabetView,
  };
  const View = gameViews[current?.id || "quick"];
  const pocketScreen =
    mode === "cloud" && !display && !room?.selfId
      ? "cloud"
      : display && !room
        ? ""
        : !room ||
            room.recovering ||
            (!room.selfId && !display) ||
            (display && !room.displayEnabled)
          ? ""
          : room.lastResult
            ? room.lastResult.game === "quick"
              ? "quick-result"
              : ""
            : room.match
              ? room.match.game === "quick"
                ? "quick"
                : ""
              : "lobby";
  return (
    <div
      className={`app pp${display ? " display" : ""}${pocketScreen ? ` screen-${pocketScreen}` : ""}`}
      data-screen={pocketScreen || undefined}
    >
      <header className="topbar">
        <a href="/" className="brand" aria-label="سهرة — الرئيسية">
          <span className="brand-mark">س</span>
          <b>
            سهرة<span>اللعبة بتجمعنا</span>
          </b>
        </a>
        <div className="top-actions">
          <span className={`connection ${connected ? "online" : ""}`}>
            <i />
            {connected
              ? "متصلين"
              : mode === "cloud" && !hasCloudIdentity
                ? "سهرة أونلاين"
                : "عم نرجع الاتصال"}
          </span>
          <button
            type="button"
            className="icon-button theme-toggle"
            aria-label={
              theme === "dark" ? "تفعيل الوضع الفاتح" : "تفعيل الوضع الداكن"
            }
            aria-pressed={theme === "light"}
            onClick={toggleTheme}
          >
            {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
          </button>
          <button
            className="icon-button"
            aria-label={muted ? "شغّل الصوت" : "اكتم الصوت"}
            onClick={() => {
              storage.set("sahra-mute", String(!muted));
              setMuted(!muted);
              if (muted) tone();
            }}
          >
            {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>
          {mode === "cloud" &&
            room?.selfId &&
            !owner &&
            !room.match &&
            !room.recovering && (
              <Button kind="quiet" onClick={forgetCloudIdentity}>
                تسجيل خروج
              </Button>
            )}
          {display && (
            <button
              className="icon-button"
              aria-label="ملء الشاشة"
              onClick={() =>
                void document.documentElement.requestFullscreen?.()
              }
            >
              <Expand size={19} />
            </button>
          )}
          <label className="motion-toggle">
            <input
              type="checkbox"
              checked={reduce}
              onChange={(e) => setReduce(e.target.checked)}
            />
            حركة أقل
          </label>
        </div>
      </header>
      {!connected && (mode !== "cloud" || !!room?.selfId || display) && (
        <div className="connection-warning" role="status">
          الاتصال فاصل. رح نرجعك تلقائياً بنفس هويتك. لا تسكّر الصفحة.
        </div>
      )}
      {error && (
        <div className="toast" role="alert">
          <span>{error}</span>
          <button aria-label="إغلاق الرسالة" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}
      {mode === "lan" &&
        room?.selfId &&
        room.hostId !== room.selfId &&
        !room.players.some((p: any) => p.id === room.hostId && p.connected) && (
          <HostRecovery act={act} />
        )}
      {mode === "cloud" && room?.selfId && temporaryHostActive && (
        <div className="notice temporary-host" role="status">
          {temporaryHost ? (
            <>
              <strong>إنت مضيف مؤقت.</strong> صاحب السهرة فاصل، فهالإدارة مؤقتة:
              فيك تختار اللعبة، تبلّشها، توقّفها، تكمّلها، تبدّل الحكم الفاصل وتلغي
              المباراة. الدعوات، شاشة العرض، إزالة اللاعبين، تصفير النقاط، نقل
              الملكية وإنهاء السهرة لصاحب السهرة بس.
            </>
          ) : (
            <>
              <strong>صاحب السهرة فاصل.</strong> الإدارة المؤقتة عند{" "}
              {playerName(room.hostId)}.
            </>
          )}
        </div>
      )}
      {mode === "cloud" &&
        room?.selfId &&
        room.hostId !== room.selfId &&
        !room.players.some((p: any) => p.id === room.hostId && p.connected) && (
          <div className="notice" role="status">
            صاحب السهرة فاصل. بنرجعه تلقائياً، أو بتنتقل الإدارة للاعب متصل حتى
            تكمّل السهرة.
          </div>
        )}
      {mode === "cloud" && !display && !room?.selfId ? (
        <CloudEntry
          sessionActive={!!info?.sessionActive}
          initialCode={initialRoomCode}
          status={cloudStatus}
          hasCredential={hasCloudIdentity}
          onCreated={cloudCreated}
          onJoin={cloudJoin}
          onForget={forgetCloudIdentity}
          onStatus={setCloudStatus}
        />
      ) : mode === "cloud" && display && !room ? (
        <main className="waiting">
          <h1>
            {cloudStatus === "SESSION_CLOSED"
              ? "السهرة انقفلت"
              : "ما في عرض متاح"}
          </h1>
          <p>
            {cloudStatus
              ? "راجع الدعوة مع المضيف أو اطلب دعوة جديدة."
              : "عم نتصل بشاشة العرض…"}
          </p>
        </main>
      ) : !room ? (
        <div className="loading">عم نجهّز السهرة…</div>
      ) : room.recovering ? (
        <main className="match-shell notice" role="alert">
          <h1>اللعبة موقوفة</h1>
          <p>{room.pauseReason}</p>
          {host && (
            <Button onClick={() => void act({ type: "recover" })}>
              استرجع اللعبة
            </Button>
          )}
        </main>
      ) : !room.selfId && !display ? (
        <main className="join-page">
          <div className="join-art" aria-hidden="true">
            <img
              className="join-art-img"
              src="/art/lobby.webp"
              alt=""
              width="1024"
              height="1024"
            />
          </div>
          <div className="join-copy">
            <span className="connection-label">
              <Wifi size={15} /> ألعاب عالواي فاي
            </span>
            <h1>الرفقة ناطرتك.</h1>
            <p>
              عشر ألعاب. تلفونك بإيدك.
              <br />
              وسهرة ما بدها إنترنت.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void join();
              }}
            >
              <label>
                شو منناديلك؟
                <input
                  autoComplete="nickname"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={28}
                  placeholder="إسمك بالسهرة"
                  required
                  minLength={2}
                />
              </label>
              {!room.hostId && (
                <details>
                  <summary>أنا مضيف السهرة</summary>
                  <label>
                    رمز المضيف من اللابتوب
                    <input
                      type="password"
                      value={hostCode}
                      onChange={(e) => setHostCode(e.target.value)}
                      autoComplete="off"
                      placeholder="افتح runtime/host-code.txt"
                    />
                  </label>
                </details>
              )}
              <Button
                className="full"
                disabled={joining || !connected || name.trim().length < 2}
              >
                {joining ? "عم نفوّت…" : "فوت عالسهرة"}
                <ArrowLeft size={18} />
              </Button>
            </form>
            {credential.current && (
              <Button
                kind="quiet"
                onClick={() => {
                  credential.current = null;
                  storage.remove("sahra-identity");
                  setError(
                    "هلق فيك تدخل باسم جديد. الاسم السابق بيضل محجوز للمضيف.",
                  );
                }}
              >
                استخدم هوية جديدة بهالمتصفح
              </Button>
            )}
            <small className="muted">
              خليك ع نفس المتصفح. هويتك بتضل محفوظة بين الألعاب.
            </small>
          </div>
        </main>
      ) : display && !room.displayEnabled ? (
        <main className="waiting">
          <h1>شاشة العرض مطفّاية</h1>
          <p>المضيف فيه يشغّلها من تلفونه.</p>
        </main>
      ) : room.lastResult ? (
        <main className="winner-page" ref={winnerRef}>
          <div className="winner-symbol" aria-hidden="true">
            {room.lastResult.cancelled ? (
              "↩"
            ) : (
              <img
                className="winner-art"
                src="/art/winner.svg"
                alt=""
                width="200"
                height="170"
              />
            )}
          </div>
          <div className="winner-copy">
            <span className="gold">
              {catalog.find((g) => g.id === room.lastResult.game)?.name ??
                "لعبة سابقة"}
            </span>
            <h1>
              {room.lastResult.cancelled ? "منرجع عاللوبي" : "هيدي إلكن!"}
            </h1>
            <h2>
              {room.lastResult.winners.length
                ? room.lastResult.winners.map(playerName).join("، ")
                : "ما في فايز هالمرة"}
            </h2>
            <p>
              {room.lastResult.cancelled
                ? "المباراة انلغت. نقاط السهرة السابقة محفوظة، وما نضافت نقاط."
                : room.lastResult.winners.length
                  ? "+1 نقطة سهرة لكل فائز. مبروك!"
                  : "ولا واحد حقّق شرط الفوز. ما انضافت نقاط سهرة."}
            </p>
            <ScoreList scores={room.lastResult.scores} name={playerName} />
            {host && (
              <Button onClick={() => void act({ type: "lobby" })}>
                لعبة تانية؟ يلّا <ArrowLeft size={18} />
              </Button>
            )}
            {!host && (
              <p className="muted">
                {temporaryHostActive
                  ? "ناطرين المضيف المؤقت يختار اللعبة الجاية"
                  : "ناطرين المضيف يختار اللعبة الجاية"}
              </p>
            )}
          </div>
        </main>
      ) : room.match ? (
        <main
          className={"match-shell"}
          style={{ "--game-color": current?.color } as any}
        >
          <div className="match-heading">
            <div>
              <span className="gold">
                {phases[room.game.phase] || room.game.phase}
              </span>
              <h1>{current?.name}</h1>
              {room.match.game === "thirty" &&
                ["auctionBid", "auctionAnswer"].includes(room.game.phase) && (
                  <strong className="gold">العرض {room.game.bid || "—"}</strong>
                )}
              <span className="pill">
                {room.match.judge && room.selfId === room.match.judge
                  ? "إنت الحكم"
                  : room.match.participants.includes(room.selfId)
                    ? "إنت مشارك"
                    : "شاشة المتفرّجين"}
              </span>
            </div>
            {room.match.game !== "qarrabet" && (
              <Timer
                deadline={room.game.deadline}
                serverTime={room.serverTime}
              />
            )}
          </div>
          {room.paused && (
            <div className="notice">
              <h3>اللعبة موقوفة</h3>
              <p>{room.pauseReason}</p>
              {host && (
                <Button onClick={() => void act({ type: "resume" })}>
                  كمّل اللعبة
                </Button>
              )}
            </div>
          )}
          <div
            className={room.paused ? "game-content paused" : "game-content"}
            aria-disabled={room.paused}
          >
            <Suspense fallback={<p>عم نحمّل اللعبة…</p>}>
              <View
                key={`${matchKey}-${room.game.round || ""}`}
                room={room}
                act={act}
                name={playerName}
              />
            </Suspense>
            {room.game.phase === "tie" && (
              <div className="panel">
                <h2>تعادل بالنقاط</h2>
                <p>
                  المضيف بيحسم بعد ما تتّفقوا عالفائز. ما توزّعت نقاط سهرة بعد.
                </p>
                {room.game.tied.map((p: string) =>
                  host ? (
                    <Button
                      key={p}
                      onClick={() => void act({ type: "decide", target: p })}
                    >
                      اعتمد فوز {tieName(p)}
                    </Button>
                  ) : (
                    <p key={p}>{tieName(p)}</p>
                  ),
                )}
              </div>
            )}
          </div>
          {host && (
            <details className="host-controls">
              <summary>إدارة المباراة</summary>
              <div className="actions">
                <Button
                  kind="secondary"
                  onClick={() =>
                    void act({ type: room.paused ? "resume" : "pause" })
                  }
                >
                  {room.paused ? "كمّل" : "وقّف مؤقتاً"}
                </Button>
                <Button kind="danger" onClick={() => setCancel(true)}>
                  إلغاء المباراة
                </Button>
              </div>
              {room.match.judge && (!temporaryHost || !judgeConnected) && (
                <label>
                  نقل دور الحكم
                  <select
                    value={newJudge}
                    onChange={(e) => setNewJudge(e.target.value)}
                  >
                    <option value="">اختار حكم جديد</option>
                    {room.players
                      .filter(
                        (p: any) =>
                          p.connected &&
                          !room.match.participants.includes(p.id),
                      )
                      .map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                  <Button
                    kind="secondary"
                    disabled={!newJudge}
                    onClick={() =>
                      void act({ type: "judgeTransfer", target: newJudge })
                    }
                  >
                    انقل دور الحكم
                  </Button>
                </label>
              )}
            </details>
          )}
        </main>
      ) : (
        <main className="lobby-shell">
          <Lobby
            room={room}
            act={act}
            info={info}
            display={display}
            mode={mode || "lan"}
          />
        </main>
      )}
      <footer>
        {mode === "cloud" ? "سهرة خاصة أونلاين" : "سهرة ع نفس الشبكة"}
        <span>•</span> اللعبة بتتغيّر، الرفقة بتضلّ
      </footer>
      {cancel && (
        <div className="modal-backdrop">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-title"
          >
            <h2 id="cancel-title">نلغي هالمباراة؟</h2>
            <p>
              رح نوقف اللعبة ونرجع عاللوبي بلا نقاط جديدة. نقاط المباريات
              السابقة بتضلّ.
            </p>
            <div className="actions">
              <Button
                kind="danger"
                onClick={() => {
                  setCancel(false);
                  void act({ type: "cancel", confirm: true });
                }}
              >
                إيه، إلغي المباراة
              </Button>
              <Button kind="secondary" onClick={() => setCancel(false)}>
                خلّينا نكمّل
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
