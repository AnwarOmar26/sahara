import { test, expect, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";

const base = "http://127.0.0.1:5058";
const bank = ["quiz-curated", "quiz-party"].flatMap((file) =>
  JSON.parse(fs.readFileSync("data/" + file + ".json", "utf8")),
);
const pages: Page[] = [];

async function phone(browser: Browser, path = "/") {
  const context = await browser.newContext({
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
    const duplicate = await guest.context().newPage();
    await duplicate.goto(base);
    await expect(duplicate.getByRole("alert")).toContainText("بتبويب تاني");
    expect(
      await guest.evaluate(
        () => !!localStorage.getItem("sahra-cloud-identity"),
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
    await host.getByRole("button", { name: q.answer, exact: false }).click();
    await guest
      .getByRole("button", {
        name: q.options.find((option: string) => option !== q.answer),
        exact: false,
      })
      .click();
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

    const display = await phone(browser, `/display?room=${renewedCode}`);
    await expect(display.getByText("ترتيب السهرة")).toBeVisible();
    await expect(
      display.getByText("مضيف أونلاين", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      display.getByRole("button", { name: "بلّش اللعبة" }),
    ).toHaveCount(0);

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
});
