import { test, expect, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";

const base = "https://127.0.0.1:5058";
const bank = ["quiz-curated", "quiz-party", "quiz-party-expansion"].flatMap((file) =>
  JSON.parse(fs.readFileSync("data/" + file + ".json", "utf8")),
);
const pages: Page[] = [];

async function phone(browser: Browser, path = "/") {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  pages.push(page);
  await page.goto(base + path);
  return page;
}

async function join(page: Page, name: string) {
  await page.getByLabel("شو منناديلك؟").fill(name);
  await page.getByRole("button", { name: "فوت عالسهرة", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "جمّع الرفقة. خلّينا نلعب." }),
  ).toBeVisible();
}

test.describe.serial("authenticated cloud phones", () => {
  test.afterAll(async () => {
    for (const page of pages) await page.context().close();
  });

  test("create, invite, play, reconnect, renew, revoke, display and close", async ({
    browser,
  }) => {
    fs.mkdirSync("output/playwright", { recursive: true });
    const host = await phone(browser);
    await expect(
      host.getByRole("heading", { name: "افتح سهرة جديدة" }),
    ).toBeVisible();
    await host.screenshot({
      path: "output/playwright/cloud-create.png",
      fullPage: true,
    });
    await host.getByLabel("شو منناديلك؟").fill("مضيف أونلاين");
    await host.getByLabel("رمز الوصول المشترك").fill("browser-cloud-access");
    await host.getByRole("button", { name: "افتح السهرة وكن المضيف" }).click();
    await expect(
      host.getByRole("heading", { name: "جمّع الرفقة. خلّينا نلعب." }),
    ).toBeVisible();
    await expect(
      host.getByText("مضيف أونلاين (إنت)", { exact: true }),
    ).toBeVisible();
    await host.getByRole("button", { name: "جيب باقي الرفقة" }).click();
    await expect(host.locator(".invite-code")).toBeVisible();
    await host.locator(".players-panel").screenshot({
      path: "output/playwright/cloud-invitations.png",
    });
    const oldCode = (await host.locator(".invite-code").innerText()).trim();

    let guest = await phone(browser, `/?room=${oldCode}`);
    await expect(guest.getByLabel("رمز الدعوة")).toHaveValue(oldCode);
    await expect(guest.getByText("مضيف أونلاين")).toHaveCount(0);
    await guest.screenshot({
      path: "output/playwright/cloud-join.png",
      fullPage: true,
    });
    await join(guest, "رفيق أونلاين");
    const cookie = (await guest.context().cookies(base)).find(
      (c) => c.name === "__Host-sahara",
    );
    expect(cookie).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: "Strict",
      path: "/",
    });
    expect(cookie!.expires).toBeGreaterThan(Date.now() / 1000);
    const duplicate = await guest.context().newPage();
    await duplicate.goto(base);
    await expect(duplicate.getByRole("alert")).toContainText("بتبويب تاني");
    expect(
      await guest.evaluate(
        () =>
          !localStorage.getItem("sahra-cloud-identity") &&
          !document.cookie.includes("__Host-sahara"),
      ),
    ).toBe(true);
    await guest.close();
    guest = duplicate;
    await expect(
      guest.getByText("رفيق أونلاين (إنت)", { exact: true }),
    ).toBeVisible();
    await expect(
      host.getByText("رفيق أونلاين", { exact: true }).first(),
    ).toBeVisible();

    await host.getByLabel("عدد الأسئلة / الجولات").fill("1");
    await host.getByRole("button", { name: "بلّش اللعبة" }).click();
    const question = await host.locator(".question h2").innerText();
    const q = bank.find((entry: any) => entry.question === question);
    expect(q).toBeTruthy();
    await expect(guest.locator(".question h2")).toHaveText(question);
    const clickOption = async (page: Page, option: string) => {
      const buttons = page.locator(".options button");
      const count = await buttons.count();
      for (let b = 0; b < count; b++) {
        const text = (await buttons.nth(b).innerText())
          .replace(/\s+/g, " ")
          .trim();
        if (text.replace(/^[أبجد]\s*/, "") === option) {
          await buttons.nth(b).click();
          return;
        }
      }
      throw new Error("option not found: " + option);
    };
    await clickOption(host, q.answer);
    await clickOption(
      guest,
      q.options.find((option: string) => option !== q.answer),
    );
    await host.getByRole("button", { name: "احسم النتيجة" }).click();
    await expect(
      host.getByRole("heading", { name: "هيدي إلكن!" }),
    ).toBeVisible();
    await host.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
    await expect(
      host
        .locator(".leader-row")
        .filter({ hasText: "مضيف أونلاين" })
        .locator("strong"),
    ).toHaveText("1");

    await guest.reload();
    await expect(
      guest.getByText("رفيق أونلاين (إنت)", { exact: true }),
    ).toBeVisible();
    await host.getByRole("button", { name: "جيب باقي الرفقة" }).click();
    await host.getByRole("button", { name: "دعوة جديدة" }).click();
    await expect(host.locator(".invite-code")).not.toHaveText(oldCode);
    const renewedCode = (await host.locator(".invite-code").innerText()).trim();

    const oldInvite = await phone(browser, `/?room=${oldCode}`);
    await oldInvite.getByLabel("شو منناديلك؟").fill("دعوة قديمة");
    await oldInvite
      .getByRole("button", { name: "فوت عالسهرة", exact: true })
      .click();
    await expect(oldInvite.getByRole("alert")).toContainText(
      "الدعوة غير صالحة",
    );

    const display = await host.context().newPage();
    const displayUrl = await host
      .locator('a[href*="/display?"]')
      .first()
      .getAttribute("href");
    await display.goto(displayUrl!);
    await expect(display.getByText("ترتيب السهرة")).toBeVisible();
    await expect(
      display.getByText("مضيف أونلاين", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      display.getByRole("button", { name: "بلّش اللعبة" }),
    ).toHaveCount(0);
    await host.getByRole("checkbox", { name: "الشاشة المشتركة" }).click();
    await expect(display.getByText("شاشة العرض مطفّاية")).toBeVisible();
    await expect(display.getByText("مضيف أونلاين")).toHaveCount(0);
    await host.getByRole("checkbox", { name: "الشاشة المشتركة" }).click();
    await expect(display.getByText("ترتيب السهرة")).toBeVisible();
    const leaving = await phone(browser, `/?room=${renewedCode}`);
    await join(leaving, "زائر");
    leaving.once("dialog", (dialog) => dialog.accept());
    await leaving.getByRole("button", { name: "تسجيل خروج" }).click();
    await expect
      .poll(async () =>
        (await leaving.context().cookies(base)).some(
          (c) => c.name === "__Host-sahara",
        ),
      )
      .toBe(false);
    await leaving.reload();
    await expect(leaving.getByLabel("رمز الدعوة")).toBeVisible();

    await host
      .getByRole("button", { name: "إلغاء الدعوة", exact: true })
      .click();
    const revoked = await phone(browser, `/?room=${renewedCode}`);
    await revoked.getByLabel("شو منناديلك؟").fill("دعوة ملغاة");
    await revoked
      .getByRole("button", { name: "فوت عالسهرة", exact: true })
      .click();
    await expect(revoked.getByRole("alert")).toContainText("الدعوة غير صالحة");
    await expect(
      guest.getByText("رفيق أونلاين (إنت)", { exact: true }),
    ).toBeVisible();

    await host
      .getByRole("button", { name: "إنهاء السهرة", exact: true })
      .click();
    await expect(host.getByRole("dialog")).toBeVisible();
    await host.getByRole("button", { name: "إيه، إنهي السهرة" }).click();
    await expect(host.getByRole("alert")).toContainText("السهرة انقفلت");
    await expect(guest.getByRole("alert")).toContainText("السهرة انقفلت");
    await host.screenshot({
      path: "output/playwright/cloud-closed.png",
      fullPage: true,
    });
  });

  test("temporary host failover, limits, game controls and owner restoration with isolated identities", async ({
    browser,
    request,
  }) => {
    await expect
      .poll(async () => {
        const response = await request.get(base + "/api/info", {
          ignoreHTTPSErrors: true,
        });
        return (await response.json()).sessionActive;
      })
      .toBe(false);

    const owner = await phone(browser);
    const ownerContext = owner.context();
    await owner.getByLabel("شو منناديلك؟").fill("ريما");
    await owner.getByLabel("رمز الوصول المشترك").fill("browser-cloud-access");
    await owner.getByRole("button", { name: "افتح السهرة وكن المضيف" }).click();
    await expect(
      owner.getByRole("heading", { name: "جمّع الرفقة. خلّينا نلعب." }),
    ).toBeVisible();
    await owner.getByRole("button", { name: "جيب باقي الرفقة" }).click();
    await expect(owner.locator(".invite-code")).toBeVisible();
    const roomCode = (await owner.locator(".invite-code").innerText()).trim();

    const guest1 = await phone(browser, `/?room=${roomCode}`);
    await join(guest1, "كارم");
    const guest2 = await phone(browser, `/?room=${roomCode}`);
    await join(guest2, "ليلى");
    await expect(
      owner.locator(".players-panel").getByText("صاحب السهرة", { exact: true }),
    ).toBeVisible();
    await expect(guest1.getByText("كارم (إنت)", { exact: true })).toBeVisible();
    await expect(guest2.getByText("ليلى (إنت)", { exact: true })).toBeVisible();
    await expect(
      owner.getByRole("button", { name: "إنهاء السهرة", exact: true }),
    ).toBeVisible();

    await owner.close();
    await expect(guest1.locator(".temporary-host")).toContainText(
      "إنت مضيف مؤقت",
    );
    await expect(
      guest1.locator(".players-panel").getByText("مضيف مؤقت", { exact: true }),
    ).toBeVisible();
    await expect(
      guest1
        .locator(".players-panel")
        .getByText("صاحب السهرة · فاصل", { exact: true }),
    ).toBeVisible();
    await expect(
      guest1.getByRole("button", { name: "إنهاء السهرة", exact: true }),
    ).toHaveCount(0);
    await expect(
      guest1.getByRole("button", { name: "جيب باقي الرفقة", exact: true }),
    ).toHaveCount(0);
    await expect(
      guest1.getByRole("button", { name: "صفّر نقاط السهرة", exact: true }),
    ).toHaveCount(0);
    await expect(
      guest1.getByRole("checkbox", { name: "الشاشة المشتركة" }),
    ).toHaveCount(0);
    await expect(
      guest1.getByText("افتح شاشة العرض", { exact: true }),
    ).toHaveCount(0);
    await expect(guest1.locator(".player-menu")).toHaveCount(0);
    await expect(
      guest1.getByRole("button", { name: "بلّش اللعبة" }),
    ).toBeVisible();

    await expect(guest2.locator(".temporary-host")).toContainText(
      "صاحب السهرة فاصل",
    );
    await expect(guest2.locator(".temporary-host")).toContainText(
      "الإدارة المؤقتة عند كارم",
    );
    await expect(
      guest2.locator(".players-panel").getByText("مضيف مؤقت", { exact: true }),
    ).toBeVisible();
    await expect(
      guest2.getByRole("button", { name: "بلّش اللعبة" }),
    ).toHaveCount(0);
    await expect(
      guest2.getByText("ناطرين المضيف المؤقت يبلّش اللعبة", { exact: true }),
    ).toBeVisible();

    await guest1.getByLabel("عدد الأسئلة / الجولات").fill("1");
    await guest1.getByRole("button", { name: "بلّش اللعبة" }).click();
    await expect(guest1.locator(".question h2")).toBeVisible();
    await expect(guest2.locator(".question h2")).toBeVisible();
    await expect(guest1.locator(".temporary-host")).toContainText(
      "إنت مضيف مؤقت",
    );

    await guest1.getByText("إدارة المباراة", { exact: true }).click();
    await guest1
      .getByRole("button", { name: "وقّف مؤقتاً", exact: true })
      .click();
    await expect(
      guest2.getByRole("heading", { name: "اللعبة موقوفة" }),
    ).toBeVisible();
    await guest1.getByRole("button", { name: "كمّل اللعبة" }).click();
    await expect(
      guest2.getByRole("heading", { name: "اللعبة موقوفة" }),
    ).toHaveCount(0);
    const hostControls = guest1.locator("details.host-controls");
    if (!(await hostControls.evaluate((el: HTMLDetailsElement) => el.open))) {
      await hostControls.locator("summary").click();
    }
    await hostControls
      .getByRole("button", { name: "إلغاء المباراة", exact: true })
      .click();
    await expect(guest1.getByRole("dialog")).toBeVisible();
    await guest1.getByRole("button", { name: "إيه، إلغي المباراة" }).click();
    await expect(
      guest1.getByRole("heading", { name: "منرجع عاللوبي" }),
    ).toBeVisible();
    await expect(
      guest2.getByText("ناطرين المضيف المؤقت يختار اللعبة الجاية", {
        exact: true,
      }),
    ).toBeVisible();
    await guest1.getByRole("button", { name: "لعبة تانية؟ يلّا" }).click();
    await expect(
      guest1.getByRole("button", { name: "بلّش اللعبة" }),
    ).toBeVisible();

    const ownerBack = await ownerContext.newPage();
    pages.push(ownerBack);
    await ownerBack.goto(base);
    await expect(
      ownerBack.getByRole("heading", { name: "جمّع الرفقة. خلّينا نلعب." }),
    ).toBeVisible();
    await expect(ownerBack.locator(".temporary-host")).toHaveCount(0);
    await expect(
      ownerBack
        .locator(".players-panel")
        .getByText("صاحب السهرة", { exact: true }),
    ).toBeVisible();
    await expect(
      ownerBack
        .locator(".players-panel")
        .getByText("مضيف مؤقت", { exact: true }),
    ).toHaveCount(0);
    await expect(
      ownerBack.getByRole("button", { name: "إنهاء السهرة", exact: true }),
    ).toBeVisible();
    await expect(
      ownerBack.getByRole("button", { name: "صفّر نقاط السهرة", exact: true }),
    ).toBeVisible();
    await expect(
      ownerBack.getByRole("checkbox", { name: "الشاشة المشتركة" }),
    ).toBeVisible();
    await expect(
      guest1.getByRole("button", { name: "بلّش اللعبة" }),
    ).toHaveCount(0);
    await expect(guest1.locator(".temporary-host")).toHaveCount(0);
    await expect(guest2.locator(".temporary-host")).toHaveCount(0);
    await expect(
      guest1.getByText("ناطرين المضيف يبلّش اللعبة", { exact: true }),
    ).toBeVisible();

    const guest1Row = ownerBack
      .locator(".player-row")
      .filter({ hasText: "كارم" });
    await guest1Row.locator("summary").click();
    await guest1Row.getByRole("button", { name: "سلّمه السهرة" }).click();
    await expect(
      guest1.getByRole("button", { name: "إنهاء السهرة", exact: true }),
    ).toBeVisible();
    await expect(
      guest1
        .locator(".players-panel")
        .getByText("صاحب السهرة", { exact: true }),
    ).toBeVisible();
    await expect(
      guest1.getByRole("button", { name: "جيب باقي الرفقة" }),
    ).toBeVisible();
    await expect(
      ownerBack.getByRole("button", { name: "إنهاء السهرة", exact: true }),
    ).toHaveCount(0);
    await expect(ownerBack.locator(".player-menu")).toHaveCount(0);
    await expect(
      ownerBack.getByRole("checkbox", { name: "الشاشة المشتركة" }),
    ).toHaveCount(0);
    await expect(
      ownerBack
        .locator(".players-panel")
        .getByText("جاهز يلعب", { exact: true })
        .first(),
    ).toBeVisible();

    await guest1
      .getByRole("button", { name: "إنهاء السهرة", exact: true })
      .click();
    await expect(guest1.getByRole("dialog")).toBeVisible();
    await guest1.getByRole("button", { name: "إيه، إنهي السهرة" }).click();
    await expect(guest1.getByRole("alert")).toContainText("السهرة انقفلت");
    await expect(ownerBack.getByRole("alert")).toContainText("السهرة انقفلت");
  });
});
