import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { sign } from "@tma.js/init-data-node";
import {
  expectSessionCookieHeader, mockTelegram, telegramScript, test as telegramTest, waitForSessionResponse,
} from "./telegram";

async function expectMenuHidden(page: Page) {
  await expect(page.getByRole("heading", { name: "Меню", exact: true })).toHaveCount(0);
  await expect(page.getByRole("searchbox", { name: "Поиск блюд" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Управление" })).toHaveCount(0);
}

test("При прямом посещении доступна ссылка на Telegram", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 320, height: 501 });
  await page.emulateMedia({ colorScheme: "dark" });
  await mockTelegram(page, "");
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Справочник меню" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-telegram-ready", "true");
  const link = page.getByRole("link", { name: "Открыть в Telegram" });
  await expect(link).toHaveAttribute("href", "https://t.me/sobrane_bot?startapp");
  await expect(link).toBeInViewport();
  expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press(browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS("outline-style", "solid");
  await expectMenuHidden(page);
});

test("Telegram получает ready, сервер проверяет исходную initData", async ({ page }) => {
  const initData = "user=%7B%22id%22%3A42%7D&hash=fixture";
  await mockTelegram(page, initData);
  const verification = waitForSessionResponse(page, "POST");
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("data-telegram-ready", "true");
  const response = await verification;
  expect(response.request().postDataJSON()).toEqual({ initData });
  expect(response.status()).toBe(401);
  await expect(page.getByRole("status")).toContainText("Не удалось подтвердить вход");
  await expect(page.locator("body")).not.toContainText(initData);
  await expectMenuHidden(page);
});

test("При ошибке загрузки скрипта ссылка остаётся доступной", async ({ page }) => {
  await page.route(telegramScript, (route) => route.abort());
  await page.goto("/");

  await expect(page.getByRole("status")).toContainText("Не удалось подключиться к Telegram");
  await expect(page.getByRole("link", { name: "Открыть в Telegram" })).toBeVisible();
  await expectMenuHidden(page);
});

for (const { reason, useOtherBot, ageMs } of [
  { reason: "Свежая подпись другого бота", useOtherBot: true, ageMs: 0 },
  { reason: "Устаревшая подпись бота Restik", useOtherBot: false, ageMs: 61 * 60_000 },
]) {
  telegramTest.describe(reason, () => {
    telegramTest.use({
      telegramInitData: async ({ telegramUser }, provide, testInfo) => {
        const token = useOtherBot
          ? `1:${randomBytes(26).toString("base64url")}`
          : testInfo.config.webServer?.env?.TELEGRAM_BOT_TOKEN;
        if (!token) throw new Error("Missing test token in Playwright webServer.env.");
        await provide(sign({ user: telegramUser }, token, new Date(Date.now() - ageMs)));
      },
    });

    telegramTest("Сервер отклоняет вход, меню не появляется", async ({
      page, context, telegramInitData,
    }) => {
      await page.addInitScript(() => {
        new MutationObserver(() => {
          const root = document.documentElement;
          if (!root || root.dataset.menuAppeared === "true") return;
          const menuAppeared = [...document.querySelectorAll("h1")].some(
            (heading) => heading.textContent?.trim() === "Меню",
          );
          root.dataset.menuAppeared = String(menuAppeared);
        }).observe(document, { childList: true, subtree: true, characterData: true });
      });

      const verification = waitForSessionResponse(page, "POST");
      await page.goto("/");

      const response = await verification;
      const sessionURL = new URL(response.url());
      expect(sessionURL.protocol).toBe("https:");
      expect(sessionURL.search).toBe("");
      expect(response.request().postDataJSON()).toEqual({ initData: telegramInitData });
      expect(response.status()).toBe(401);
      expect(await response.headerValue("cache-control")).toBe("no-store");
      await expect(page.getByRole("status")).toContainText("Не удалось подтвердить вход");
      await expect(page.getByRole("link", { name: "Открыть в Telegram" })).toBeVisible();
      await expectMenuHidden(page);
      await expect(page.locator("html")).toHaveAttribute("data-menu-appeared", "false");
      await expect(page.locator("body")).not.toContainText(telegramInitData);
      expect((await context.cookies()).some(({ name }) => name === "restik_session")).toBe(false);

      // The page can discard the 401 body when it aborts the request during cleanup.
      const errorResponse = await context.request.post("/api/session", { data: { initData: telegramInitData } });
      expect(errorResponse.status()).toBe(401);
      expect(await errorResponse.json()).toEqual({ authenticated: false });
    });
  });
}

