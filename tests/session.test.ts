// @vitest-environment node

import { sign, signData } from "@tma.js/init-data-node";
import { CompactSign, jwtVerify } from "jose";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET, POST } from "../app/api/session/route";
import { readSession, SESSION_COOKIE_NAME } from "../app/server/session";

vi.mock("server-only", () => ({}));

const BOT_TOKEN = "0:restik-telegram-test-token";
const SESSION_SECRET = "restik-session-secret-for-isolated-tests";
const SESSION_URL = "https://restik.test/api/session";
const TELEGRAM_ID = 4_294_967_296;
const NOW = new Date("2026-01-02T03:04:05.000Z");
const TWELVE_HOURS = 12 * 60 * 60;

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", BOT_TOKEN);
  vi.stubEnv("SESSION_SECRET", SESSION_SECRET);
  vi.stubEnv("TELEGRAM_ADMIN_IDS", "");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

function initData(date = NOW, botToken = BOT_TOKEN) {
  return sign({
    user: { id: TELEGRAM_ID, first_name: "Тест", username: "restik_fixture" },
  }, botToken, date);
}

function postRequest(payload: unknown, headers?: HeadersInit, url = SESSION_URL) {
  const requestHeaders = new Headers(headers);
  requestHeaders.set("Content-Type", "application/json; charset=utf-8");
  return new Request(url, {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify(payload),
  });
}

function post(payload: unknown) {
  return POST(postRequest(payload));
}

function getRequest(value?: string, headers?: HeadersInit, url = SESSION_URL) {
  const requestHeaders = new Headers(headers);
  if (value) requestHeaders.set("Cookie", `${SESSION_COOKIE_NAME}=${value}`);
  return new NextRequest(url, { headers: requestHeaders });
}

function signParams(params: URLSearchParams) {
  params.delete("hash");
  const data = [...params].map(([key, value]) => `${key}=${value}`).sort().join("\n");
  params.set("hash", signData(data, BOT_TOKEN));
  return params.toString();
}

async function expectDenied(response: Response) {
  expect(response.status).toBe(401);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const cookie = response.headers.get("Set-Cookie");
  expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE_NAME}=;`));
  expect(cookie).toMatch(/; Max-Age=0(?:;|$)/i);
  expect(cookie).toMatch(/; Path=\/(?:;|$)/i);
  await expect(response.json()).resolves.toEqual({ authenticated: false });
}

test.each([
  { configuredIds: "", role: "waiter" },
  { configuredIds: "42", role: "waiter" },
  { configuredIds: `42, ${TELEGRAM_ID}`, role: "admin" },
])("Подтверждённый Telegram ID открывает защищённую сессию на 12 часов для роли $role (список $configuredIds)", async ({ configuredIds, role }) => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("TELEGRAM_ADMIN_IDS", configuredIds);
  const response = await post({ initData: initData() });
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  await expect(response.json()).resolves.toEqual({ authenticated: true, role });

  const cookie = response.cookies.get(SESSION_COOKIE_NAME);
  expect(cookie).toMatchObject({
    httpOnly: true,
    maxAge: TWELVE_HOURS,
    partitioned: true,
    path: "/",
    sameSite: "none",
    secure: true,
  });
  expect(cookie?.value).toBeTruthy();

  const now = Math.floor(NOW.getTime() / 1000);
  const { payload } = await jwtVerify(cookie!.value, new TextEncoder().encode(SESSION_SECRET));
  expect(payload).toEqual({ sub: String(TELEGRAM_ID), iss: "restik", iat: now, exp: now + TWELVE_HOURS });

  const request = getRequest(cookie?.value);
  await expect(readSession(request)).resolves.toEqual({ telegramId: TELEGRAM_ID });
  const result = await GET(request);
  expect(result.status).toBe(200);
  expect(result.headers.get("Cache-Control")).toBe("no-store");
  await expect(result.json()).resolves.toEqual({ authenticated: true, role });
});

test("HTTPS за прокси принимает запросы от публичного origin Restik", async () => {
  const upstream = "https://127.0.0.1:3101/api/session";
  const host = "127.0.0.1:32417";
  const origin = `https://${host}`;
  const response = await POST(postRequest({ initData: initData() }, {
    Host: host,
    Origin: origin,
    "Sec-Fetch-Site": "same-origin",
  }, upstream));
  expect(response.status).toBe(200);
  const cookie = response.cookies.get(SESSION_COOKIE_NAME)?.value;
  expect(cookie).toBeTruthy();

  const fallback = await GET(getRequest(cookie, { Host: host, Referer: `${origin}/` }, upstream));
  expect(fallback.status).toBe(200);
  await expect(fallback.json()).resolves.toEqual({ authenticated: true, role: "waiter" });
});

