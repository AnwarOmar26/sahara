import { test, expect, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import { solveHotpotatoChallenge } from "../server/games/hotpotatoChallenges.ts";
import { messageKeywordKey } from "../server/games/message.ts";

const MESSAGE_CLUE_CANDIDATES = [
  "لمحة بعيدة",
  "إشارة غامضة",
  "علامة واضحة",
  "صدى قديم",
  "ظل خفيف",
  "نسمة باردة",
  "لون داكن",
  "صوت هادئ",
  "حركة بطيئة",
  "رائحة غريبة",
];
const MESSAGE_NUMBER_WORDS = [
  "واحد",
  "واحده",
  "اثنين",
  "اثنان",
  "تنين",
  "ثلاثه",
  "ثلاث",
  "تلاته",
  "تلات",
  "اربعه",
  "اربع",
];
function browserSafeClues(keywords: string[]): string[] {
  const safe = MESSAGE_CLUE_CANDIDATES.filter((clue) => {
    const ck = messageKeywordKey(clue);
    if (/[0-9٠-٩]/.test(clue)) return false;
    if (MESSAGE_NUMBER_WORDS.some((word) => ck.includes(word))) return false;
    return keywords.every((keyword) => {
      const kk = messageKeywordKey(keyword);
      if (ck.includes(kk) || kk.includes(ck)) return false;
      const tokens = keyword
        .split(/\s+/)
        .map(messageKeywordKey)
        .filter((token) => token.length >= 2);
      return tokens.every((token) => !ck.includes(token));
    });
  });
  if (safe.length < 3) throw new Error("No safe browser clues");
  return safe.slice(0, 3);
}
const bank = ["quiz-curated", "quiz-party", "quiz-party-expansion"].flatMap((file) =>
  JSON.parse(fs.readFileSync("data/" + file + ".json", "utf8")),
);
let pages: Page[] = [];
const errors: string[] = [];
async function join(browser: Browser, name: string, host = false) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByLabel("شو منناديلك؟").fill(name);
  if (host) {
    await page.getByText("أنا مضيف السهرة", { exact: true }).click();
    await page.getByLabel("رمز المضيف من اللابتوب").fill("browser-test-host");
  }
  await page.getByRole("button", { name: "فوت عالسهرة" }).click();
  await expect(
    page.getByRole("heading", { name: "جمّع الرفقة. خلّينا نلعب." }),
  ).toBeVisible();
  return page;
}
test.describe.serial("phone browsers over the local server", () => {
  test.afterAll(async () => {
    for (const p of pages) await p.context().close();
  });
  test("join, play simultaneous quiz, commit one point, reconnect and cancel next match", async ({
    browser,
  }) => {
    pages = [];
    for (let i = 0; i < 4; i++)
      pages.push(await join(browser, "رفيق " + (i + 1), i === 0));
    const host = pages[0];
    await expect(host.getByLabel("نوع الأسئلة")).toHaveValue("party");
    await host.getByLabel("عدد الأسئلة / الجولات").fill("1");
    await host.getByRole("button", { name: "بلّش اللعبة" }).click();
    await expect(
      host.getByRole("heading", { name: "أسرع جواب", exact: true, level: 1 }),
    ).toBeVisible();
    const question = await host.locator(".question h2").innerText();
    const q = bank.find((q: any) => q.question === question);
    expect(q).toBeTruthy();
    for (let i = 0; i < 4; i++) {
      await expect(pages[i].locator(".question h2")).toHaveText(question);
      const desired =
        i === 0 ? q.answer : q.options.find((o: string) => o !== q.answer);
      const buttons = pages[i].locator(".options button");
      const count = await buttons.count();
      let clicked = false;
      for (let b = 0; b < count; b++) {
        const text = (await buttons.nth(b).innerText()).replace(/\s+/g, " ").trim();
        if (text.replace(/^[أبجد]\s*/, "") === desired) {
          await buttons.nth(b).click();
          clicked = true;
          break;
        }
      }
      expect(clicked).toBe(true);
    }
    await expect(
      host.getByRole("button", { name: "احسم النتيجة" }),
    ).toBeVisible();
    await host.getByRole("button", { name: "احسم النتيجة" }).click();
    await expect(
      host.getByRole("heading", { name: "هيدي إلكن!" }),
    ).toBeVisible();
    await expect(
      host.getByRole("heading", { name: "رفيق 1", exact: true }),
    ).toBeVisible();
    await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
    await expect(
      host
        .locator(".leader-row")
        .filter({ hasText: "رفيق 1" })
        .locator("strong"),
    ).toHaveText("1");
    await pages[1].reload();
    await expect(
      pages[1].getByText("رفيق 2 (إنت)", { exact: true }),
    ).toBeVisible();
    await host.getByRole("button", { name: "بلّش اللعبة" }).click();
    await host.getByText("إدارة المباراة", { exact: true }).click();
    await host
      .getByRole("button", { name: "إلغاء المباراة", exact: true })
      .click();
    await expect(host.getByRole("dialog")).toBeVisible();
    await host.getByRole("button", { name: "خلّينا نكمّل" }).click();
    await expect(host.getByRole("dialog")).not.toBeVisible();
    await host
      .getByRole("button", { name: "إلغاء المباراة", exact: true })
      .click();
    await host.getByRole("button", { name: "إيه، إلغي المباراة" }).click();
    await expect(
      host.getByRole("heading", { name: "منرجع عاللوبي" }),
    ).toBeVisible();
    await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
    await expect(
      host
        .locator(".leader-row")
        .filter({ hasText: "رفيق 1" })
        .locator("strong"),
    ).toHaveText("1");
  });
  test("classic advances on touch release across four phones", async () => {
    const host = pages[0];
    await host.getByRole("button", { name: "المزيف" }).click();
    await expect(host.getByLabel("طريقة الرسم")).toHaveValue("classic");
    await host.getByRole("button", { name: "بلّش اللعبة" }).click();
    await expect(host.locator(".question h2")).toContainText("دور رفيق");
    const current = await host.locator(".question h2").innerText();
    const player = pages[Number(current.match(/رفيق (\d)/)![1]) - 1];
    await player.locator("canvas.active").tap();
    for (const page of pages) {
      await expect(page.locator(".question h2")).not.toHaveText(current);
      await expect(page.getByText("تراجع عن خطّي")).toHaveCount(0);
    }
    await host.getByText("إدارة المباراة", { exact: true }).click();
    await host
      .getByRole("button", { name: "إلغاء المباراة", exact: true })
      .click();
    await host.getByRole("button", { name: "إيه، إلغي المباراة" }).click();
    await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
  });
  test("shared canvas streams strokes and undo consistently to four phone screens", async () => {
    const host = pages[0];
    await host.getByRole("button", { name: "المزيف", exact: false }).click();
    await host.getByLabel("طريقة الرسم").selectOption("free");
    await host.getByLabel("وقت الرسم لكل دور").fill("30");
    await host.getByRole("button", { name: "بلّش اللعبة" }).click();
    await expect(host.locator(".question h2")).toContainText("دور رفيق");
    const current = await host.locator(".question h2").innerText();
    const index = Number(current.match(/رفيق (\d)/)![1]) - 1;
    const player = pages[index];
    await expect(player.locator("canvas")).toBeVisible();
    const canvas = player.locator("canvas"),
      box = (await canvas.boundingBox())!;
    await player.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
    await player.mouse.down();
    await player.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7, {
      steps: 12,
    });
    await player.mouse.up();
    await expect
      .poll(async () => {
        const urls = await Promise.all(
          pages.map((p) =>
            p.locator("canvas").evaluate((c: any) => c.toDataURL()),
          ),
        );
        return new Set(urls).size;
      })
      .toBe(1);
    const drawn = await canvas.evaluate((c: any) => c.toDataURL());
    await player.getByRole("button", { name: "تراجع عن خطّي" }).click();
    await expect
      .poll(() => canvas.evaluate((c: any) => c.toDataURL()))
      .not.toBe(drawn);
    await expect
      .poll(async () => {
        const urls = await Promise.all(
          pages.map((p) =>
            p.locator("canvas").evaluate((c: any) => c.toDataURL()),
          ),
        );
        return new Set(urls).size;
      })
      .toBe(1);
    await player.getByRole("button", { name: "خلّصت رسمي" }).click();
    await expect(host.locator(".question h2")).not.toHaveText(current);
    await host.getByText("إدارة المباراة", { exact: true }).click();
    await host
      .getByRole("button", { name: "إلغاء المباراة", exact: true })
      .click();
    await host.getByRole("button", { name: "إيه، إلغي المباراة" }).click();
    await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
  });
  test("offline assets, RTL layouts, QR, display toggle and no horizontal overflow", async ({
    browser,
  }) => {
    const host = pages[0];
    fs.mkdirSync("output/playwright", { recursive: true });
    // Every catalog card must load its own 320x320 transparent WebP artwork.
    const catalogArt = await host.locator(".game-art").evaluateAll((nodes) =>
      nodes.map((node) => {
        const img = node as HTMLImageElement;
        return {
          src: img.getAttribute("src") || "",
          complete: img.complete,
          width: img.naturalWidth,
          height: img.naturalHeight,
        };
      }),
    );
    expect(catalogArt).toHaveLength(19);
    expect(new Set(catalogArt.map((art) => art.src)).size).toBe(19);
    for (const art of catalogArt) {
      expect(art.src).toMatch(/^\/art\/[a-z]+\.webp$/);
      expect(art.complete).toBe(true);
      expect(art.width).toBe(320);
      expect(art.height).toBe(320);
    }
    for (const width of [390, 768, 1024, 1440]) {
      await host.setViewportSize({ width, height: 900 });
      await expect
        .poll(() =>
          host.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
      await host.screenshot({
        path: `output/playwright/lobby-${width}.png`,
        fullPage: true,
      });
    }
    for (const theme of ["dark", "light"] as const) {
      const currentTheme = await host.evaluate(
        () => document.documentElement.dataset.theme,
      );
      if (currentTheme !== theme)
        await host.locator(".theme-toggle").click();
      await expect
        .poll(() =>
          host.evaluate(() => document.documentElement.dataset.theme),
        )
        .toBe(theme);
      for (const width of [390, 1440]) {
        await host.setViewportSize({ width, height: 900 });
        await expect
          .poll(() =>
            host.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          )
          .toBe(true);
      }
      await host.setViewportSize({ width: 1440, height: 900 });
      await host.screenshot({
        path: `output/playwright/lobby-all-${theme}-1440.png`,
        fullPage: true,
      });
      await host.setViewportSize({ width: 390, height: 844 });
      await host.screenshot({
        path: `output/playwright/lobby-all-${theme}-390.png`,
        fullPage: true,
      });
      await expect
        .poll(() =>
          host.evaluate(() =>
            Array.from(
              document.querySelectorAll<HTMLImageElement>(".game-art"),
            ).every((img) => img.complete && img.naturalWidth === 320),
          ),
        )
        .toBe(true);
    }
    if (
      (await host.evaluate(() => document.documentElement.dataset.theme)) !==
      "dark"
    )
      await host.locator(".theme-toggle").click();
    await host.setViewportSize({ width: 390, height: 844 });
    await host.getByRole("button", { name: "جيب باقي الرفقة" }).click();
    await expect(host.locator(".invite img")).toBeVisible();
    const display = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    await display.route("**/*", (route) => {
      const url = new URL(route.request().url());
      return ["127.0.0.1", "localhost"].includes(url.hostname)
        ? route.continue()
        : route.abort();
    });
    await display.goto("/display");
    await expect(
      display.getByRole("heading", { name: "شو منلعب الليلة؟" }),
    ).toBeVisible();
    await host.getByLabel("الشاشة المشتركة", { exact: true }).click();
    await expect(
      display.getByRole("heading", { name: "شاشة العرض مطفّاية" }),
    ).toBeVisible();
    await host.getByLabel("الشاشة المشتركة", { exact: true }).click();
    await expect(
      display.getByRole("heading", { name: "شو منلعب الليلة؟" }),
    ).toBeVisible();
    expect(await display.evaluate(() => document.documentElement.dir)).toBe(
      "rtl",
    );
    await display.close();
    expect(errors).toEqual([]);
  });
  test("all other game interfaces start and keep judge information private", async ({
    browser,
  }) => {
    test.setTimeout(90000);
    const host = pages[0];
    pages.push(await join(browser, "رفيق 5"));
    const judge = pages[4];
    await host.setViewportSize({ width: 390, height: 844 });
    const cancel = async () => {
      await host.getByText("إدارة المباراة", { exact: true }).click();
      await host
        .getByRole("button", { name: "إلغاء المباراة", exact: true })
        .click();
      await host.getByRole("button", { name: "إيه، إلغي المباراة" }).click();
      await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
    };
    for (const mode of ["type", "bet", "buzz"]) {
      await host.getByRole("button", { name: /مين اللاعب/ }).click();
      const level = host.getByLabel("مستوى اللاعبين");
      await expect(level).toHaveValue("mixed");
      await expect(level.locator("option")).toHaveText([
        "سهل · نجوم معروفين",
        "متوسّط",
        "صعب",
        "خبير",
        "متنوّع",
        "متنوّع تنافسي",
      ]);
      if (mode === "type") {
        await level.selectOption("mixedCompetitive");
        await expect(level).toHaveValue("mixedCompetitive");
        await level.selectOption("mixed");
      }
      await host.getByLabel("طريقة الجواب").selectOption(mode);
      await host.getByLabel(/ثواني لكل كشف/).fill("20");
      if (mode === "buzz") {
        await host
          .getByLabel("مين الحكم؟ (خارج المشاركين)")
          .selectOption({ label: "رفيق 5" });
        await host.getByLabel(/فريقين متساويين/).check();
      }
      await host.getByRole("button", { name: "بلّش اللعبة" }).click();
      await expect(host.locator(".career .pitch")).toBeVisible();
      await expect(host.locator(".career .pitch li small")).toHaveText(
        /^(19|20)\d{2}$/,
      );
      await expect(host.locator(".private-panel")).toHaveCount(0);
      if (mode === "type") {
        const phone = pages[1];
        await phone.setViewportSize({ width: 360, height: 500 });
        await phone.getByLabel("اسم اللاعب", { exact: true }).focus();
        await phone.evaluate(() =>
          window.scrollTo(0, document.body.scrollHeight),
        );
        await expect
          .poll(() =>
            phone.evaluate(() => {
              const timer = document
                .querySelector('[role="timer"]')
                ?.getBoundingClientRect();
              return (
                scrollY > 100 && !!timer && timer.top >= 0 && timer.bottom <= 90
              );
            }),
          )
          .toBe(true);
        await phone.screenshot({ path: "output/career/scrolled-timer.png" });
        await phone.setViewportSize({ width: 390, height: 844 });
        await phone.evaluate(() => window.scrollTo(0, 0));
      }
      await host.screenshot({
        path: "output/career/" + mode + ".png",
        animations: "disabled",
        fullPage: true,
      });
      expect(
        await host.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (mode === "buzz") {
        await expect(judge.locator(".private-panel")).toBeVisible();
        const original = await judge.locator(".private-panel bdi").innerText();
        await expect(
          host.getByRole("button", { name: /بدّل اللاعب/ }),
        ).toHaveCount(0);
        await judge.getByRole("button", { name: /بدّل اللاعب/ }).click();
        await expect(judge.locator(".private-panel bdi")).not.toHaveText(
          original,
        );
        await pages[2].getByRole("button", { name: /إكبس الجرس/ }).click();
        await judge.getByRole("button", { name: /غلط −٥٠/ }).click();
        await expect(host.locator(".team-scores strong").first()).toHaveText(
          "-50",
        );
        await expect(host.getByText(/انخصم ٥٠ نقطة/)).toBeVisible();
        await pages[1].getByRole("button", { name: /إكبس الجرس/ }).click();
        await judge.getByRole("button", { name: "صح", exact: true }).click();
        await expect(host.locator(".answer-reveal")).toBeVisible();
        await expect(
          host.locator(".career .pitch li small").nth(1),
        ).toBeVisible();
        await judge
          .getByRole("button", { name: "اللاعب اللي بعده", exact: true })
          .click();
        await expect(host.locator(".career .pitch header")).toContainText(
          "المسيرة 2 من",
        );
      } else {
        await host.getByLabel("اسم اللاعب", { exact: true }).fill("غلط");
        await host.locator(".career form button").click();
        await expect(
          host.getByText(mode === "bet" ? /تثبّت الرهان/ : /مش هو/),
        ).toBeVisible();
      }
      await cancel();
    }
    for (const game of [
      "حطّ مصرياتك",
      "أسرع إصبع",
      "ارسم الكارثة",
      "الجواب الكذّاب",
      "ممنوع تقولها",
      "برا السالفة",
      "مافيا",
      "تحدّي الثلاثين",
      "غمزة",
      "مرّقها!",
      "عَ نفس الموجة",
      "ضحّكني",
      "المحكمة",
      "الرسالة السرّية",
      "المهمّة السرّية",
    ]) {
      await host.getByRole("button", { name: game, exact: false }).click();
      if (game === "غمزة")
        await expect(host.locator(".game-card[data-game='wink'] .game-art"))
          .toHaveAttribute("src", "/art/wink.webp");
      if (game === "مرّقها!") {
        await expect(host.locator(".game-card[data-game='hotpotato'] .game-art"))
          .toHaveAttribute("src", "/art/hotpotato.webp");
        await expect(host.getByLabel("القلوب لكل لاعب")).toHaveValue("3");
        await expect(host.getByLabel("صعوبة الألغاز")).toHaveValue("normal");
        await expect(host.getByLabel("سرعة القنبلة")).toHaveValue("normal");
      }
      if (game === "عَ نفس الموجة") {
        await expect(host.locator(".game-card[data-game='wave'] .game-art"))
          .toHaveAttribute("src", "/art/wave.webp");
        await expect(host.getByLabel("عدد الجولات")).toHaveValue("6");
        await expect(host.getByLabel("وقت التخمين (اختياري)")).toHaveValue(
          "30",
        );
        await expect(
          host.getByRole("checkbox", { name: "رفيق 5" }),
        ).toBeChecked();
      }
      if (game === "ضحّكني") {
        await expect(host.locator(".game-card[data-game='laugh'] .game-art"))
          .toHaveAttribute("src", "/art/laugh.webp");
        await expect(host.getByLabel("عدد الجولات")).toHaveValue("3");
        await expect(host.getByLabel("وقت كتابة الجواب (ثانية)")).toHaveValue("40");
      }
      if (game === "المحكمة") {
        await expect(host.locator(".game-card[data-game='court'] .game-art"))
          .toHaveAttribute("src", "/art/court.webp");
        await expect(host.getByLabel("عدد الجلسات (الجولات)")).toHaveValue("5");
        await expect(
          host.getByLabel("وقت كلمة الادعاء (ثانية)"),
        ).toHaveValue("30");
        await expect(
          host.getByLabel("وقت كلمة الدفاع (ثانية)"),
        ).toHaveValue("30");
        await expect(
          host.getByLabel("وقت كلمة المتهم (ثانية)"),
        ).toHaveValue("20");
        await expect(
          host.getByLabel("وقت تصويت هيئة المحكمة (ثانية)"),
        ).toHaveValue("15");
      }
      if (game === "الرسالة السرّية") {
        await expect(host.locator(".game-card[data-game='message'] .game-art"))
          .toHaveAttribute("src", "/art/message.webp");
        await expect(host.getByLabel("أقصى عدد جولات مزدوجة")).toHaveValue("6");
        await expect(
          host.getByLabel("وقت التلاخيص والتخمين (ثانية)"),
        ).toHaveValue("30");
        await expect(
          host.getByRole("checkbox", { name: "رفيق 5" }),
        ).toBeChecked();
      }
      if (game === "المهمّة السرّية") {
        await expect(host.locator(".game-card[data-game='mission'] .game-art"))
          .toHaveAttribute("src", "/art/mission.webp");
        await expect(host.getByLabel("عدد الجولات")).toHaveValue("2");
        await expect(host.getByLabel("وقت المهمّة (ثانية)")).toHaveValue("180");
      }
      if (["أسرع إصبع", "مافيا", "تحدّي الثلاثين"].includes(game))
        await host
          .getByLabel("مين الحكم؟ (خارج المشاركين)")
          .selectOption({ label: "رفيق 5" });
      if (game === "تحدّي الثلاثين")
        await host.getByLabel(/أسئلة ماذا تعرف/).fill("1");
      if (game === "مافيا") {
        await host.getByLabel("عدد المافيا مع العرّاب").fill("1");
        for (const label of ["دكتور", "عمدة سري", "قنّاص"])
          await host
            .getByRole("checkbox", { name: label, exact: true })
            .uncheck();
      }
      await host.getByRole("button", { name: "بلّش اللعبة" }).click();
      await expect(
        host.getByRole("heading", { level: 1, name: game, exact: true }),
      ).toBeVisible();
      await expect(host.locator(".game-content")).toBeVisible();
      if (game === "حطّ مصرياتك") {
        for (const [i, page] of pages.entries()) {
          await page.getByLabel("خمّن رقم صحيح").fill(i ? String(i) : "٠");
          await page.getByRole("button", { name: "ثبّت التخمين" }).click();
        }
        for (const page of pages) {
          await page.locator(".options button").first().click();
          await page.getByRole("button", { name: "راهن بـ100" }).click();
        }
        await expect(host.locator(".answer-reveal")).toBeVisible();
      }
      if (game === "أسرع إصبع") {
        await expect(host.locator(".question h2")).toHaveText(
          "اسمع السؤال من الحكم",
        );
        const question = await judge.locator(".question h2").innerText();
        expect(question.trim()).toBeTruthy();
        await expect(host.locator(".question")).not.toContainText(question);
        await host.getByRole("button", { name: "إكبس الجرس" }).click();
        await expect(
          judge.getByText("للحكم بس:", { exact: false }),
        ).toBeVisible();
        await expect(host.locator(".private-panel")).toHaveCount(0);
      }
      if (game === "ارسم الكارثة") {
        await expect(
          host.getByRole("button", { name: "ابعث الرسمة" }),
        ).toBeVisible();
        await expect(host.locator("canvas")).toHaveCount(1);
      }
      if (game === "الجواب الكذّاب") {
        await host.getByLabel("جوابك الكذّاب").fill("كذبة للتجربة");
        await host.getByRole("button", { name: "ثبّت الكذبة" }).click();
        await expect(
          host.getByText("وصلت الكذبة. ما حدا بيعرف إنها إلك."),
        ).toBeVisible();
      }
      if (game === "ممنوع تقولها") {
        await host
          .getByRole("button", { name: "بلّش الدور", exact: true })
          .click();
        await expect(host.locator(".taboo-card")).toBeVisible();
        await expect(pages[1].locator(".taboo-card")).toHaveText(
          (await host.locator(".taboo-card").textContent())!,
        );
        await expect(pages[1].getByText(/راقب الشرح/)).toBeVisible();
        await expect(pages[2].locator(".taboo-card")).toHaveCount(0);
        await expect(pages[2].getByText(/دورك تحزّر/)).toBeVisible();
      }
      if (game === "برا السالفة") {
        await host.getByRole("button", { name: "خلصنا أسئلة — صوّتوا" }).click();
        await expect(host.locator(".options button")).toHaveCount(5);
      }
      if (game === "مافيا") {
        await expect(judge.getByText("لوحة الأدوار — للحكم بس")).toBeVisible();
        await expect(host.getByText("لوحة الأدوار — للحكم بس")).toHaveCount(0);
        await judge.getByRole("button", { name: "طلع النهار" }).click();
        await judge
          .getByRole("button", { name: "افتح التصويت العلني" })
          .click();
        await expect(judge.locator(".vote-counter")).toHaveCount(4);
      }
      if (game === "تحدّي الثلاثين") {
        for (const page of pages) {
          const teams = page.locator(".team-scores > div");
          await expect(teams).toHaveCount(2);
          await expect(teams.first()).toContainText("رفيق 1 و رفيق 3");
          await expect(teams.last()).toContainText("رفيق 2 و رفيق 4");
        }
        await judge
          .getByRole("button", { name: "اسحب سؤال", exact: true })
          .click();
        await judge.getByRole("button", { name: "اكشف الجواب إلي" }).click();
        await expect(judge.locator(".private-panel")).toBeVisible();
        await expect(host.locator(".private-panel")).toHaveCount(0);
        await judge.getByRole("button", { name: "إجابة صحيحة" }).click();
        await judge.getByRole("button", { name: "اسحب سؤال" }).click();
        const input = host.getByLabel("عدد الأجوبة", { exact: true });
        await input.clear();
        await expect(input).toHaveValue("");
        await expect(host.getByRole("button", { name: "زايد" })).toBeDisabled();
        await input.pressSequentially("١٢");
        await expect(input).toHaveValue("12");
        await input.fill("٥");
        await host.getByRole("button", { name: "زايد" }).click();
        const reply = pages[1].getByLabel("عدد الأجوبة", { exact: true });
        await expect(reply).toHaveValue("6");
        await reply.clear();
        await reply.pressSequentially("10");
        await expect(reply).toHaveValue("10");
        await expect(judge.locator(".match-heading")).toContainText("العرض 5");
        await pages[1].getByRole("button", { name: "مرّر" }).click();
        await expect(host.locator(".match-heading")).toContainText("العرض 5");
      }
      if (game === "غمزة") {
        const roles = await Promise.all(
          pages.map(async (p, i) => ({
            page: p,
            role: (await p.locator(".wink-role h2").textContent())?.trim(),
            name: "رفيق " + (i + 1),
          })),
        );
        const killer = roles.find((r) => r.role === "إنت القاتل")!;
        expect(roles.filter((r) => r.role === "إنت القاتل")).toHaveLength(1);
        expect(roles.filter((r) => r.role === "إنت برّي")).toHaveLength(4);
        const innocents = roles.filter((r) => r.role === "إنت برّي");
        await expect(
          host.getByRole("heading", { name: "كل واحد يشوف دوره بهدوء" }),
        ).toBeVisible();
        for (const p of pages) {
          await p.getByRole("button", { name: "فهمت دوري" }).click();
        }
        await expect(
          host.getByRole("heading", { name: "القاتل عم يغمز بهدوء" }),
        ).toBeVisible();
        await expect(
          host.getByRole("button", { name: "بدي اتّهم" }),
        ).toBeDisabled();
        await innocents[0].page
          .getByRole("button", { name: "انقتلت" })
          .click();
        await expect(host.locator(".wink .pill.out")).toContainText("رفيق");
        await expect(
          innocents[1].page.getByRole("button", { name: "بدي اتّهم" }),
        ).toBeEnabled();
        await innocents[1].page
          .getByRole("button", { name: "بدي اتّهم" })
          .click();
        await expect(
          host.getByRole("heading", { name: /عم يتّهم/ }),
        ).toBeVisible();
        await innocents[2].page
          .getByRole("button", { name: "انضم للاتهام" })
          .click();
        for (const accuser of innocents.slice(1, 3)) {
          await accuser.page
            .locator(".wink-accuse-list .options button")
            .filter({ hasText: killer.name! })
            .click();
        }
        await expect(
          host.getByRole("heading", { name: "البرّاء ربحوا!" }),
        ).toBeVisible();
        await expect(host.locator(".answer-reveal")).toContainText("القاتل كان");
      }
      if (game === "مرّقها!") {
        await expect(host.locator('[role="timer"]')).toHaveCount(0);
        await expect
          .poll(async () => {
            let count = 0;
            for (const p of pages) {
              count += await p.locator(".hotpotato-hero.holder").count();
            }
            return count;
          })
          .toBe(1);
        let holderPage = pages[0];
        for (const p of pages) {
          if ((await p.locator(".hotpotato-hero.holder").count()) === 1) {
            holderPage = p;
            break;
          }
        }
        await expect(holderPage.locator(".hotpotato-challenge")).toBeVisible();
        await expect(holderPage.locator(".hotpotato-targets")).toHaveCount(0);
        await expect(host.locator('[role="timer"]')).toHaveCount(0);
      }
      if (game === "عَ نفس الموجة") {
        await host.locator(".wave").waitFor();
        await expect
          .poll(async () => {
            let count = 0;
            for (const p of pages) {
              if (
                await p
                  .getByRole("button", {
                    name: "قلت التلميح — افتح التخمين",
                  })
                  .isVisible()
                  .catch(() => false)
              )
                count++;
            }
            return count;
          })
          .toBe(1);
        let guidePage = pages[0];
        for (const p of pages) {
          if (
            await p
              .getByRole("button", { name: "قلت التلميح — افتح التخمين" })
              .isVisible()
              .catch(() => false)
          ) {
            guidePage = p;
            break;
          }
        }
        await expect(guidePage.locator(".wave-marker.target")).toHaveCount(1);
        for (const p of pages) {
          if (p !== guidePage)
            await expect(p.locator(".wave-marker.target")).toHaveCount(0);
        }
        await guidePage
          .getByRole("button", { name: "قلت التلميح — افتح التخمين" })
          .click();
        await expect
          .poll(async () => {
            let count = 0;
            for (const p of pages) {
              count += await p.locator(".wave-scale-grid").count();
            }
            return count;
          })
          .toBe(2);
        let guesserPage = pages[1];
        for (const p of pages) {
          if ((await p.locator(".wave-scale-grid").count()) === 1) {
            guesserPage = p;
            break;
          }
        }
        await expect(guesserPage.locator(".wave-scale-grid")).toBeVisible();
        await expect(guesserPage.locator(".wave-marker.target")).toHaveCount(0);
        await expect(guidePage.locator(".wave-marker.target")).toHaveCount(1);
        await expect(
          guesserPage.getByRole("button", { name: "الموضع 5" }),
        ).toBeVisible();
        await guesserPage.getByRole("button", { name: "الموضع 5" }).click();
        await expect(guesserPage.locator(".wave-guess-value b")).toHaveText("5");
        await guesserPage.getByRole("button", { name: "ثبّت التخمين" }).click();
        await expect(host.locator(".wave-reveal")).toBeVisible();
        await expect(host.locator(".wave-marker.target")).toHaveCount(1);
        await expect(host.locator(".wave-marker.guess")).toHaveCount(1);
        await expect(
          host.getByRole("button", { name: "الجولة الجاية" }),
        ).toBeVisible();
      }
      if (game === "ضحّكني") {
        for (let i = 0; i < pages.length; i++) {
          await pages[i].getByLabel("جوابك المضحك").fill("جواب تجربة " + (i + 1));
          await pages[i].getByRole("button", { name: "ابعث الجواب" }).click();
          if (i < pages.length - 1)
            await expect(pages[i].getByText(/وصل جوابك/)).toBeVisible();
        }
        await expect.poll(async () => await host.locator(".laugh-duel").count()).toBe(1);
        let matchups = 0;
        while (matchups < 8) {
          await expect
            .poll(
              async () =>
                (await host.locator(".laugh-duel").count()) +
                (await host.locator(".laugh-answer-list").count()),
            )
            .toBeGreaterThan(0);
          if ((await host.locator(".laugh-answer-list").count()) >= 1) break;
          for (let guard = 0; guard < 10; guard++) {
            if ((await host.locator(".laugh-duel").count()) === 0) break;
            for (const p of pages) {
              const option = p.locator(".laugh-option:not([disabled])").first();
              if ((await option.count()) === 1) {
                await option.click();
                await expect
                  .poll(async () => {
                    if ((await host.locator(".laugh-duel").count()) === 0)
                      return true;
                    return (
                      (await p.locator(".laugh-option:not([disabled])").count()) ===
                      0
                    );
                  })
                  .toBe(true);
                break;
              }
            }
          }
          await expect(host.locator(".laugh-result-title")).toBeVisible();
          await expect(host.locator(".laugh-bar.won")).toHaveCount(1);
          await host.getByRole("button", { name: "كمّل" }).click();
          matchups++;
        }
        expect(matchups).toBeGreaterThan(0);
        await expect(host.locator(".laugh-answer-list").first()).toBeVisible();
        await expect(
          host.locator(".laugh-answer-row").filter({ hasText: "جواب تجربة" }),
        ).toHaveCount(5);
        await expect(host.locator(".laugh-answer-list").first()).toContainText(
          "جواب تجربة",
        );
      }
      if (game === "المحكمة") {
        await expect(host.locator(".court-case")).toBeVisible();
        expect(
          await host.locator(".court-evidence li").count(),
        ).toBeGreaterThanOrEqual(1);
        await expect(host.locator(".court-evidence li.surprise")).toHaveCount(0);
        for (let phase = 0; phase < 3; phase++) {
          await expect
            .poll(async () => {
              let count = 0;
              for (const p of pages) {
                if (
                  await p
                    .getByRole("button", {
                      name: "خلّصت كلمتي — التالي",
                    })
                    .isVisible()
                    .catch(() => false)
                )
                  count++;
              }
              return count;
            })
            .toBe(1);
          let speakerPage = pages[0];
          for (const p of pages) {
            if (
              await p
                .getByRole("button", { name: "خلّصت كلمتي — التالي" })
                .isVisible()
                .catch(() => false)
            ) {
              speakerPage = p;
              break;
            }
          }
          await speakerPage
            .getByRole("button", { name: "خلّصت كلمتي — التالي" })
            .click();
          if (phase === 2) {
            await expect(
              host.locator(".court-evidence li.surprise"),
            ).toHaveCount(1);
          }
        }
        await expect
          .poll(async () => {
            let count = 0;
            for (const p of pages)
              count += await p.locator(".court-vote-grid").count();
            return count;
          })
          .toBe(2);
        for (let voteIndex = 0; voteIndex < 2; voteIndex++) {
          await expect
            .poll(async () => {
              let count = 0;
              for (const p of pages)
                count += await p.locator(".court-vote-grid").count();
              return count;
            })
            .toBe(2 - voteIndex);
          let jurorPage = pages[0];
          for (const p of pages) {
            if ((await p.locator(".court-vote-grid").count()) === 1) {
              jurorPage = p;
              break;
            }
          }
          await jurorPage.getByRole("button", { name: "مجرم" }).click();
        }
        await expect(host.locator(".court-verdict")).toBeVisible();
        await expect(
          host.locator(".court-verdict").getByRole("heading", { name: "مجرم!" }),
        ).toBeVisible();
        await expect(host.locator(".court-award").first()).toBeVisible();
        await expect(host.locator(".court-voters")).toHaveCount(0);
        await expect(
          host.getByRole("button", { name: "الجلسة الجاية" }),
        ).toBeVisible();
        await expect(
          host.getByText("النتيجة إجمالية — أصوات هيئة المحكمة الفردية ما بتنعرض", {
            exact: false,
          }),
        ).toBeVisible();
      }
      if (game === "الرسالة السرّية") {
        await host.locator(".message").waitFor();
        await expect(host.locator(".message-teams .message-team")).toHaveCount(2);
        await expect(host.locator(".message-tutorial-open")).toBeVisible();
        await expect(host.locator(".message-private-toggle")).toBeVisible();
        await expect(host.locator(".message-secret-sequence")).toHaveCount(0);
      }
      if (game === "المهمّة السرّية") {
        await host.locator(".mission").waitFor();
        await expect
          .poll(async () => {
            let count = 0;
            for (const p of pages) {
              if (
                await p
                  .getByRole("button", { name: "اكشف مهمّتي" })
                  .isVisible()
                  .catch(() => false)
              )
                count++;
            }
            return count;
          })
          .toBe(5);
        const missionTexts: string[] = [];
        for (const p of pages) {
          await expect(p.locator(".mission-secret h2")).toHaveCount(0);
          await p.getByRole("button", { name: "اكشف مهمّتي" }).click();
          await expect(p.locator(".mission-secret h2")).toBeVisible();
          missionTexts.push(
            (await p.locator(".mission-secret h2").innerText()).trim(),
          );
          await p.getByRole("button", { name: "خبّي المهمّة" }).click();
          await expect(p.locator(".mission-secret h2")).toHaveCount(0);
        }
        expect(new Set(missionTexts).size).toBe(5);
        for (let i = 0; i < pages.length; i++) {
          for (let j = 0; j < pages.length; j++) {
            if (i !== j)
              await expect(pages[i].getByText(missionTexts[j])).toHaveCount(0);
          }
        }
        for (let i = 0; i < pages.length; i++) {
          await pages[i]
            .getByRole("button", { name: "ادّعي الإنجاز" })
            .click();
          if (i < pages.length - 1)
            await expect(pages[i].getByText(/وصل ادّعاؤك/)).toBeVisible();
        }
        for (let claim = 0; claim < 5; claim++) {
          await expect(host.locator(".mission-review")).toBeVisible({
            timeout: 5000,
          });
          const voteLabel =
            claim === 0 ? "أكّد الإنجاز" : "تحدَّ الإنجاز";
          await expect
            .poll(async () => {
              let count = 0;
              for (const p of pages) {
                if (
                  await p
                    .getByRole("button", { name: voteLabel })
                    .isVisible()
                    .catch(() => false)
                )
                  count++;
              }
              return count;
            })
            .toBe(4);
          for (let guard = 0; guard < 6; guard++) {
            let clicked = false;
            for (const p of pages) {
              const btn = p.getByRole("button", { name: voteLabel });
              if (await btn.isVisible().catch(() => false)) {
                await btn.click();
                await expect(btn).toHaveCount(0);
                clicked = true;
                break;
              }
            }
            if (!clicked) break;
          }
          await expect(host.locator(".mission-review-result")).toBeVisible();
          await expect(
            host.locator(".mission-review-result").getByRole("heading"),
          ).toContainText(claim === 0 ? "الإنجاز انقبل" : "الادّعاء انرفض");
          await host.getByRole("button", { name: "كمّل" }).click();
        }
        await expect(host.locator(".mission-reveal-list").first()).toBeVisible();
        await expect(
          host.locator(".mission-reveal-list").first().locator(".mission-badge.done"),
        ).toHaveCount(1);
        await expect(
          host
            .locator(".mission-reveal-list")
            .first()
            .locator(".mission-badge.missed"),
        ).toHaveCount(4);
        await expect(host.locator(".mission-reveal-list").first()).toContainText(
          "مقبولة +١",
        );
        await expect(host.locator(".mission-reveal-list").first()).toContainText(
          "مرفوضة",
        );
        await expect(
          host.getByRole("button", { name: "الجولة الجاية" }),
        ).toBeVisible();
      }
      await cancel();
    }
    expect(errors).toEqual([]);
  });
  test("hotpotato plays through all 15 interactive challenge types using real controls", async () => {
    test.setTimeout(120000);
    const host = pages[0];
    expect(pages.length).toBe(5);
    await host.setViewportSize({ width: 390, height: 844 });
    await host.getByRole("button", { name: "مرّقها!", exact: false }).click();
    await host.getByLabel("القلوب لكل لاعب").selectOption("3");
    await host.getByLabel("صعوبة الألغاز").selectOption("normal");
    await host.getByLabel("سرعة القنبلة").selectOption("calm");
    await host.getByRole("button", { name: "بلّش اللعبة" }).click();
    await expect(host.locator(".hotpotato")).toBeVisible();
    await expect(host.locator('[role="timer"]')).toHaveCount(0);

    const seen = new Set<string>();
    const capturedSequences = new Map<string, string[]>();
    const deadline = Date.now() + 75000;
    const findHolder = async (): Promise<Page | null> => {
      for (const p of pages) {
        if ((await p.locator(".hotpotato-hero.holder").count()) === 1) return p;
      }
      return null;
    };
    const hostNext = async () => {
      const next = host.locator(".hotpotato-boom button");
      if ((await next.count()) === 1 && (await next.isEnabled())) {
        await next.click();
        await host.waitForTimeout(180);
        return true;
      }
      return false;
    };

    while (seen.size < 15 && Date.now() < deadline) {
      const holder = await findHolder();
      if (!holder) {
        if (await hostNext()) continue;
        if ((await host.locator(".hotpotato-reveal").count()) > 0)
          throw new Error("hotpotato ended before all 15 challenge types were played");
        await host.waitForTimeout(40);
        continue;
      }
      const card = holder.locator(".hotpotato-challenge");
      if ((await card.count()) !== 1) {
        await host.waitForTimeout(40);
        continue;
      }
      const snapshot = await card.evaluate((el) => ({
        id: el.getAttribute("data-challenge-id") || "",
        type: el.getAttribute("data-challenge-type") || "",
        stage: el.getAttribute("data-stage") || "",
        puzzle: JSON.parse(el.getAttribute("data-puzzle") || "{}"),
      }));
      if (!snapshot.id || !snapshot.type) {
        await host.waitForTimeout(40);
        continue;
      }
      if (snapshot.stage === "show") {
        if (Array.isArray(snapshot.puzzle.sequence))
          capturedSequences.set(snapshot.id, [...snapshot.puzzle.sequence]);
        await expect
          .poll(async () => {
            const current = holder.locator(
              `.hotpotato-challenge[data-challenge-id="${snapshot.id}"]`,
            );
            if ((await current.count()) === 0) return "gone";
            return current.getAttribute("data-stage");
          })
          .not.toBe("show");
        continue;
      }
      if (snapshot.stage === "waiting") {
        await expect
          .poll(async () => {
            const current = holder.locator(
              `.hotpotato-challenge[data-challenge-id="${snapshot.id}"]`,
            );
            if ((await current.count()) === 0) return "gone";
            return current.getAttribute("data-stage");
          })
          .not.toBe("waiting");
        continue;
      }
      if (snapshot.stage === "cooldown" || snapshot.stage === "go") {
        if (snapshot.stage === "cooldown") {
          await host.waitForTimeout(60);
          continue;
        }
      }
      if (snapshot.stage === "answer" || snapshot.stage === "go") {
        const puzzleAttr = await card.getAttribute("data-puzzle");
        expect(puzzleAttr || "").not.toContain("answerKey");
        if (
          snapshot.type === "colorMemory" ||
          snapshot.type === "buttonSequence"
        ) {
          expect("sequence" in snapshot.puzzle).toBe(false);
          expect(capturedSequences.has(snapshot.id)).toBe(true);
        }
        const answer = solveHotpotatoChallenge(snapshot.puzzle, {
          sequence: capturedSequences.get(snapshot.id),
        });
        try {
          const click = (selector: string) =>
            card.locator(selector).click({ timeout: 2500 });
          if (
            snapshot.type === "colorMemory" ||
            snapshot.type === "buttonSequence" ||
            snapshot.type === "numberSorting"
          ) {
            for (const optionId of answer as string[]) {
              await click(`[data-option-id="${optionId}"]`);
            }
          } else if (snapshot.type === "selectParity") {
            for (const optionId of answer as string[]) {
              await click(`[data-option-id="${optionId}"]`);
            }
            await click(".hotpotato-submit");
          } else if (snapshot.type === "reaction") {
            await click(".hotpotato-react-button");
          } else {
            await click(`[data-option-id="${answer}"]`);
          }
        } catch {
          // A stale per-page view can briefly lag the server pass; re-read.
          await host.waitForTimeout(40);
          continue;
        }
        seen.add(snapshot.type);
        await expect
          .poll(async () => {
            const holderAfter = await findHolder();
            if (holderAfter) {
              const currentId = await holderAfter
                .locator(".hotpotato-challenge")
                .getAttribute("data-challenge-id");
              if (currentId && currentId !== snapshot.id) return "next";
            }
            if ((await host.locator(".hotpotato-boom").count()) > 0)
              return "boom";
            if ((await host.locator(".hotpotato-reveal").count()) > 0)
              return "reveal";
            return "waiting";
          })
          .not.toBe("waiting");
      }
    }
    expect(seen.size).toBe(15);
    expect(seen.has("reaction")).toBe(true);
    expect(seen.has("colorMemory")).toBe(true);
    expect(seen.has("buttonSequence")).toBe(true);
    await host.locator(".host-controls summary").click();
    await host.getByRole("button", { name: "إلغاء المباراة" }).click();
    await host.getByRole("button", { name: "إيه، إلغي المباراة" }).click();
    await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
    await expect(host.locator(".lobby-shell")).toBeVisible();
    expect(errors).toEqual([]);
  });
  test("secret message plays a complete match with private boards, clues, interception, reveal and final results", async () => {
    test.setTimeout(120000);
    const host = pages[0];
    expect(pages.length).toBe(5);
    await host.setViewportSize({ width: 390, height: 844 });
    await host
      .getByRole("button", { name: "الرسالة السرّية", exact: false })
      .click();
    await expect(host.locator(".game-card[data-game='message'] .game-art"))
      .toHaveAttribute("src", "/art/message.webp");
    await expect(host.getByLabel("أقصى عدد جولات مزدوجة")).toHaveValue("6");
    await host.getByLabel("أقصى عدد جولات مزدوجة").selectOption("2");
    await host.getByLabel("وقت التلاخيص والتخمين (ثانية)").fill("30");
    await expect(host.getByRole("checkbox", { name: "رفيق 5" })).toBeChecked();
    await host.getByRole("button", { name: "بلّش اللعبة" }).click();
    await host.locator(".message").waitFor();
    await expect(host.locator(".message-team").first().locator(".message-member"))
      .toHaveCount(3);
    await expect(host.locator(".message-team").nth(1).locator(".message-member"))
      .toHaveCount(2);

    // Interactive tutorial with an example transmission.
    await host.locator(".message-tutorial-open").click();
    const tutorial = host.locator(".message-tutorial");
    await expect(tutorial).toBeVisible();
    await tutorial.getByRole("button", { name: "جرّب مثال رسالة" }).click();
    for (const number of [2, 4, 1])
      await tutorial
        .locator(`.message-seq-btn[data-seq-number="${number}"]`)
        .click();
    await tutorial.locator(".message-tutorial-check").click();
    await expect(tutorial.locator(".message-tutorial-feedback.right"))
      .toBeVisible();
    await tutorial.getByRole("button", { name: "جرّب دور الاعتراض" }).click();
    for (const number of [2, 4, 1])
      await tutorial
        .locator(`.message-seq-btn[data-seq-number="${number}"]`)
        .click();
    await tutorial.locator(".message-tutorial-check-intercept").click();
    await expect(tutorial.locator(".message-tutorial-feedback.right"))
      .toBeVisible();
    await tutorial.locator(".message-tutorial-close").click();
    await expect(host.getByRole("dialog")).toHaveCount(0);

    // Readiness happens before the live clue timer; players can ready up, and
    // the host can skip the bounded readiness window.
    await expect(host.locator(".message-ready")).toBeVisible();
    await expect(host.locator(".message-clue-form")).toHaveCount(0);
    await expect(host.locator(".message-ready .pill")).toContainText("0 / 5");
    await pages[1].locator(".message-ready-submit").click();
    await expect(host.locator(".message-ready .pill")).toContainText("1 / 5");
    await pages[2].locator(".message-ready-submit").click();
    await expect(host.locator(".message-ready .pill")).toContainText("2 / 5");
    await expect(host.locator(".message-clue-form")).toHaveCount(0);
    await host.locator(".message-skip-ready").click();
    await host.locator(".message-clue-form").waitFor();

    const readKeywords = async (page: Page) => {
      const toggle = page.locator(".message-private-toggle");
      if ((await toggle.getAttribute("aria-pressed")) !== "true")
        await toggle.click();
      return page
        .locator(".message-keywords-visible .message-keyword b")
        .allInnerTexts();
    };
    const readSequence = async (page: Page) => {
      const toggle = page.locator(".message-sequence-toggle");
      await expect(toggle).toHaveCount(1);
      if ((await toggle.getAttribute("aria-pressed")) !== "true")
        await toggle.click();
      return page
        .locator(".message-secret-sequence .message-sequence-chip")
        .evaluateAll((nodes) =>
          nodes.map((node) => Number(node.getAttribute("data-sequence-number"))),
        );
    };
    const fillClues = async (page: Page, clues: string[]) => {
      for (let index = 0; index < 3; index++)
        await page.locator(".message-clue-input").nth(index).fill(clues[index]);
      await page.locator(".message-clue-submit").click();
    };
    const clickSequence = async (
      page: Page,
      scope: string,
      sequence: number[],
    ) => {
      for (const number of sequence)
        await page
          .locator(`${scope} .message-seq-btn[data-seq-number="${number}"]`)
          .click();
    };

    // Round 1, transmission 1: team 0 (رفيق 1، 3، 5) is protected.
    const sender0 = pages[0];
    await expect(host.locator(".message-secret-sequence")).toHaveCount(0);
    const team0Keywords = await readKeywords(sender0);
    expect(team0Keywords.length).toBe(4);
    const team1Keywords = await readKeywords(pages[1]);
    expect(team1Keywords.length).toBe(4);
    expect(new Set([...team0Keywords, ...team1Keywords]).size).toBe(8);
    for (const word of team0Keywords)
      expect(await pages[1].locator("body").innerText()).not.toContain(word);
    for (const word of team1Keywords)
      expect(await pages[0].locator("body").innerText()).not.toContain(word);
    expect(await pages[2].locator(".message-secret-sequence").count()).toBe(0);
    await expect(pages[2].locator(".message-sequence-toggle")).toHaveCount(0);
    const actual0 = await readSequence(sender0);
    expect(new Set(actual0).size).toBe(3);
    const clues0 = browserSafeClues(team0Keywords);
    await fillClues(sender0, clues0);
    await expect(host.locator(".message-clues-panel")).toBeVisible();
    await expect(pages[1].locator(".message-clues-panel")).toContainText(
      clues0[0],
    );
    await expect(pages[1].locator(".message-intercept-form")).toHaveCount(0);
    await expect(pages[1].locator(".message-waiting-card.intercept"))
      .toContainText("محمية");
    await expect(sender0.locator(".message-guess-form")).toHaveCount(0);
    await expect(pages[2].locator(".message-guess-form")).toBeVisible();
    await clickSequence(pages[2], ".message-guess-form", [
      actual0[1],
      actual0[0],
      actual0[2],
    ]);
    await pages[2].locator(".message-guess-submit").click();
    await expect(host.locator(".message-reveal")).toBeVisible();
    await expect(host.locator(".message-reveal")).toContainText(clues0[0]);
    await expect(host.locator(".message-history-item")).toHaveCount(1);
    await expect(host.locator(".message-reveal")).toContainText("رسالة فاشلة");
    for (const word of team0Keywords)
      expect(await pages[1].locator("body").innerText()).not.toContain(word);
    await host.locator(".message-next").click();

    // Round 1, transmission 2: team 1 protected, sender rotates to رفيق 2.
    await expect(pages[1].locator(".message-sequence-toggle")).toHaveCount(1);
    expect(await readKeywords(pages[1])).toEqual(team1Keywords);
    const actual1 = await readSequence(pages[1]);
    const clues1 = browserSafeClues(team1Keywords);
    await fillClues(pages[1], clues1);
    await expect(pages[3].locator(".message-guess-form")).toBeVisible();
    await clickSequence(pages[3], ".message-guess-form", actual1);
    await pages[3].locator(".message-guess-submit").click();
    await expect(host.locator(".message-reveal")).toBeVisible();
    await expect(host.locator(".message-reveal")).toContainText("رسالة ناجحة");
    await host.locator(".message-next").click();

    // Round 2 starts with team 1 and is now open to interception.
    await expect(pages[3].locator(".message-sequence-toggle")).toHaveCount(1);
    expect(await readKeywords(pages[3])).toEqual(team1Keywords);
    const actual2 = await readSequence(pages[3]);
    const clues2 = browserSafeClues(team1Keywords);
    await fillClues(pages[3], clues2);
    await expect(pages[1].locator(".message-guess-form")).toBeVisible();
    await expect(host.locator(".message-intercept-form")).toBeVisible();
    await clickSequence(pages[1], ".message-guess-form", actual2);
    await pages[1].locator(".message-guess-submit").click();
    await expect(pages[1].locator(".message-guess-locked")).toBeVisible();
    await expect(host.locator(".message-intercept-form")).toBeVisible();
    await expect(host.locator(".message-reveal")).toHaveCount(0);
    await clickSequence(host, ".message-intercept-form", [
      actual2[1],
      actual2[0],
      actual2[2],
    ]);
    await host.locator(".message-intercept-submit").click();
    await expect(host.locator(".message-reveal")).toBeVisible();
    await expect(host.locator(".message-reveal")).toContainText("رسالة ناجحة");
    await host.locator(".message-next").click();

    // Round 2, transmission 2: team 0 active, sender rotates to رفيق 3.
    await expect(pages[2].locator(".message-sequence-toggle")).toHaveCount(1);
    const actual3 = await readSequence(pages[2]);
    const clues3 = browserSafeClues(team0Keywords);
    await fillClues(pages[2], clues3);
    await expect(host.locator(".message-guess-form")).toBeVisible();
    await expect(pages[1].locator(".message-intercept-form")).toBeVisible();
    await clickSequence(host, ".message-guess-form", [
      actual3[1],
      actual3[0],
      actual3[2],
    ]);
    await host.locator(".message-guess-submit").click();
    await expect(pages[1].locator(".message-intercept-form")).toBeVisible();
    await clickSequence(pages[1], ".message-intercept-form", [
      actual3[1],
      actual3[0],
      actual3[2],
    ]);
    await pages[1].locator(".message-intercept-submit").click();
    await expect(host.locator(".message-reveal")).toBeVisible();
    await host.locator(".message-next").click();

    // Final results: team 1 wins because team 0 failed two transmissions.
    await expect(host.locator(".message-final")).toBeVisible();
    await expect(host.locator(".message-final-winners")).toContainText("رفيق 2");
    await expect(host.locator(".message-final-winners")).toContainText("رفيق 4");
    await expect(host.locator(".message-final-team")).toHaveCount(2);
    await expect(host.locator(".message-final-team .message-keyword"))
      .toHaveCount(8);
    await expect(host.locator(".message-history-item")).toHaveCount(4);
    await host.locator(".message-finish").click();
    await expect(host.locator(".winner-page")).toBeVisible();
    await expect(host.locator(".winner-page")).toContainText("رفيق 2");
    await expect(host.locator(".winner-page")).toContainText("رفيق 4");
    await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
    await expect(host.locator(".lobby-shell")).toBeVisible();
    await expect(
      host
        .locator(".leader-row")
        .filter({ hasText: "رفيق 1" })
        .locator("strong"),
    ).toHaveText("1");
    expect(errors).toEqual([]);
  });
  test("qarrabet plays a teams round with private histories, pause/resume, exact results and a co-op timeout in both themes", async () => {
    test.setTimeout(120000);
    const host = pages[0];
    const harness = "http://127.0.0.1:5059";
    const info = async () =>
      (await fetch(harness + "/secret")).json() as Promise<{
        game: string | null;
        phase: string | null;
        secretWord: string | null;
      }>;
    const waitSecret = async () => {
      for (let i = 0; i < 50; i++) {
        const data = await info();
        if (data.secretWord) return data;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error("Qarrabet secret was not ready");
    };
    const points = async () =>
      Object.fromEntries(
        await host.locator(".leader-row").evaluateAll((rows) =>
          rows.map((row) => [
            row.querySelector("b")?.textContent?.trim() ?? "",
            Number(row.querySelector("strong")?.textContent ?? "0"),
          ]),
        ),
      );
    const assertNoOverflow = async (page: Page) =>
      expect
        .poll(() =>
          page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        )
        .toBe(true);
    const setTheme = async (page: Page, theme: "dark" | "light") => {
      if (
        (await page.evaluate(() => document.documentElement.dataset.theme)) !==
        theme
      )
        await page.locator(".theme-toggle").click();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
        .toBe(theme);
    };

    await host.setViewportSize({ width: 390, height: 844 });
    const pointsBeforeTeams = await points();
    await host.locator(".game-card[data-game='qarrabet']").click();
    await expect(
      host.locator(".game-card[data-game='qarrabet'] .game-art"),
    ).toHaveAttribute("src", "/art/qarrabet.webp");
    await expect
      .poll(() =>
        host
          .locator(".game-card[data-game='qarrabet'] .game-art")
          .evaluate((img: any) => img.complete && img.naturalWidth === 320),
      )
      .toBe(true);
    await expect(host.getByLabel("وضع قرّبت!")).toHaveValue("individual");
    await host.getByLabel("وضع قرّبت!").selectOption("teams");
    await expect(host.getByLabel("عدد الفرق")).toHaveValue("2");
    await expect(
      host.locator(".participant").filter({ hasText: "رفيق 1" }),
    ).toContainText("فريق الذهب");
    await expect(
      host.locator(".participant").filter({ hasText: "رفيق 2" }),
    ).toContainText("فريق الفيروز");
    await host.getByRole("button", { name: "بلّش اللعبة" }).click();
    await expect(host.locator(".qarrabet")).toBeVisible();
    for (const page of pages) await expect(page.locator(".qarrabet")).toBeVisible();
    const first = await waitSecret();
    expect(first.game).toBe("qarrabet");
    expect(first.phase).toBe("qPlaying");
    const secret1 = first.secretWord!;
    await expect(host.locator(".qarrabet-mode-pill")).toContainText("فرق");
    await expect(host.locator(".qarrabet-timer")).toBeVisible();
    await expect(host.locator("#qarrabet-guess-input")).toBeVisible();
    await expect(host.locator(".qarrabet-best-card")).toContainText(
      "الفريق ما خمّن بعد",
    );
    for (const page of pages) {
      await expect(page.locator(".qarrabet-secret-card")).toHaveCount(0);
      await expect(page.locator(".qarrabet-top5-card")).toHaveCount(0);
    }

    // Team 1 (رفيق 2، رفيق 4) guesses privately; team 0 never sees the word.
    const candidates = ["ملعقة", "مدرسة", "حذاء", "قلم", "بحر", "قهوة", "سيارة"];
    const visibleWord = candidates.find((word) => word !== secret1)!;
    const p1 = pages[1];
    const p3 = pages[3];
    await p1.locator("#qarrabet-guess-input").fill(visibleWord);
    await p1.locator(".qarrabet-guess-button").click();
    await expect(p1.locator(".qarrabet-guess-row")).toHaveCount(1);
    await expect(p1.locator(".qarrabet-guess-row")).toContainText(visibleWord);
    await expect(p1.locator(".qarrabet-best-card")).toContainText(visibleWord);
    await expect(p1.locator(".qarrabet-best-card")).toContainText("%");
    await expect(p3.locator(".qarrabet-guess-row")).toContainText(visibleWord);
    await expect(p3.locator(".qarrabet-guess-row")).toContainText("رفيق 2");
    expect(await host.locator(".qarrabet").innerText()).not.toContain(visibleWord);
    expect(await pages[2].locator(".qarrabet").innerText()).not.toContain(
      visibleWord,
    );
    await expect(host.locator(".qarrabet-standing-row")).toHaveCount(2);
    await expect(
      host.locator(".qarrabet-standing-row").filter({ hasText: "فريق الفيروز" }),
    ).toContainText("#");

    // Cooldown blocks an immediate second accepted guess; invalid text does not.
    await expect(p1.locator(".qarrabet-guess-button")).toBeDisabled();
    await expect(p1.locator(".qarrabet-guess-button")).toBeEnabled({
      timeout: 5000,
    });
    await p1.locator("#qarrabet-guess-input").fill("hello");
    await p1.locator(".qarrabet-guess-button").click();
    await expect(p1.locator(".qarrabet-error")).toBeVisible();
    await expect(p1.locator(".qarrabet-guess-row")).toHaveCount(1);
    await expect(p1.locator(".qarrabet-guess-button")).toBeEnabled();

    // Host pause freezes the round and disables input; resume continues.
    await host.getByText("إدارة المباراة", { exact: true }).click();
    await host.getByRole("button", { name: "وقّف مؤقتاً" }).click();
    await expect(host.getByText("اللعبة موقوفة", { exact: true })).toBeVisible();
    await expect(p1.locator("#qarrabet-guess-input")).toBeDisabled();
    await expect(host.locator(".qarrabet-timer")).toContainText("موقوف");
    await host.getByRole("button", { name: "كمّل اللعبة" }).click();
    await expect(p1.locator("#qarrabet-guess-input")).toBeEnabled();
    await expect(host.locator(".qarrabet-timer")).not.toContainText("موقوف");

    for (const theme of ["dark", "light"] as const) {
      await setTheme(p1, theme);
      for (const width of [360, 390, 430]) {
        await p1.setViewportSize({ width, height: 844 });
        await assertNoOverflow(p1);
      }
      await p1.setViewportSize({ width: 390, height: 844 });
      await p1.screenshot({
        path: `output/playwright/qarrabet-play-${theme}.png`,
        fullPage: true,
      });
    }
    await setTheme(p1, "dark");

    // Exact guess by team 1 ends the round immediately, reveals results, and
    // only the host can confirm the session point.
    await p3.locator("#qarrabet-guess-input").fill(secret1);
    await p3.locator(".qarrabet-guess-button").click();
    for (const page of pages)
      await expect(page.locator(".qarrabet-results-view")).toBeVisible();
    await expect(host.locator(".qarrabet-winner-card")).toContainText(
      "فريق الفيروز",
    );
    await expect(p1.locator(".qarrabet-secret-card")).toContainText(secret1);
    await expect(host.locator(".qarrabet-contestant")).toHaveCount(2);
    await expect(host.locator(".qarrabet-top5-list li")).toHaveCount(5);
    await expect(
      host.getByRole("button", { name: "اعتماد النتيجة" }),
    ).toBeVisible();
    await expect(
      p1.getByRole("button", { name: "اعتماد النتيجة" }),
    ).toHaveCount(0);
    for (const theme of ["dark", "light"] as const) {
      await setTheme(p1, theme);
      for (const width of [360, 390, 430]) {
        await p1.setViewportSize({ width, height: 844 });
        await assertNoOverflow(p1);
      }
      await p1.setViewportSize({ width: 390, height: 844 });
      await p1.screenshot({
        path: `output/playwright/qarrabet-results-${theme}.png`,
        fullPage: true,
      });
    }
    await setTheme(p1, "dark");
    await host.getByRole("button", { name: "اعتماد النتيجة" }).click();
    await expect(host.locator(".winner-page")).toBeVisible();
    await expect(p1.locator(".winner-page")).toContainText("رفيق 2");
    await expect(p1.locator(".winner-page")).toContainText("رفيق 4");
    await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
    await expect(host.locator(".lobby-shell")).toBeVisible();
    const pointsAfterTeams = await points();
    expect(pointsAfterTeams["رفيق 2"]).toBe(
      (pointsBeforeTeams["رفيق 2"] ?? 0) + 1,
    );
    expect(pointsAfterTeams["رفيق 4"]).toBe(
      (pointsBeforeTeams["رفيق 4"] ?? 0) + 1,
    );
    expect(pointsAfterTeams["رفيق 1"]).toBe(pointsBeforeTeams["رفيق 1"] ?? 0);

    // Repeat Qarrabet in co-op, then expire the round through the test harness:
    // the secret must not repeat, no one gets a point, and closest guess shows.
    await host.locator(".game-card[data-game='qarrabet']").click();
    await host.getByLabel("وضع قرّبت!").selectOption("coop");
    await expect(host.locator(".setup .pill").first()).toContainText("١–٢٠");
    await host.getByRole("button", { name: "بلّش اللعبة" }).click();
    await expect(host.locator(".qarrabet-mode-pill")).toContainText("كلنا سوا");
    const second = await waitSecret();
    const secret2 = second.secretWord!;
    expect(secret2).not.toBe(secret1);
    const coopWord = candidates.find((word) => word !== secret2)!;
    await pages[2].locator("#qarrabet-guess-input").fill(coopWord);
    await pages[2].locator(".qarrabet-guess-button").click();
    await expect(host.locator(".qarrabet-guess-row")).toContainText(coopWord);
    await expect(host.locator(".qarrabet-guess-row")).toContainText("رفيق 3");
    const expire = await fetch(harness + "/expire", { method: "POST" });
    expect(expire.ok).toBe(true);
    for (const page of pages)
      await expect(page.locator(".qarrabet-results-view")).toBeVisible();
    await expect(host.locator(".qarrabet-winner-card")).toContainText(
      "ما وصلتوا للكلمة",
    );
    await expect(host.locator(".qarrabet-secret-card")).toContainText(secret2);
    await expect(host.locator(".qarrabet-closest")).toContainText(coopWord);
    await expect(host.locator(".qarrabet-top5-list li")).toHaveCount(5);
    await expect(
      p1.getByRole("button", { name: "اعتماد النتيجة" }),
    ).toHaveCount(0);
    await host.getByRole("button", { name: "اعتماد النتيجة" }).click();
    await expect(host.locator(".winner-page")).toContainText(
      "ما في فايز هالمرة",
    );
    await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
    await expect(host.locator(".lobby-shell")).toBeVisible();
    expect(await points()).toEqual(pointsAfterTeams);
    expect(errors).toEqual([]);
  });
  test("host resets scores with confirmation, removes all identities and rejoins on the same live socket", async () => {
    const host = pages[0];
    await expect(
      host
        .locator(".leader-row")
        .filter({ hasText: "رفيق 1" })
        .locator("strong"),
    ).toHaveText("1");
    await expect(
      pages[1].getByRole("button", { name: "صفّر نقاط السهرة" }),
    ).toHaveCount(0);
    await host.getByRole("button", { name: "صفّر نقاط السهرة" }).click();
    await expect(host.getByRole("dialog")).toBeVisible();
    await host.getByRole("button", { name: "تراجع", exact: true }).click();
    await expect(
      host
        .locator(".leader-row")
        .filter({ hasText: "رفيق 1" })
        .locator("strong"),
    ).toHaveText("1");
    await host.getByRole("button", { name: "صفّر نقاط السهرة" }).click();
    await host.getByRole("button", { name: "إيه، صفّر النقاط" }).click();
    for (const p of pages.slice(0, 4))
      await expect(p.locator(".leader-row strong")).toHaveText([
        "0",
        "0",
        "0",
        "0",
        "0",
      ]);
    await host.getByRole("button", { name: "إزالة كل المستخدمين" }).click();
    await expect(host.getByRole("dialog")).toBeVisible();
    await host.getByRole("button", { name: "إيه، شيل الكل" }).click();
    for (const p of pages) {
      await expect(p.getByLabel("شو منناديلك؟")).toBeVisible();
      expect(
        await p.evaluate(() => localStorage.getItem("sahra-identity")),
      ).toBeNull();
    }
    await host.getByLabel("شو منناديلك؟").fill("مضيف جديد");
    await host.getByText("أنا مضيف السهرة", { exact: true }).click();
    await host.getByLabel("رمز المضيف من اللابتوب").fill("browser-test-host");
    await host.getByRole("button", { name: "فوت عالسهرة" }).click();
    await expect(
      host.getByText("مضيف جديد (إنت)", { exact: true }),
    ).toBeVisible();
    await expect(host.locator(".player-row")).toHaveCount(1);
    await expect(host.locator(".leader-row strong")).toHaveText("0");
    expect(errors).toEqual([]);
  });
});