for (const role of ["admin", "waiter"] as const) {
  telegramTest.describe(`Telegram-запуск с ролью ${role}`, () => {
    if (role === "waiter") telegramTest.use({ telegramUser: { id: 43, first_name: "Тест" } });

    telegramTest("Открывает меню и сохраняет защищённую сессию", async ({
      page, context, telegramInitData,
    }) => {
      if (role === "waiter") {
        await page.addInitScript(() => {
          localStorage.setItem("role", "admin");
          localStorage.setItem("isAdmin", "true");
          document.cookie = "role=admin; Path=/; Secure";
          document.cookie = "isAdmin=true; Path=/; Secure";
        });
      }
      const verification = waitForSessionResponse(page, "POST");
      await page.goto("/");

      const response = await verification;
      expect(response.request().postDataJSON()).toEqual({ initData: telegramInitData });
      expect(response.status()).toBe(200);
      await expectSessionCookieHeader(response);
      expect(await response.json()).toEqual({ authenticated: true, role });
      await expect(page.getByRole("heading", { name: "Меню", exact: true })).toBeVisible();
      const management = page.getByRole("button", { name: "Управление", exact: true });
      if (role === "admin") {
        await expect(management).toBeVisible();
      } else {
        const clientClaims = await page.evaluate(() => ({
          role: localStorage.getItem("role"),
          isAdmin: localStorage.getItem("isAdmin"),
          cookies: document.cookie.split(";").map((cookie) => cookie.trim()),
        }));
        expect(clientClaims).toEqual({
          role: "admin",
          isAdmin: "true",
          cookies: expect.arrayContaining(["role=admin", "isAdmin=true"]),
        });
        await expect(management).toHaveCount(0);
      }

      expect((await context.cookies()).find((cookie) => cookie.name === "restik_session")).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: "None",
        path: "/",
      });
      expect(await page.evaluate(async () => {
        const confirmation = await fetch("/api/session");
        return { status: confirmation.status, data: await confirmation.json() };
      })).toEqual({ status: 200, data: { authenticated: true, role } });

      if (role === "waiter") {
        const search = page.getByRole("searchbox", { name: "Поиск блюд" });
        await search.fill("смородин");
        await expect(page.getByRole("listitem")).toHaveCount(1);
        await page.getByRole("button", { name: "Открыть блюдо «Печёная свёкла»" }).tap();
        const card = page.getByRole("dialog", { name: "Печёная свёкла" });
        await expect(card).toBeVisible();
        await expect(card).toContainText("Свёклу запекаем целиком");
        await card.getByRole("button", { name: "Закрыть карточку" }).tap();
        await expect(card).toHaveCount(0);
        await expect(management).toHaveCount(0);
        await expect(page.getByRole("dialog", { name: "Управление" })).toHaveCount(0);
      }
    });
  });
}

telegramTest("Отклонённый Telegram-запуск удаляет предыдущую cookie", async ({
  page, context, telegramInitData,
}) => {
  // WebKit can reuse the Telegram script on reload even when it has no-store.
  await page.goto("/icon.svg");
  const status = await page.evaluate(async (initData) => {
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData }),
    });
    return response.status;
  }, telegramInitData);
  expect(status).toBe(200);
  expect((await context.cookies()).some(({ name }) => name === "restik_session")).toBe(true);

  const invalidInitData = new URLSearchParams(telegramInitData);
  invalidInitData.set("hash", "invalid");
  await mockTelegram(page, invalidInitData.toString());
  const verification = waitForSessionResponse(page, "POST");
  await page.goto("/");

  const response = await verification;
  expect(response.request().postDataJSON()).toEqual({ initData: invalidInitData.toString() });
  expect(response.status()).toBe(401);
  expect(await response.headerValue("cache-control")).toBe("no-store");
  await expectSessionCookieHeader(response, ["max-age=0"]);
  await expect(page.getByRole("status")).toContainText("Не удалось подтвердить вход");
  await expectMenuHidden(page);
  expect((await context.cookies()).some(({ name }) => name === "restik_session")).toBe(false);
});

for (const event of ["visibilitychange", "pageshow"] as const) {
  telegramTest(`При ${event} недействительная сессия закрывает меню вместе с карточкой`, async ({
    page, context,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Открыть блюдо «Печёная свёкла»" }).tap();
    const dialog = page.getByRole("dialog", { name: "Печёная свёкла" });
    await expect(dialog).toBeVisible();

    const cookie = (await context.cookies()).find(({ name }) => name === "restik_session");
    expect(cookie).toBeDefined();
    if (event === "visibilitychange") {
      await context.clearCookies();
    } else {
      await context.addCookies([{ ...cookie!, value: "invalid" }]);
      const sessionCookies = (await context.cookies()).filter(({ name }) => name === "restik_session");
      expect(sessionCookies).toHaveLength(1);
      expect(sessionCookies[0].value).toBe("invalid");
      expect(sessionCookies[0].partitionKey).toBe(cookie!.partitionKey);
    }

    const confirmation = waitForSessionResponse(page, "GET");
    await page.evaluate((event) => {
      if (event === "visibilitychange") {
        document.dispatchEvent(new Event(event));
      } else {
        window.dispatchEvent(new PageTransitionEvent(event, { persisted: true }));
      }
    }, event);

    const response = await confirmation;
    expect(response.status()).toBe(401);
    expect(await response.headerValue("cache-control")).toBe("no-store");
    await expect(page.getByRole("status")).toContainText("Не удалось подтвердить вход");
    await expect(page.getByRole("link", { name: "Открыть в Telegram" })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expectMenuHidden(page);
    expect((await context.cookies()).some(({ name }) => name === "restik_session")).toBe(false);
  });
}
