import { useEffect, useState } from "react";
import {
  Trophy,
  Check,
  Users,
  Wifi,
  QrCode,
  ArrowLeft,
} from "lucide-react";
import {
  catalog,
  defaultSettings,
  needsJudge,
  type GameId,
  type Settings,
} from "../shared/catalog";
import { Button } from "./common";
import type { Send } from "./net";
import {
  MODE_INFO,
  isMode,
  teamCountOptions,
  teamDef,
  teamIdsForCount,
} from "../shared/qarrabet";
export default function Lobby({
  room,
  act,
  info,
  display,
  mode,
}: {
  room: any;
  act: Send;
  info: any;
  display: boolean;
  mode: "lan" | "cloud";
}) {
  const host = room.selfId === room.hostId;
  const owner = mode === "cloud" ? room.selfId === room.ownerId : host;
  const temporaryHost = mode === "cloud" && host && !owner;
  const temporaryHostActive =
    mode === "cloud" && !!room.ownerId && room.hostId !== room.ownerId;
  const playerLabel = (p: any) => {
    if (mode === "cloud") {
      if (p.id === room.ownerId)
        return p.connected ? "صاحب السهرة" : "صاحب السهرة · فاصل";
      if (p.id === room.hostId) return "مضيف مؤقت";
    } else if (p.id === room.hostId) return "المضيف";
    return p.connected ? "جاهز يلعب" : "الاتصال فاصل";
  };
  const [selected, setSelected] = useState<GameId>("quick"),
    [chosen, setChosen] = useState<string[]>([]),
    [judge, setJudge] = useState(""),
    [settings, setSettings] = useState<Settings>({ ...defaultSettings }),
    [invite, setInvite] = useState(false);
  const [management, setManagement] = useState<
    "resetScores" | "removeAllUsers" | "endSession" | null
  >(null);
  const [managing, setManaging] = useState(false);
  const game = catalog.find((g) => g.id === selected)!;
  const withJudge = needsJudge(game, settings);
  const careerTeams = selected === "career" && settings.careerTeams;
  const online = room.players.filter((p: any) => p.connected);
  const invitation = mode === "cloud" ? room.invitation : null;
  const participants = chosen.filter(
    (id) =>
      (!withJudge || id !== judge) && online.some((p: any) => p.id === id),
  );
  const qarrabetMode =
    selected === "qarrabet" && isMode(settings.qarrabetMode)
      ? settings.qarrabetMode
      : "individual";
  const qarrabetTeams = Number(settings.qarrabetTeams ?? 2);
  const qarrabetTeamChoices = teamCountOptions(participants.length);
  const qarrabetValid =
    selected !== "qarrabet" ||
    (participants.length >= MODE_INFO[qarrabetMode].minPlayers &&
      participants.length <= MODE_INFO[qarrabetMode].maxPlayers &&
      (qarrabetMode !== "teams" ||
        (Number.isInteger(qarrabetTeams) &&
          qarrabetTeamChoices.includes(qarrabetTeams))));
  useEffect(() => {
    setChosen(online.map((p: any) => p.id));
  }, [room.players.map((p: any) => p.id).join(",")]);
  const choose = (id: GameId) => {
    setSelected(id);
    setSettings({
      ...defaultSettings,
      seconds:
        id === "coins"
          ? 20
          : id === "thirty" || id === "wave"
            ? 30
            : id === "taboo"
              ? 60
              : id === "bluff"
                ? 30
                : id === "laugh"
                  ? 40
                  : id === "court"
                    ? 30
                    : id === "message"
                      ? 30
                      : id === "mission"
                        ? 180
                        : 10,
      rounds: ["coins", "bluff"].includes(id)
        ? 5
        : id === "wave" || id === "message"
          ? 6
          : id === "laugh"
            ? 3
            : id === "court"
              ? 5
              : id === "mission"
                ? 2
                : 10,
    });
  };
  const field = (key: string, label: string, min: number, max: number) => (
    <label>
      {label}
      <input
        type="number"
        value={Number(settings[key])}
        min={min}
        max={max}
        onChange={(e) =>
          setSettings((s) => ({ ...s, [key]: Number(e.target.value) }))
        }
      />
    </label>
  );
  const toggle = (key: string, label: string) => (
    <label className="check">
      <input
        type="checkbox"
        checked={Boolean(settings[key])}
        onChange={(e) =>
          setSettings((s) => ({ ...s, [key]: e.target.checked }))
        }
      />
      {label}
    </label>
  );
  const countValid =
    participants.length >= game.min &&
    participants.length <= game.max &&
    qarrabetValid &&
    (selected !== "thirty" || participants.length % 2 === 0) &&
    (!careerTeams ||
      (participants.length >= 4 && participants.length % 2 === 0)) &&
    (!withJudge || (judge && online.some((p: any) => p.id === judge)));
  return (
    <div className="lobby-layout">
      <div className="lobby-main">
        <section className="lobby-intro">
          <div>
            <span className="connection-label">
              <i />
              <Wifi size={14} /> عالواي فاي، سوا
            </span>
            <h1>
              جمّع الرفقة.
              <br />
              خلّينا نلعب.
            </h1>
            <p>
              {host
                ? temporaryHost
                  ? "صاحب السهرة فاصل. إنت مضيف مؤقت: اختار اللعبة، حضّر الفرق، وبلّش السهرة. الملكية والدعوات والشاشة بتضلّ لصاحب السهرة."
                  : "اختار اللعبة، حضّر الفرق، وبلّش السهرة."
                : temporaryHostActive
                  ? "المضيف المؤقت عم يحضّر اللعبة. إنت جاهز للسهرة."
                  : "المضيف عم يحضّر اللعبة. إنت جاهز للسهرة."}
            </p>
          </div>
          <div className="intro-mark" aria-hidden="true">
            <img
              className="intro-art"
              src="/art/lobby.webp"
              alt=""
              width="1024"
              height="1024"
            />
          </div>
        </section>
        <div className="section-heading">
          <h2>شو منلعب الليلة؟</h2>
          <span>{catalog.length} لعبة · سهرة وحدة</span>
        </div>
        <div className="game-grid">
          {catalog.map((g) => (
            <button
              key={g.id}
              className={`game-card ${selected === g.id ? "selected" : ""}`}
              data-game={g.id}
              style={{ "--game-color": g.color } as any}
              onClick={() => choose(g.id)}
              aria-pressed={selected === g.id}
            >
              <img
                className="game-art"
                src={`/art/${g.id}.webp`}
                alt=""
                aria-hidden="true"
                width="320"
                height="320"
              />
              <div className="game-card-top">
                {selected === g.id ? (
                  <Check size={18} strokeWidth={2.5} />
                ) : (
                  <span className="game-count">
                    {g.id === "thirty" ? "٢ أو ٤" : `${g.min}–${g.max}`}
                    <Users size={12} />
                  </span>
                )}
              </div>
              <h3>{g.name}</h3>
              <p>{g.tag}</p>
            </button>
          ))}
        </div>
        {host && (
          <section
            className="setup panel"
            data-game={selected}
            style={{ "--game-color": game.color } as any}
          >
            <div className="section-heading">
              <div>
                <small className="gold">
                  {temporaryHost
                    ? "مضيف مؤقت — صاحب السهرة فاصل"
                    : "حضّروا اللعبة"}
                </small>
                <h2>{game.name}</h2>
              </div>
              <span className="pill">
                {selected === "qarrabet"
                  ? qarrabetMode === "teams"
                    ? "٤–٢٠"
                    : qarrabetMode === "coop"
                      ? "١–٢٠"
                      : "٢–٢٠"
                  : selected === "thirty"
                    ? "٢ أو ٤"
                    : `${game.min}–${game.max}`}{" "}
                لاعبين{withJudge ? " + حكم" : ""}
              </span>
            </div>
            <p>{game.description}</p>
            {selected === "qarrabet" && (
              <div className="qarrabet-setup">
                <label>
                  وضع قرّبت!
                  <select
                    value={qarrabetMode}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        qarrabetMode: e.target.value,
                        qarrabetTeams: Math.min(
                          Number(s.qarrabetTeams ?? 2),
                          Math.max(2, teamCountOptions(participants.length).at(-1) ?? 2),
                        ),
                      }))
                    }
                  >
                    <option value="individual">
                      كل مين لحالو — فردي (٢–٢٠)
                    </option>
                    <option value="teams">
                      فرق — ٢ لـ٤ فرق متوازنة (٤–٢٠)
                    </option>
                    <option value="coop">كلنا سوا — تعاوني (١–٢٠)</option>
                  </select>
                </label>
                {qarrabetMode === "teams" && (
                  <label>
                    عدد الفرق
                    <select
                      value={qarrabetTeams}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          qarrabetTeams: Number(e.target.value),
                        }))
                      }
                    >
                      {qarrabetTeamChoices.length === 0 && (
                        <option value={2}>بدكن لاعبين أكتر</option>
                      )}
                      {qarrabetTeamChoices.map((count) => {
                        const teams = teamIdsForCount(count).map(
                          (id) => teamDef(id)?.short ?? id,
                        );
                        return (
                          <option key={count} value={count}>
                            {count} فرق — {teams.join("، ")}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                )}
                <p className="muted">
                  {MODE_INFO[qarrabetMode].description} الجولة ٥ دقايق، وكل
                  تخمين مقبول بياخد ثانيتين قبل التالي. الفرق بتتوزّع
                  بالتناوب حسب ترتيب المشاركين (الفرق بينها لاعب واحد كحد
                  أقصى).
                </p>
                <p className="muted qarrabet-credit">
                  بيانات الكلمات من FastText (CC BY-SA 3.0) ·{" "}
                  <a href="/licenses/qarrabet-data.txt" target="_blank" rel="noreferrer">
                    الإشعارات والتراخيص
                  </a>
                </p>
              </div>
            )}
            {selected === "career" && (
              <>
                <label>
                  طريقة الجواب
                  <select
                    value={String(settings.careerMode)}
                    onChange={(e) =>
                      setSettings({ ...settings, careerMode: e.target.value })
                    }
                  >
                    <option value="type">كتابة — التصحيح تلقائي</option>
                    <option value="buzz">جرس مع حكم مستقلّ</option>
                    <option value="bet">رهان بقطع وهميّة</option>
                  </select>
                </label>
                {toggle("careerTeams", "فريقين متساويين (٤ لاعبين أو أكتر)")}
                <p className="muted">
                  {settings.careerMode === "bet"
                    ? "معك ١٠٠٠ قطعة. جواب واحد بكل جولة. الصح بيربّحك قيمة الرهان × المضاعف، والغلط بيخسّرك الرهان."
                    : settings.careerMode === "buzz"
                      ? "بعد كبسة الجرس، الجواب الغلط أو انتهاء وقت الجواب بيخصم ٥٠ نقطة وبيوقفك للمحطّة الجاية."
                      : "أوّل جواب صح بيربح الجولة. الغلط بينطّرك للمحطّة الجاية."}{" "}
                  {careerTeams ? "كل الفريق بيتشارك المحاولة والرصيد." : ""}
                </p>
              </>
            )}
            {withJudge && (
              <label>
                مين الحكم؟ (خارج المشاركين)
                <select
                  value={judge}
                  onChange={(e) => setJudge(e.target.value)}
                >
                  <option value="">اختار حكم متصل</option>
                  {online.map((p: any) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <h3>مين رح يلعب؟</h3>
            <div className="participant-grid">
              {room.players.map((p: any) => (
                <label
                  key={p.id}
                  className={`participant ${participants.includes(p.id) ? "chosen" : ""}`}
                >
                  <input
                    type="checkbox"
                    disabled={!p.connected || (withJudge && p.id === judge)}
                    checked={participants.includes(p.id)}
                    onChange={(e) =>
                      setChosen((ps) =>
                        e.target.checked
                          ? [...ps, p.id]
                          : ps.filter((id) => id !== p.id),
                      )
                    }
                  />
                  <span>{p.name}</span>
                  <small>
                    {withJudge && p.id === judge
                      ? "الحكم"
                      : !p.connected
                        ? "فاصل"
                        : selected === "qarrabet" &&
                            qarrabetMode === "teams" &&
                            participants.includes(p.id)
                          ? (() => {
                              const ids = teamIdsForCount(qarrabetTeams);
                              const team = teamDef(
                                ids[
                                  participants.indexOf(p.id) %
                                    Math.max(1, ids.length)
                                ],
                              );
                              return team?.name ?? "";
                            })()
                          : (selected === "taboo" ||
                                selected === "thirty" ||
                                selected === "wave" ||
                                selected === "message" ||
                                careerTeams) &&
                              participants.includes(p.id)
                            ? `فريق ${(participants.indexOf(p.id) % 2) + 1}`
                            : ""}
                  </small>
                </label>
              ))}
            </div>
            <details className="settings" open>
              <summary>إعدادات اللعبة</summary>
              <div className="settings-grid">
                {selected === "mission" && (
                  <>
                    {field("rounds", "عدد الجولات", 1, 20)}
                    {field("seconds", "وقت المهمّة (ثانية)", 30, 600)}
                    <p className="muted">
                      كل لاعب بياخد مهمّة سرّية مختلفة على تلفونه — حدا ما
                      بيشوف مهمّة التاني، وفيك تكشف مهمّتك وتخبّيها بلمسة.
                      لفّوا على بعض، احكوا، وراقبوا: لمّا تخلّص مهمّتك اضغط
                      «ادّعي الإنجاز». ادّعاءات الإنجاز بتنعرض وحدة وحدة على
                      كل الرفقة: كل لاعب غير صاحب الادّعاء بيقدر يأكّد أو
                      يتحدّى، وصاحب الادّعاء ما بيصوّت على نفسه. الإنجاز بينقبل
                      بس إذا أكّدته أغلبية كل الرفقة (غير صاحب الادّعاء)؛
                      الادّعاء المرفوض أو اللي ما تقدّم ما بياخد نقاط. إذا ما
                      في ولا إنجاز مقبول بكل المباراة، ما في فايز وما بتنضاف
                      نقاط سهرة؛ وإذا تعادل أكتر من لاعب على أعلى نقاط
                      المقبولة، كلهم بيتشاركوا الفوز بدون ما يختار المضيف فايز.
                    </p>
                  </>
                )}
                {selected === "message" && (
                  <>
                    <label>
                      أقصى عدد جولات مزدوجة
                      <select
                        value={Number(settings.rounds)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            rounds: Number(e.target.value),
                          })
                        }
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} جولات
                          </option>
                        ))}
                      </select>
                    </label>
                    {field(
                      "seconds",
                      "وقت التلاخيص والتخمين (ثانية)",
                      10,
                      120,
                    )}
                    <p className="muted">
                      فريقين متوازنين (حتى لو العدد فردي): كل فريق عنده ٤
                      كلمات سرّية مرقّمة من ١ لـ٤، ثابتة طول المباراة وخاصة
                      فيه. كل رسالة، المرسل بياخد سرّاً تسلسل من ٣ أرقام
                      مختلفة من ١ لـ٤ وبيكتب ٣ تلاخيص بالترتيب — بدون كلمات
                      فريقكم السرّية أو أرقامها أو أجزاء/تشويهات منها. بعدها
                      رفقة المرسل بتتفق على تسلسل واحد وتثبّته، وفريق الخصم
                      بيحاول يعترض بنفس الوقت بتسلسل خاص فيه، بناءً على
                      التلاخيص والتسلسلات اللي انكشفت قبل. التخمينات بتضل
                      سرّية للطرفين لحد الكشف. أول رسالة من كل فريق محمية من
                      الاعتراض ليعرف الخصم شوي معلومات. بعد الكشف بتنعرض
                      التسلسلات والتلاخيص وبيتحدّث سجل التلاخيص العام. اعتراضان
                      ناجحان بيربّحوا فريق الاعتراض، وفشل رسالتين لفريق بيعطي
                      الفريق التاني الفوز — بس بعد ما يكملوا الفريقين فرصتهم
                      بجولة مزدوجة كاملة. إذا ما انحسمت بالحد الأقصى للجولات،
                      الترتيب محسوم: اعتراضات أكتر، بعدها فشل أكتر للخصم،
                      بعدها رسائل ناجحة أكتر، وبعدها فشل أقل؛ التعادل التام
                      بيتشارك فيه الفريقين. ما في اختيار فايز من المضيف.
                    </p>
                  </>
                )}
                {selected === "court" && (
                  <>
                    {field("rounds", "عدد الجلسات (الجولات)", 1, 20)}
                    {field(
                      "courtProsecutionSeconds",
                      "وقت كلمة الادعاء (ثانية)",
                      10,
                      120,
                    )}
                    {field(
                      "courtDefenseSeconds",
                      "وقت كلمة الدفاع (ثانية)",
                      10,
                      120,
                    )}
                    {field(
                      "courtDefendantSeconds",
                      "وقت كلمة المتهم (ثانية)",
                      10,
                      120,
                    )}
                    {field(
                      "courtVoteSeconds",
                      "وقت تصويت هيئة المحكمة (ثانية)",
                      5,
                      120,
                    )}
                    <p className="muted">
                      كل جلسة قضية جديدة مع أدلة. ما في دور قاضٍ إضافي: الأدوار
                      بس محامي اتهام، محامي دفاع، متهم، والباقي هيئة محكمة
                      (بتدور بعدالة بين اللاعبين). في ثلاث مراحل كلام محدّدة
                      بالوقت: مرافعة الاتهام (٣٠ ثانية افتراضياً)، مرافعة الدفاع
                      (٣٠ ثانية)، وبعدها كلمة المتهم (٢٠ ثانية) — وهون بينكشف
                      الدليل المفاجئ. كل متكلّم بيقدر يخلّص كلمته بكير قبل ما
                      يخلص وقته. بعدها هيئة المحكمة بتصوّت بسرّية (١٥ ثانية
                      افتراضياً): مجرم ولا بريء؟ عند التعادل أو غياب الأصوات
                      الشك بيفيد المتهم فبيطلع بريء. بتنعرض النتيجة إجمالية بس
                      وما بتنعرض أصوات الأفراد. الحكم بالإدانة بيعطي محامي
                      الاتهام +٢؛ والبراءة بتعطي محامي الدفاع +٢ والمتهم +١؛
                      وأعضاء الهيئة ما بياخدوا نقاط فردية حتى ما تنكشف أصواتهم.
                    </p>
                  </>
                )}
                {selected === "laugh" && (
                  <>
                    {field("rounds", "عدد الجولات", 1, 20)}
                    {field("seconds", "وقت كتابة الجواب (ثانية)", 10, 120)}
                    {field(
                      "laughVoteSeconds",
                      "وقت التصويت لكل مبارزة (ثانية)",
                      5,
                      120,
                    )}
                    <p className="muted">
                      كل جولة بيطلع سؤال مضحك، وكل اللاعبين بيكتبوا جواب سرّي
                      بلا ما يعرفوا مين كتب شو. بعدها الأجوبة بتتبارز وجه لوجه
                      بنظام خروج المغلوب: صاحب الجوابين ما بيصوّت بمبارزته،
                      وباقي الرفقة المتصلة بتصوّت للأضحك. كل تصويت صح للجواب
                      الرابح بيعطي المصوّت +١، وكل فوز بمبارزة بيعطي صاحب
                      الجواب +٢، والتأهّل المباشر (Bye) بيعطي +٢ كمان. الأدوار
                      بتتوزّع بعدالة وما في جواب بياخد تأهّل مباشر مرتين قبل
                      ما ياخد الباقيين. إذا تعادل التصويت (أو ما وصّل ولا صوت)
                      بتصير جولة فاصلة قصيرة: أول صوت فيها بيحسم المبارزة؛ وإذا
                      ضلّت بلا أصوات بتنحسم القرعة بلا نقاط. اللاعب الفاصل ما
                      بيوقّف المبارزة إذا خلّص المتصلون التصويت. بعد الجولات،
                      الأكتر نقاط بيربح.
                    </p>
                  </>
                )}
                {selected === "wave" && (
                  <>
                    <label>
                      عدد الجولات
                      <select
                        value={Number(settings.rounds)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            rounds: Number(e.target.value),
                          })
                        }
                      >
                        {[2, 4, 6, 8, 10, 12, 14, 16, 18, 20].map((n) => (
                          <option key={n} value={n}>
                            {n} جولات
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      وقت التخمين (اختياري)
                      <select
                        value={Number(settings.seconds)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            seconds: Number(e.target.value),
                          })
                        }
                      >
                        <option value={0}>بدون وقّت</option>
                        <option value={15}>١٥ ثانية</option>
                        <option value={30}>٣٠ ثانية</option>
                        <option value={45}>٤٥ ثانية</option>
                        <option value={60}>دقيقة</option>
                        <option value={90}>٩٠ ثانية</option>
                        <option value={120}>دقيقتين</option>
                      </select>
                    </label>
                    <p className="muted">
                      اللاعبين بينقسموا بالتناوب ل فريقين متوازنين (الفرق بين
                      الفريقين لاعب واحد كحد أقصى)، فالأعداد الفردية مسموحة.
                      كل جولة فريق بيبثّ وواحد من لاعبينه بيصير «الموجّه»: بيشوف
                      هدف مخفي رقم من ١ لـ١٠ على الخط بين كلمتين، وبيقول تلميح
                      واحد بصوت عالي. بعدها رفقته بتخمّن رقم من ١ لـ١٠: ٤ نقاط
                      إذا التخمين مطابق للهدف بالضبط، ٣ إذا الفرق نقطة، ٢ إذا
                      الفرق نقطتين، ١ إذا الفرق ٣، وصفر إذا أبعد. وقت التخمين
                      اختياري؛ وإذا الموجّه فصل، الدور بينتقل لرفيقه المتصل
                      بالتيم.
                    </p>
                  </>
                )}
                {selected === "hotpotato" && (
                  <>
                    <label>
                      القلوب لكل لاعب
                      <select
                        value={Number(settings.hotpotatoLives)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            hotpotatoLives: Number(e.target.value),
                          })
                        }
                      >
                        <option value={1}>قلب واحد</option>
                        <option value={2}>قلبين</option>
                        <option value={3}>٣ قلوب</option>
                      </select>
                    </label>
                    <label>
                      صعوبة الألغاز
                      <select
                        value={String(settings.hotpotatoDifficulty)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            hotpotatoDifficulty: e.target.value,
                          })
                        }
                      >
                        <option value="easy">سهل</option>
                        <option value="normal">عادي</option>
                        <option value="hard">صعب</option>
                      </select>
                    </label>
                    <label>
                      سرعة القنبلة
                      <select
                        value={String(settings.hotpotatoSpeed)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            hotpotatoSpeed: e.target.value,
                          })
                        }
                      >
                        <option value="calm">هادية — وقت أطول</option>
                        <option value="normal">عادية</option>
                        <option value="fast">نارية — وقت قصير</option>
                      </select>
                    </label>
                    <p className="muted">
                      القنبلة بتدوّر عشوائياً بين الرفقة ووقتها سرّ! اللي
                      بتوصله القنبلة بياخد لغز تفاعلي: الجواب الصح بيمرّرها
                      لحاله عاللاعب الجاي، والغلط بيوقّفه شوي والقنبلة لسّا
                      عم تدق. ما في تمرير يدوي ولا اختيار للاعب الجاي. اللي
                      بتنفجر عنده بيخسر قلب، وآخر واحد بيضلّ عنده قلب بيربح.
                      وإذا قرّب وقت الانفجار كتير، ما بتلحق تمرّقها — بتنفجر
                      عند اللي ماسكها. الصعوبة بتغيّر الألغاز بس، وسرعة
                      القنبلة بتغيّر الوقّت المخفي بس.
                    </p>
                  </>
                )}
                {selected === "wink" && (
                  <>
                    <label>
                      طريقة الاتهام
                      <select
                        value={String(settings.winkAccusation)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            winkAccusation: e.target.value,
                          })
                        }
                      >
                        <option value="double">اتهام مزدوج — لاعبين يختاروا سوا</option>
                        <option value="individual">اتهام فردي — لاعب واحد يختار</option>
                      </select>
                    </label>
                    <label>
                      وقّت الجولة
                      <select
                        value={Number(settings.winkTimer)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            winkTimer: Number(e.target.value),
                          })
                        }
                      >
                        <option value={0}>بدون وقّت</option>
                        <option value={2}>دقيقتين</option>
                        <option value={3}>٣ دقايق</option>
                        <option value={5}>٥ دقايق</option>
                      </select>
                    </label>
                    {toggle(
                      "winkAccuseAfterFirst",
                      "ما في اتهام قبل أول انقتالة",
                    )}
                    <p className="muted">
                      القاتل بيغمز لواحد بهدوء. الضحية بتستنّى ٥ ثواني وبعدها
                      بتكبس «انقتلت». كل اللاعبين الأحياء — بغضّ النظر عن دورهم
                      السري — بيمشوا على نفس القواعد: بيقدروا يفتحوا اتهام،
                      ينضمّوا لإتهام، يختاروا مشتبه، أو يسجّلوا حالهم كضحية.
                      كل لاعب بيقدر يفتح اتهام مرة وحدة، واللعبة فيها ٣ اتهامات
                      كحد أقصى، وكل اتهام محدود بـ١٥ ثانية ثابتة. الاتهام
                      المزدوج لازم الاتنين يختاروا نفس المشتبه؛ إذا غلطوا
                      الاتنين بينشالوا. فصل أي لاعب حيّ بيوقف اللعبة مؤقتاً
                      بنفس الطريقة، والفصل بينحلّ بالرجوع أو بعد مهلة قصيرة.
                    </p>
                  </>
                )}
                {selected === "career" && (
                  <>
                    <label>
                      مستوى اللاعبين
                      <select
                        value={String(settings.careerLevel)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            careerLevel: e.target.value,
                          })
                        }
                      >
                        <option value="easy">سهل · نجوم معروفين</option>
                        <option value="medium">متوسّط</option>
                        <option value="hard">صعب</option>
                        <option value="expert">خبير</option>
                        <option value="mixed">متنوّع</option>
                        <option value="mixedCompetitive">متنوّع تنافسي</option>
                      </select>
                    </label>
                    {field("rounds", "عدد المسيرات", 1, 40)}
                    {field(
                      "careerInterval",
                      "ثواني لكل كشف (الأخير ١٠ عالأقل)",
                      3,
                      30,
                    )}
                    <small>
                      كل نادي بيظهر لحالو مع سنة من مسيرة اللاعب فيه.
                    </small>
                    {toggle("careerReverse", "بلّش من الأحدث")}
                  </>
                )}
                {["coins", "quick", "finger", "bluff"].includes(selected) && (
                  <label>
                    نوع الأسئلة
                    <select
                      value={settings.partyQuestions ? "party" : "full"}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          partyQuestions: e.target.value === "party",
                        })
                      }
                    >
                      <option value="party">سهرة خفيفة — بلا علوم</option>
                      <option value="full">كلّ الأسئلة</option>
                    </select>
                  </label>
                )}
                {["coins", "finger", "quick", "bluff"].includes(selected) &&
                  field("rounds", "عدد الأسئلة / الجولات", 1, 40)}
                {[
                  "coins",
                  "finger",
                  "quick",
                  "bluff",
                  "taboo",
                  "thirty",
                ].includes(selected) &&
                  field(
                    "seconds",
                    selected === "coins"
                      ? "وقت كل مرحلة بالثواني"
                      : selected === "finger"
                        ? "وقت الجواب (ثانية)"
                        : "وقت الدور (ثانية)",
                    3,
                    120,
                  )}
                {selected === "telephone" && (
                  <>
                    {field("drawSeconds", "وقت الرسم (ثانية)", 15, 180)}
                    {field("guessSeconds", "وقت التخمين (ثانية)", 10, 90)}
                  </>
                )}
                {selected === "artist" && (
                  <>
                    <label>
                      طريقة الرسم
                      <select
                        value={String(settings.artistMode)}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            artistMode: e.target.value,
                          })
                        }
                      >
                        <option value="classic">كلاسيكي — خط واحد</option>
                        <option value="free">رسم حرّ</option>
                      </select>
                    </label>
                    {field("turnSeconds", "وقت الرسم لكل دور", 3, 60)}
                    {field("passes", "مرّات المرور لكل لاعب", 1, 4)}
                  </>
                )}
                {selected === "taboo" &&
                  field("turns", "مجموع الأدوار (عدد زوجي)", 2, 40)}
                {selected === "bara" && (
                  <>
                    <label>
                      الموضوع
                      <select
                        value={Number(settings.topic)}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, topic: +e.target.value }))
                        }
                      >
                        {room.topics.map((t: any, i: number) => (
                          <option key={i} value={i}>
                            {t.name} ({t.count})
                          </option>
                        ))}
                      </select>
                    </label>
                    {field(
                      "spies",
                      "عدد اللي برا السالفة",
                      1,
                      Math.max(1, participants.length - 2),
                    )}
                  </>
                )}
                {selected === "mafia" && (
                  <>
                    {field("mafia", "عدد المافيا مع العرّاب", 1, 10)}
                    <div>
                      {toggle("doctor", "دكتور")}
                      {toggle("mayor", "عمدة سري")}
                      {toggle("vigilante", "قنّاص")}
                    </div>
                    <p className="muted">
                      مننصح بستة لاعبين أو أكتر. الأدوار الافتراضية بدها ستة.
                      قلّل الأدوار إذا العدد أقل.
                    </p>
                  </>
                )}
                {selected === "thirty" && (
                  <>
                    <label>
                      الفئة
                      <select
                        value={String(settings.category)}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            category: e.target.value,
                          }))
                        }
                      >
                        <option value="football">كرة قدم</option>
                        <option value="clash">كلاش رويال</option>
                        <option value="general">معلومات عامة</option>
                      </select>
                    </label>
                    <label>
                      الصعوبة
                      <select
                        value={String(settings.difficulty)}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            difficulty: e.target.value,
                          }))
                        }
                      >
                        <option value="easy">سهل</option>
                        <option value="medium">متوسط</option>
                        <option value="hard">صعب</option>
                      </select>
                    </label>
                    {field("know", "أسئلة ماذا تعرف؟ (5 ثوانٍ)", 1, 40)}
                    {field("auction", "عدد المزادات", 1, 40)}
                    {field("buzzer", "أسئلة الجرس", 1, 40)}
                    {field("comeback", "أسئلة التعويض", 1, 40)}
                  </>
                )}
              </div>
            </details>
            <div className="start-row">
              <div>
                <b>{participants.length} لاعبين مختارين</b>
                <p className="muted">
                  {careerTeams &&
                  (participants.length < 4 || participants.length % 2)
                    ? "اختار عدد زوجي من ٤ لاعبين وطالع، غير الحكم."
                    : selected === "qarrabet" && !qarrabetValid
                      ? qarrabetMode === "teams"
                        ? participants.length < 4
                          ? "وضع الفرق بدّه ٤ لاعبين متصلين عالأقل."
                          : "اختار عدد فرق مناسب لعدد اللاعبين: كل فريق فيه لاعبين على الأقل."
                        : qarrabetMode === "individual"
                          ? "وضع كل مين لحالو بدّه لاعبين متصلين عالأقل."
                          : "عدّل المشاركين لنقدر نبلّش."
                      : selected === "thirty" && !countValid
                        ? "اختار حكم لحالو، ومعه فريقين متساويين: ١ ضدّ ١ أو ٢ ضدّ ٢."
                        : !countValid
                          ? "عدّل المشاركين أو اختار الحكم لنقدر نبلّش."
                          : "الكل جاهز. يلّا نبلّش!"}
                </p>
              </div>
              <Button
                disabled={!countValid}
                onClick={() =>
                  void act({
                    type: "start",
                    game: selected,
                    participants,
                    judge: withJudge ? judge : null,
                    settings,
                  })
                }
              >
                بلّش اللعبة <ArrowLeft size={18} />
              </Button>
            </div>
          </section>
        )}
        {!host && (
          <div className="panel waiting">
            <h2>{game.name}</h2>
            <p>{game.description}</p>
            <p className="gold">
              {temporaryHostActive
                ? "ناطرين المضيف المؤقت يبلّش اللعبة"
                : "ناطرين المضيف يبلّش اللعبة"}
            </p>
          </div>
        )}
      </div>
      <aside className="lobby-side">
        <section className="panel players-panel">
          <div className="section-heading">
            <h2>الرفقة</h2>
            <span className="pill">{online.length} متصلين</span>
          </div>
          {room.players.map((p: any, i: number) => (
            <div className="player-row" key={p.id}>
              <span className={`avatar avatar-${i % 5}`}>
                {p.name.slice(0, 1)}
              </span>
              <div>
                <b>
                  {p.name}
                  {p.id === room.selfId ? " (إنت)" : ""}
                </b>
                <small>
                  <i className={`dot ${p.connected ? "online" : ""}`} />
                  {playerLabel(p)}
                </small>
              </div>
              {owner && p.id !== room.selfId && (
                <details className="player-menu">
                  <summary aria-label={`إدارة ${p.name}`}>···</summary>
                  <Button
                    disabled={!p.connected}
                    kind="quiet"
                    onClick={() =>
                      void act({ type: "transferHost", target: p.id })
                    }
                  >
                    {mode === "cloud" ? "سلّمه السهرة" : "عيّنه مضيف"}
                  </Button>
                  <Button
                    kind="quiet"
                    onClick={() => {
                      if (confirm(`نشيل ${p.name} من الغرفة؟`))
                        void act({ type: "remove", target: p.id });
                    }}
                  >
                    شيل اللاعب
                  </Button>
                </details>
              )}
            </div>
          ))}
          {room.players.length === 0 && (
            <p>بعد ما حدا فات. امسح الرمز من تلفونك.</p>
          )}
          {(mode === "lan" || (owner && invitation)) && (
            <Button
              kind="secondary"
              className="full"
              onClick={() => setInvite((v) => !v)}
            >
              <QrCode size={18} /> جيب باقي الرفقة
            </Button>
          )}
          {owner && mode === "lan" && (
            <Button
              kind="danger"
              className="full"
              onClick={() => setManagement("removeAllUsers")}
            >
              إزالة كل المستخدمين
            </Button>
          )}
          {owner && mode === "cloud" && (
            <Button
              kind="danger"
              className="full"
              onClick={() => setManagement("endSession")}
            >
              إنهاء السهرة
            </Button>
          )}
          {(invite || display) &&
            (mode === "lan" ? info : owner && invitation) && (
            <div className="invite">
              <img
                src={mode === "cloud" ? invitation.qr : info.qr}
                width="200"
                height="200"
                alt={
                  mode === "cloud"
                    ? "رمز الدعوة عالسهرة"
                    : "رمز الانضمام عالشبكة المحلية"
                }
              />
              {mode === "cloud" ? (
                <>
                  <p>
                    رمز الدعوة:{" "}
                    <b className="invite-code" dir="ltr">
                      {invitation.code}
                    </b>
                  </p>
                  <a dir="ltr" href={invitation.url}>
                    {invitation.url}
                  </a>
                  {owner && (
                    <div className="actions invitation-actions">
                      <Button
                        kind="secondary"
                        onClick={() => void act({ type: "renewInvitation" })}
                      >
                        دعوة جديدة
                      </Button>
                      <Button
                        kind="quiet"
                        disabled={invitation.revoked}
                        onClick={() => void act({ type: "revokeInvitation" })}
                      >
                        {invitation.revoked ? "الدعوة ملغاة" : "إلغاء الدعوة"}
                      </Button>
                    </div>
                  )}
                  <small className="muted">
                    {invitation.revoked
                      ? "الدعوة ملغاة. جدّدها لدعوة الرفقة من جديد."
                      : invitation.expired
                        ? "الدعوة منتهية. جدّدها لدعوة الرفقة من جديد."
                        : "الموجودين بالسهرة ما بينشالوا لما تنتهي أو تتجدّد الدعوة."}
                  </small>
                  <a
                    className="text-link"
                    href={invitation.displayUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    افتح شاشة العرض المصرّح بها
                  </a>
                </>
              ) : (
                <>
                  <p>نفس الواي فاي. كاميرا التلفون. وصرت معنا.</p>
                  <a dir="ltr" href={info.url}>
                    {info.url}
                  </a>
                </>
              )}
            </div>
          )}
        </section>
        <section className="leaderboard panel">
          <div className="section-heading">
            <h2>
              <Trophy size={19} /> ترتيب السهرة
            </h2>
            <span>نقاط</span>
          </div>
          {[...room.players]
            .sort((a: any, b: any) => b.points - a.points)
            .map((p: any, i: number) => (
              <div className="leader-row" key={p.id}>
                <span className="rank">{i + 1}</span>
                <b>{p.name}</b>
                <strong>{p.points}</strong>
              </div>
            ))}
          <p className="muted">
            كل فوز = نقطة سهرة.
            <br />
            نقاط كل لعبة لحالها.
          </p>
          {owner && (
            <Button
              kind="secondary"
              className="full"
              onClick={() => setManagement("resetScores")}
            >
              صفّر نقاط السهرة
            </Button>
          )}
        </section>
        {owner && (
          <section className="panel">
            <label className="check">
              <input
                type="checkbox"
                checked={room.displayEnabled}
                onChange={(e) =>
                  void act({ type: "display", enabled: e.target.checked })
                }
              />
              الشاشة المشتركة
            </label>
            <a
              className="text-link"
              href={
                mode === "cloud" && invitation
                  ? invitation.displayUrl
                  : "/display"
              }
              target="_blank"
              rel="noreferrer"
            >
              افتح شاشة العرض
            </a>
            <details>
              <summary>سجل المباريات</summary>
              {room.history?.map((h: any) => (
                <p key={h.id}>
                  {catalog.find((g) => g.id === h.game)?.name ?? "لعبة سابقة"} —{" "}
                  {h.status === "completed"
                    ? "مكتملة"
                    : h.status === "cancelled"
                      ? "ملغاة"
                      : "جارية"}
                </p>
              ))}
            </details>
          </section>
        )}
      </aside>
      {management && owner && (
        <div className="modal-backdrop">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="management-title"
          >
            <h2 id="management-title">
              {management === "resetScores"
                ? "نصفّر ترتيب السهرة؟"
                : management === "endSession"
                  ? "ننهي هالسهرة؟"
                  : "نشيل كل المستخدمين؟"}
            </h2>
            <p>
              {management === "resetScores"
                ? "نقاط الكل بترجع صفر. المستخدمين وسجل المباريات بيضلّوا محفوظين."
                : management === "endSession"
                  ? "رح تنقفل السهرة عند الكل وتبطل كل الهويات والدعوات. ما في رجوع لهالخطوة."
                  : "كل المستخدمين بينشالوا، حتى إنت كمضيف. الهويات القديمة ما بترجع تشتغل، والكل لازم يفوت من جديد. رمز المضيف عاللابتوب بيضل نفسه."}
            </p>
            <div className="actions">
              <Button
                kind="danger"
                disabled={managing}
                onClick={() => {
                  setManaging(true);
                  void act({ type: management, confirm: true })
                    .then((result) => {
                      if (result?.ok !== false) setManagement(null);
                    })
                    .finally(() => setManaging(false));
                }}
              >
                {management === "resetScores"
                  ? "إيه، صفّر النقاط"
                  : management === "endSession"
                    ? "إيه، إنهي السهرة"
                    : "إيه، شيل الكل"}
              </Button>
              <Button
                kind="secondary"
                disabled={managing}
                onClick={() => setManagement(null)}
              >
                تراجع
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