test.each<[string, Record<string, string>]>([
  ["cross-site", { "Sec-Fetch-Site": "cross-site" }],
  ["same-site", { "Sec-Fetch-Site": "same-site", Origin: "https://cdn.restik.test" }],
  ["чужой Origin", { Origin: "https://external.test", "X-Forwarded-Host": "external.test" }],
  ["чужой Origin при same-origin Metadata", { Origin: "https://restik.test:444", "Sec-Fetch-Site": "same-origin" }],
  ["непрозрачный Origin", { Origin: "null", Referer: "https://restik.test/" }],
  ["чужой Referer", { Referer: "https://external.test/" }],
])("Запрос с чужой страницы не читает и не меняет сессию (%s)", async (_, headers) => {
  const validLogin = await post({ initData: initData() });
  const cookie = validLogin.cookies.get(SESSION_COOKIE_NAME)?.value;
  expect(cookie).toBeTruthy();
  const lookup = getRequest(cookie, headers);
  const readCookie = vi.spyOn(lookup.cookies, "get");
  const login = postRequest({ initData: initData() }, headers);

  for (const response of [await GET(lookup), await POST(login)]) {
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Set-Cookie")).toBeNull();
    await expect(response.json()).resolves.toEqual({ error: "forbidden" });
  }
  expect(readCookie).not.toHaveBeenCalled();
  expect(login.bodyUsed).toBe(false);
});

test("При отказе в production очищает cookie того же раздела", async () => {
  vi.stubEnv("NODE_ENV", "production");
  for (const response of [await GET(getRequest("invalid-session")), await post({ initData: "invalid" })]) {
    const cookie = response.headers.get("Set-Cookie");
    expect(cookie).toMatch(/; Secure(?:;|$)/i);
    expect(cookie).toMatch(/; HttpOnly(?:;|$)/i);
    expect(cookie).toMatch(/; SameSite=none(?:;|$)/i);
    expect(cookie).toMatch(/; Partitioned(?:;|$)/i);
    await expectDenied(response);
  }
});

test("Локальная разработка через loopback HTTP выдаёт и очищает Lax cookie", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const url = "http://127.0.0.1:3101/api/session";
  const response = await POST(postRequest({ initData: initData() }, undefined, url));
  expect(response.status).toBe(200);
  const cleared = await GET(getRequest("invalid-session", undefined, url));
  for (const result of [response, cleared]) {
    const cookie = result.headers.get("Set-Cookie");
    expect(cookie).toMatch(/; SameSite=lax(?:;|$)/i);
    expect(cookie).toMatch(/; HttpOnly(?:;|$)/i);
    expect(cookie).not.toMatch(/; (?:Secure|Partitioned)(?:;|$)/i);
  }
  await expectDenied(cleared);
});

test("Проверяет действующую роль в той же сессии после изменения списка", async () => {
  vi.stubEnv("TELEGRAM_ADMIN_IDS", String(TELEGRAM_ID));
  const response = await post({ initData: initData() });
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ authenticated: true, role: "admin" });
  const cookie = response.cookies.get(SESSION_COOKIE_NAME)!.value;

  vi.stubEnv("TELEGRAM_ADMIN_IDS", "");
  const downgraded = await GET(getRequest(cookie));
  expect(downgraded.status).toBe(200);
  expect(downgraded.headers.get("Set-Cookie")).toBeNull();
  await expect(downgraded.json()).resolves.toEqual({ authenticated: true, role: "waiter" });

  vi.stubEnv("TELEGRAM_ADMIN_IDS", String(TELEGRAM_ID));
  const restored = await GET(getRequest(cookie));
  expect(restored.status).toBe(200);
  await expect(restored.json()).resolves.toEqual({ authenticated: true, role: "admin" });
});

test("Сервер принимает небольшое расхождение времени и отклоняет старую и будущую initData", async () => {
  expect((await post({ initData: initData(new Date(NOW.getTime() + 30_000)) })).status).toBe(200);
  await expectDenied(await post({ initData: initData(new Date(NOW.getTime() - 3_601_000)) }));
  await expectDenied(await post({ initData: initData(new Date(NOW.getTime() + 61_000)) }));
});

test("Сервер отклоняет подпись другого бота и изменение подписанного пользователя", async () => {
  await expectDenied(await post({ initData: initData(NOW, "0:other-fixture-token") }));
  const params = new URLSearchParams(initData());
  params.set("user", '{"id":42}');
  await expectDenied(await post({ initData: params.toString() }));
});

test("Сервер отклоняет повторные параметры и неполное значение auth_date", async () => {
  const params = new URLSearchParams(initData());
  params.append("user", '{"id":42}');
  await expectDenied(await post({ initData: signParams(params) }));

  params.delete("user");
  params.set("user", '{"id":42}');
  params.set("auth_date", `${params.get("auth_date")}invalid`);
  await expectDenied(await post({ initData: signParams(params) }));
});

test.each(["null", "{}", '{"id":"42"}', '{"id":0}', '{"id":-5}', '{"id":1.5}', '{"id":9007199254740992}'])(
  "Сервер отклоняет недопустимый Telegram ID в подписанном поле user=%s",
  async (user) => {
    const params = new URLSearchParams(initData());
    params.set("user", user);
    await expectDenied(await post({ initData: signParams(params) }));
  },
);

