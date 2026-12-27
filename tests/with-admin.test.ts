// @vitest-environment node

import { sign } from "@tma.js/init-data-node";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "../app/api/session/route";
import type { SessionRole } from "../app/session-response";
import { SESSION_COOKIE_NAME } from "../app/server/session";
import { withAdmin } from "../app/server/with-admin";

vi.mock("server-only", () => ({}));

const BOT_TOKEN = "0:restik-admin-guard-test-token";
const ADMIN_ID = 4_294_967_296;
const WAITER_ID = 42;
const USERNAME = "restik_manager";
const ORIGIN = "https://restik.test";

type Identity = { telegramId: number; role: string; username: string };

const adminClaim = { telegramId: ADMIN_ID, role: "admin", username: USERNAME };
const waiterClaim = { telegramId: WAITER_ID, role: "waiter", username: USERNAME };

type WriteOperation = {
  name: string;
  path: string;
  method: string;
  body: (identity: Identity) => FormData | string;
  read: (request: NextRequest) => Promise<void>;
};

const operations: WriteOperation[] = [
  {
    name: "изменение блюда",
    path: "/api/dishes/1",
    method: "PATCH",
    body: (identity) => JSON.stringify({ ...identity, name: "Рыбный суп" }),
    read: async (request) => {
      await expect(request.json()).resolves.toMatchObject({ name: "Рыбный суп" });
    },
  },
  {
    name: "загрузка фото",
    path: "/api/photos",
    method: "POST",
    body: ({ telegramId, role, username }) => {
      const body = new FormData();
      body.set("telegramId", String(telegramId));
      body.set("role", role);
      body.set("username", username);
      body.set("photo", new Blob(["fixture"], { type: "image/jpeg" }), "soup.jpg");
      return body;
    },
    read: async (request) => {
      const body = await request.formData();
      expect(body.get("photo")).toMatchObject({ name: "soup.jpg", type: "image/jpeg" });
    },
  },
  {
    name: "импорт меню",
    path: "/api/import",
    method: "POST",
    body: (identity) => JSON.stringify({ ...identity, version: 1, items: [{ name: "Рыбный суп" }] }),
    read: async (request) => {
      await expect(request.json()).resolves.toMatchObject({
        version: 1,
        items: [{ name: "Рыбный суп" }],
      });
    },
  },
];

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", BOT_TOKEN);
  vi.stubEnv("SESSION_SECRET", "restik-admin-guard-secret-for-isolated-tests");
  vi.stubEnv("TELEGRAM_ADMIN_IDS", String(ADMIN_ID));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function openSession(telegramId: number, role: SessionRole) {
  const initData = sign({ user: { id: telegramId, first_name: "Тест", username: USERNAME } }, BOT_TOKEN, new Date());
  const response = await POST(new NextRequest(`${ORIGIN}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData }),
  }));
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ authenticated: true, role });
  const cookie = response.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!cookie) throw new Error("Сервер не выдал cookie сессии");
  return cookie;
}

function writeRequest(operation: WriteOperation, cookie?: string, identity = adminClaim) {
  const url = new URL(operation.path, ORIGIN);
  url.searchParams.set("telegramId", String(identity.telegramId));
  url.searchParams.set("role", identity.role);
  url.searchParams.set("username", identity.username);
  const headers = new Headers({
    "X-Telegram-Id": String(identity.telegramId),
    "X-Role": identity.role,
    "X-Username": identity.username,
  });
  const body = operation.body(identity);
  if (typeof body === "string") headers.set("Content-Type", "application/json");
  if (cookie) headers.set("Cookie", `${SESSION_COOKIE_NAME}=${cookie}`);
  return new NextRequest(url, { method: operation.method, headers, body });
}

async function expectDeniedWrite(operation: WriteOperation, status: 401 | 403, cookie?: string) {
  const request = writeRequest(operation, cookie);
  const action = vi.fn(() => new Response(null, { status: 204 }));
  const response = await withAdmin(request, action);

  expect(response.status).toBe(status);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const setCookie = response.headers.get("Set-Cookie");
  if (status === 401) {
    expect(setCookie?.startsWith(`${SESSION_COOKIE_NAME}=;`)).toBe(true);
    expect(setCookie).toMatch(/; Max-Age=0(?:;|$)/i);
    expect(setCookie).toMatch(/; Path=\/(?:;|$)/i);
    await expect(response.json()).resolves.toEqual({ authenticated: false });
  } else {
    expect(setCookie).toBeNull();
    await expect(response.json()).resolves.toEqual({ error: "forbidden" });
  }
  expect(action).not.toHaveBeenCalled();
  expect(request.bodyUsed).toBe(false);
  expect(request.body?.locked).toBe(false);
}

test.each(operations)("$name доступно только по действующей сессии администратора", async (operation) => {
  const waiterCookie = await openSession(WAITER_ID, "waiter");
  const adminCookie = await openSession(ADMIN_ID, "admin");

  await expectDeniedWrite(operation, 401);
  await expectDeniedWrite(operation, 401, "invalid-session");
  await expectDeniedWrite(operation, 403, waiterCookie);

  const request = writeRequest(operation, adminCookie, waiterClaim);
  const action = vi.fn(async (telegramId: number) => {
    expect(request.bodyUsed).toBe(false);
    await operation.read(request);
    return Response.json({ telegramId }, { status: 201 });
  });
  const response = await withAdmin(request, action);

  expect(response.status).toBe(201);
  expect(action).toHaveBeenCalledExactlyOnceWith(ADMIN_ID);
  expect(request.bodyUsed).toBe(true);
  await expect(response.json()).resolves.toEqual({ telegramId: ADMIN_ID });
});

test.each(operations)("$name отклоняет попытку записи с чужой страницы до чтения сессии", async (operation) => {
  const adminCookie = await openSession(ADMIN_ID, "admin");
  for (const site of ["cross-site", "same-site", null]) {
    const request = writeRequest(operation, adminCookie);
    if (site) request.headers.set("Sec-Fetch-Site", site);
    else request.headers.set("Origin", "https://external.test");
    const readCookie = vi.spyOn(request.cookies, "get");
    const action = vi.fn(() => new Response(null, { status: 204 }));

    const response = await withAdmin(request, action);
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Set-Cookie")).toBeNull();
    expect(readCookie).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
    expect(request.bodyUsed).toBe(false);
    expect(request.body?.locked).toBe(false);
  }

  const allowed = writeRequest(operation, adminCookie);
  allowed.headers.set("Origin", ORIGIN);
  allowed.headers.set("Sec-Fetch-Site", "same-origin");
  const action = vi.fn(() => new Response(null, { status: 204 }));
  expect((await withAdmin(allowed, action)).status).toBe(204);
  expect(action).toHaveBeenCalledExactlyOnceWith(ADMIN_ID);
});

test.each(operations)("$name запрещено в новой сессии при пустом списке администраторов", async (operation) => {
  vi.stubEnv("TELEGRAM_ADMIN_IDS", "");
  const cookie = await openSession(ADMIN_ID, "waiter");

  await expectDeniedWrite(operation, 403, cookie);
});

test.each(operations)("$name учитывает изменение списка администраторов без повторного входа", async (operation) => {
  const adminCookie = await openSession(ADMIN_ID, "admin");
  const waiterCookie = await openSession(WAITER_ID, "waiter");

  async function expectAllowedWrite(cookie: string, telegramId: number) {
    const action = vi.fn(() => new Response(null, { status: 204 }));
    const response = await withAdmin(writeRequest(operation, cookie), action);
    expect(response.status).toBe(204);
    expect(action).toHaveBeenCalledExactlyOnceWith(telegramId);
  }

  vi.stubEnv("TELEGRAM_ADMIN_IDS", String(WAITER_ID));
  await expectDeniedWrite(operation, 403, adminCookie);
  await expectAllowedWrite(waiterCookie, WAITER_ID);

  vi.stubEnv("TELEGRAM_ADMIN_IDS", "");
  await expectDeniedWrite(operation, 403, waiterCookie);
  await expectDeniedWrite(operation, 403, adminCookie);

  vi.stubEnv("TELEGRAM_ADMIN_IDS", String(ADMIN_ID));
  await expectAllowedWrite(adminCookie, ADMIN_ID);
  await expectDeniedWrite(operation, 403, waiterCookie);
});
