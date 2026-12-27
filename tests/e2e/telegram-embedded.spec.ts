import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, expectSessionCookieHeader, test, waitForSessionResponse } from "./telegram";

test("В iframe Telegram сессия сохраняется при возврате, а её потеря закрывает меню", async ({
  page, context, telegramHttpsURL, telegramInitData,
}) => {
  const outer = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end(`<!doctype html>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <iframe title="Restik" name="restik" width="100%" height="750" src="${telegramHttpsURL}/"></iframe>
    `);
  });
  await new Promise<void>((resolve, reject) => {
    outer.once("error", reject);
    outer.listen(0, "127.0.0.1", resolve);
  });

  try {
    const { port } = outer.address() as AddressInfo;
    const parentURL = `http://localhost:${port}/`;
    const login = waitForSessionResponse(page, "POST");
    await page.goto(parentURL);

    const post = await login;
    const frame = post.request().frame();
    expect(frame.parentFrame()).toBe(page.mainFrame());
    expect(new URL(frame.url()).origin).toBe(telegramHttpsURL);
    expect(post.request().postDataJSON()).toEqual({ initData: telegramInitData });
    expect(post.status()).toBe(200);
    expect(await post.json()).toEqual({ authenticated: true, role: "admin" });
    await expectSessionCookieHeader(post);

    const app = page.frameLocator('iframe[name="restik"]');
    const menu = app.getByRole("heading", { name: "Меню", exact: true });
    const management = app.getByRole("button", { name: "Управление", exact: true });
    await expect(menu).toBeVisible();

    const confirmation = waitForSessionResponse(page, "GET");
    await frame.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    const confirmed = await confirmation;
    expect(confirmed.request().frame()).toBe(frame);
    expect(confirmed.status()).toBe(200);
    expect(await confirmed.json()).toEqual({ authenticated: true, role: "admin" });
    await expect(menu).toBeVisible();
    await expect(management).toBeVisible();
    await app.getByRole("button", { name: "Открыть блюдо «Печёная свёкла»" }).tap();
    const card = app.getByRole("dialog", { name: "Печёная свёкла" });
    await expect(card).toBeVisible();

    // Clear the entire test context so cookies in every partition are removed.
    await context.clearCookies();
    const revalidation = waitForSessionResponse(page, "GET");
    await frame.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    const rejected = await revalidation;
    expect(rejected.request().frame()).toBe(frame);
    expect(rejected.status()).toBe(401);
    expect(await rejected.headerValue("cache-control")).toBe("no-store");
    await expect(app.getByRole("status")).toContainText("Не удалось подтвердить вход");
    await expect(app.getByRole("link", { name: "Открыть в Telegram" })).toBeVisible();
    await expect(menu).toHaveCount(0);
    await expect(management).toHaveCount(0);
    await expect(card).toHaveCount(0);
    expect((await context.cookies()).some(({ name }) => name === "restik_session")).toBe(false);
  } finally {
    outer.closeAllConnections();
    await new Promise<void>((resolve) => outer.close(() => resolve()));
  }
});