test("Подписанный пользователь с максимальным точным ID и дополнительными полями открывает сессию", async () => {
  const params = new URLSearchParams(initData());
  params.set("user", JSON.stringify({
    id: Number.MAX_SAFE_INTEGER,
    first_name: "Тест",
    language_code: "ru",
    allows_write_to_pm: true,
  }));
  const response = await post({ initData: signParams(params) });
  expect(response.status).toBe(200);
  const cookie = response.cookies.get(SESSION_COOKIE_NAME);
  await expect(readSession(getRequest(cookie?.value))).resolves.toEqual({ telegramId: Number.MAX_SAFE_INTEGER });
});

test("Сервер отклоняет запросы без корректного JSON и с добавленными правами", async () => {
  await expectDenied(await post({ initData: initData(), role: "admin", id: TELEGRAM_ID }));
  await expectDenied(await post({ initData: 42 }));
  await expectDenied(await POST(new Request(SESSION_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid JSON",
  })));
  await expectDenied(await POST(new Request(SESSION_URL, {
    method: "POST",
    body: JSON.stringify({ initData: initData() }),
  })));
});

test("Сервер требует единственное непустое строковое поле initData в объекте JSON", async () => {
  await expectDenied(await post(null));
  await expectDenied(await post([]));
  await expectDenied(await post({}));
  await expectDenied(await post({ initData: "" }));
  await expectDenied(await post({ initData: initData(), ["__proto__"]: {} }));
});

test("Сервер принимает 16 384 единицы UTF-16 в initData и отклоняет превышение лимита", async () => {
  function paddedInitData(padding: string) {
    const params = new URLSearchParams(initData());
    params.set("query_id", "😀" + padding);
    return signParams(params).replace(encodeURIComponent("😀"), "😀");
  }

  const padding = "x".repeat(16_384 - paddedInitData("").length);
  const atLimit = paddedInitData(padding);
  const overLimit = paddedInitData(padding + "x");
  expect(atLimit).toHaveLength(16_384);
  expect(overLimit).toHaveLength(16_385);
  expect((await post({ initData: atLimit })).status).toBe(200);
  await expectDenied(await post({ initData: overLimit }));
});

test("GET проверяет cookie и отклоняет initData из строки запроса", async () => {
  const url = new URL(SESSION_URL);
  url.searchParams.set("initData", initData());
  await expectDenied(await GET(new NextRequest(url)));
});

test("Сервер отклоняет отсутствующую, подменённую и истёкшую cookie", async () => {
  await expectDenied(await GET(getRequest()));
  const response = await post({ initData: initData() });
  expect(response.status).toBe(200);
  const cookie = response.cookies.get(SESSION_COOKIE_NAME)!.value;
  const [header, payload, signature] = cookie.split(".");
  const invalidSignature = (signature[0] === "A" ? "B" : "A") + signature.slice(1);
  await expectDenied(await GET(getRequest(`${header}.${payload}.${invalidSignature}`)));

  vi.setSystemTime(new Date(NOW.getTime() + TWELVE_HOURS * 1000));
  await expectDenied(await GET(getRequest(cookie)));
});

test.each([undefined, null, 42, "042", "42 ", "0x2a", "4.2e1", "9007199254740992"])(
  "Сервер отклоняет подписанную сессию с недопустимым субъектом %j",
  async (sub) => {
    const encoder = new TextEncoder();
    const now = Math.floor(NOW.getTime() / 1000);
    const payload = encoder.encode(JSON.stringify({ sub, iss: "restik", iat: now, exp: now + TWELVE_HOURS }));
    const cookie = await new CompactSign(payload)
      .setProtectedHeader({ alg: "HS256", typ: "restik-session+jwt" })
      .sign(encoder.encode(SESSION_SECRET));
    await expectDenied(await GET(getRequest(cookie)));
  },
);

test.each([undefined, "short", "x".padEnd(32, " ")])(
  "Сервер закрывает выдачу сессии при отсутствующем или коротком SESSION_SECRET %j",
  async (secret) => {
    vi.stubEnv("SESSION_SECRET", secret);
    const response = await post({ initData: initData() });
    expect(response.status).toBe(503);
    expect(response.headers.get("Set-Cookie")).toBeNull();
  },
);

test("Сервер требует отдельный секрет сессии и токен бота", async () => {
  const sharedSecret = BOT_TOKEN.repeat(2);
  vi.stubEnv("TELEGRAM_BOT_TOKEN", sharedSecret);
  vi.stubEnv("SESSION_SECRET", sharedSecret);
  const reusedSecret = await post({ initData: initData(NOW, sharedSecret) });
  expect(reusedSecret.status).toBe(503);
  expect(reusedSecret.headers.get("Set-Cookie")).toBeNull();

  vi.stubEnv("SESSION_SECRET", SESSION_SECRET);
  vi.stubEnv("TELEGRAM_BOT_TOKEN", undefined);
  const missingBot = await post({ initData: initData() });
  expect(missingBot.status).toBe(503);
  expect(missingBot.headers.get("Set-Cookie")).toBeNull();
});
