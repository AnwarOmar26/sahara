export type Pick = <T>(key: string, items: T[]) => T;
export type HotpotatoChallenge = { type: string; title: string; text: string };
export type HotpotatoChallengeType = {
  id: string;
  title: string;
  build: (pick: Pick) => string;
};

const param = (pick: Pick, type: string, key: string, items: any[]) =>
  pick(`hotpotato:${type}:${key}`, items);

export const hotpotatoTypes: HotpotatoChallengeType[] = [
  {
    id: "color",
    title: "لون وثلاث أشياء",
    build: (pick) => {
      const color = param(pick, "color", "color", [
        "أزرق",
        "أحمر",
        "أخضر",
        "أصفر",
        "أبيض",
        "أسود",
        "بنفسجي",
        "برتقالي",
      ]);
      return `سمّي ٣ أشياء لونها ${color} بسرعة!`;
    },
  },
  {
    id: "rhyme",
    title: "قافية على السريع",
    build: (pick) => {
      const sound = param(pick, "rhyme", "sound", [
        "دار",
        "نار",
        "عال",
        "مال",
        "ريب",
        "طيب",
        "كون",
        "زون",
      ]);
      return `قل ٣ كلمات تنتهي بـ«${sound}».`;
    },
  },
  {
    id: "countdown",
    title: "عدّ بالعكس",
    build: (pick) => {
      const start = param(pick, "countdown", "start", [
        21, 24, 27, 30, 33, 36, 39, 42,
      ]);
      const end = start - 9;
      return `عدّ بالعكس من ${start} لـ${end} بسرعة، بلا ما تغلط.`;
    },
  },
  {
    id: "categories",
    title: "ثلاثة من نفس النوع",
    build: (pick) => {
      const kind = param(pick, "categories", "kind", [
        "أنواع فواكه",
        "أسماء مدن عربية",
        "أكلات شعبية",
        "حيوانات بحرية",
        "أسماء أولاد",
        "أسماء بنات",
        "رياضات",
        "أدوات مطبخ",
        "ماركات تلفونات",
        "ألوان",
      ]);
      return `سمّي ٣ ${kind} بسرعة!`;
    },
  },
  {
    id: "story",
    title: "جملة فيها كلمتين",
    build: (pick) => {
      const pair = param(pick, "story", "pair", [
        { id: "moon-coffee", a: "قمر", b: "قهوة" },
        { id: "bus-rain", a: "باص", b: "مطر" },
        { id: "cat-key", a: "قطة", b: "مفتاح" },
        { id: "teacher-pizza", a: "مدرّس", b: "بيتزا" },
        { id: "sea-chair", a: "بحر", b: "كرسي" },
        { id: "night-clock", a: "ليل", b: "ساعة" },
        { id: "apple-shoe", a: "تفاحة", b: "حذاء" },
        { id: "singer-spoon", a: "مغنية", b: "ملعقة" },
        { id: "phone-sandwich", a: "تلفون", b: "سندويش" },
        { id: "balloon-broom", a: "بالون", b: "مقشة" },
      ]);
      return `احكِ جملة مفيدة فيها «${pair.a}» و«${pair.b}».`;
    },
  },
  {
    id: "impression",
    title: "قلّد الصوت",
    build: (pick) => {
      const subject = param(pick, "impression", "subject", [
        "ديك",
        "قطة",
        "قطار",
        "دراجة نارية",
        "مذياع قديم",
        "باب بيصكّ",
        "فرّامة",
        "بطة",
        "غواصة",
        "مروحة",
      ]);
      return `قلّد صوت ${subject} لمدة ٣ ثواني، وخلّي الرفقة تخمّن.`;
    },
  },
  {
    id: "compliment",
    title: "مديح بلا ضحك",
    build: () =>
      "امدح لاعب من اختيارك بجملة حلوة بدون ما تضحك، والرفقة تحكم إذا المديح صادق!",
  },
  {
    id: "forbidden",
    title: "احكي بلا كلمة",
    build: (pick) => {
      const topic = param(pick, "forbidden", "topic", [
        { id: "coffee", topic: "القهوة", word: "بن" },
        { id: "school", topic: "المدرسة", word: "درس" },
        { id: "travel", topic: "السفر", word: "طيارة" },
        { id: "food", topic: "الطعام", word: "أكل" },
        { id: "sea", topic: "البحر", word: "مي" },
        { id: "winter", topic: "الشتا", word: "برد" },
        { id: "match", topic: "المباراة", word: "كورة" },
        { id: "phone", topic: "التلفون", word: "شاشة" },
        { id: "kitchen", topic: "المطبخ", word: "نار" },
        { id: "car", topic: "السيارة", word: "دور" },
      ]);
      return `احكِ جملتين عن «${topic.topic}» بدون كلمة «${topic.word}».`;
    },
  },
  {
    id: "tongue",
    title: "كسر اللسان",
    build: (pick) => {
      const phrase = param(pick, "tongue", "phrase", [
        "شو شفت شي",
        "خميس وخمس خمص",
        "بابا باع بطة",
        "صابر صبر صبرين",
        "قمرنا قام قدّام",
        "حلّي حلو وحامض",
        "ديرتي دايرة",
        "سكر سكّر سلّة",
      ]);
      return `ردّد «${phrase}» ٣ مرات بسرعة بلا ما تغلط.`;
    },
  },
  {
    id: "question",
    title: "جواب على الطاير",
    build: (pick) => {
      const question = param(pick, "question", "question", [
        "شو أكثر شي بيضحكك؟",
        "شو أول شي بتعمله الصبح؟",
        "شو أكلة ما بتقدر تقاومها؟",
        "مين الشخص اللي بتاخد رأيه؟",
        "شو أكثر مكان بتحب تروحه؟",
        "شو أغنية بتعرفها كلها؟",
        "شو موهبة مخفية عندك؟",
        "شو أسوأ قصة شعر جربتها؟",
      ]);
      return `جاوب بسرعة: ${question}`;
    },
  },
  {
    id: "letter",
    title: "أشياء بحرف",
    build: (pick) => {
      const letter = param(pick, "letter", "letter", [
        "أ",
        "ب",
        "ت",
        "ج",
        "ح",
        "خ",
        "د",
        "ر",
        "س",
        "ص",
        "ع",
        "ف",
        "ق",
        "ك",
        "م",
        "ن",
        "ه",
        "و",
        "ي",
      ]);
      return `اذكر ٣ أشياء بتبدأ بحرف «${letter}».`;
    },
  },
  {
    id: "gesture",
    title: "بدون كلام",
    build: (pick) => {
      const action = param(pick, "gesture", "action", [
        "إنك عم تتسلّق جبل",
        "إنك عم تصطاد سمكة",
        "إنك عم تركض ورا باص",
        "إنك عم تخبز خبز",
        "إنك عم تصلّح تلفون",
        "إنك عم تلعب كرة",
        "إنك عم تنام على الكرسي",
        "إنك عم تسبح",
        "إنك عم تفرش سنانك",
        "إنك عم تسوق دراجة",
      ]);
      return `مثّل ${action} بدون كلام لمدة ٣ ثواني، وخلّي الرفقة تخمّن.`;
    },
  },
  {
    id: "delivery",
    title: "قلها بنبرة",
    build: (pick) => {
      const phrase = param(pick, "delivery", "phrase", [
        "أنا جاهز، بس القنبلة مش جاهزة",
        "والله ما كنت بالصورة",
        "يا جماعة خلّصوا!",
        "هيدي آخر مرة بجرّبها",
        "ما حدى شاف شي",
        "صدقوني أنا بريء",
        "وين رايحين؟ استنّوني",
      ]);
      const tone = param(pick, "delivery", "tone", [
        "مغني أوبرا",
        "زعلان كتير",
        "مذيع أخبار",
        "طفل صغير",
        "شرطي جدّي",
        "جدّو بيحكي عن زمان",
      ]);
      return `قل «${phrase}» بنبرة ${tone}.`;
    },
  },
  {
    id: "evens",
    title: "أرقام على التوالي",
    build: (pick) => {
      const start = param(pick, "evens", "start", [
        2, 8, 14, 20, 26, 32, 38, 44,
      ]);
      return `قل ٥ أرقام زوجية بالترتيب من ${start} لـ${start + 8} بلا ما تتلخبط.`;
    },
  },
  {
    id: "who",
    title: "مين فينا؟",
    build: (pick) => {
      const quality = param(pick, "who", "quality", [
        "أطول صبر",
        "أسرع ضحكة",
        "أكثر واحد بيحب الأكل",
        "أكثر واحد بيتأخّر",
        "أحلى صوت بالغنى",
        "أكثر واحد بياخد صور",
        "أكثر واحد بيضحك بسرعة",
        "أكثر واحد بيسأل أسئلة",
      ]);
      return `سمّي لاعب من الرفقة عنده «${quality}»، وفسّر ليش بجملة وحدة.`;
    },
  },
];

export function buildHotpotatoChallenge(pick: Pick): HotpotatoChallenge {
  const type = pick("hotpotato:type", hotpotatoTypes);
  return { type: type.id, title: type.title, text: type.build(pick) };
}
