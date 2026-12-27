import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { request } from "node:http";
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test as base, type BrowserContext, type Page, type Response } from "@playwright/test";
import { sign } from "@tma.js/init-data-node";

const loopback = "127.0.0.1";
export const telegramScript = /^https:\/\/telegram\.org\/js\/telegram-web-app\.js(?:\?|$)/;

type TelegramUser = NonNullable<Parameters<typeof sign>[0]["user"]>;

export async function mockTelegram(target: Page | BrowserContext, initData: string) {
  await target.route(telegramScript, (route) => route.fulfill({
    contentType: "application/javascript",
    headers: { "Cache-Control": "no-store" },
    body: `
      window.Telegram = {
        WebApp: {
          initData: ${JSON.stringify(initData)},
          ready() { document.documentElement.dataset.telegramReady = "true"; },
        },
      };
    `,
  }));
}

export function waitForSessionResponse(page: Page, method: "POST" | "GET") {
  return page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/session" && response.request().method() === method,
  );
}

export async function expectSessionCookieHeader(response: Response, extraAttributes: string[] = []) {
  const cookie = await response.headerValue("set-cookie");
  expect(cookie?.startsWith("restik_session=")).toBe(true);
  const attributes = cookie?.split(";").slice(1).map((part) => part.trim().toLowerCase());
  expect(attributes).toEqual(expect.arrayContaining([
    "path=/", "httponly", "secure", "samesite=none", "partitioned", ...extraAttributes,
  ]));
}

async function createLocalCertificate(browserName: string) {
  const dir = await mkdtemp(join(tmpdir(), `restik-${browserName}-tls-`));
  const keyPath = join(dir, "key.pem");
  const certPath = join(dir, "cert.pem");
  try {
    await promisify(execFile)("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-subj", `/CN=${loopback}`, "-addext", `subjectAltName=IP:${loopback}`,
      "-keyout", keyPath, "-out", certPath,
    ]);
    const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
    return { key, cert };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export const test = base.extend<{
  telegramUser: TelegramUser;
  telegramInitData: string;
}, { telegramHttpsURL: string }>({
  telegramHttpsURL: [
    async ({ browserName }, provide, workerInfo) => {
      const appServerURL = workerInfo.project.use.baseURL;
      const upstream = appServerURL ? new URL(appServerURL) : undefined;
      if (upstream?.protocol !== "http:" || upstream.hostname !== loopback) {
        throw new Error("The Telegram fixture requires a local HTTP server on 127.0.0.1.");
      }

      // Real HTTPS lets WebKit attach Secure cookies to its requests.
      const credentials = await createLocalCertificate(browserName);
      const proxy = createServer(credentials, (incoming, outgoing) => {
        const forwarded = request(upstream, {
          path: incoming.url,
          method: incoming.method,
          headers: { ...incoming.headers, "x-forwarded-proto": "https" },
        }, (response) => {
          outgoing.writeHead(response.statusCode ?? 502, response.headers);
          response.on("error", () => outgoing.destroy());
          response.pipe(outgoing);
        });
        forwarded.on("error", () => {
          if (!outgoing.headersSent) outgoing.writeHead(502);
          outgoing.end();
        });
        outgoing.on("close", () => forwarded.destroy());
        incoming.pipe(forwarded);
      });

      await new Promise<void>((resolve, reject) => {
        proxy.once("error", reject);
        proxy.listen(0, loopback, resolve);
      });
      try {
        const { port } = proxy.address() as AddressInfo;
        await provide(`https://${loopback}:${port}`);
      } finally {
        await new Promise<void>((resolve) => proxy.close(() => resolve()));
      }
    },
    { scope: "worker" },
  ],
  baseURL: async ({ telegramHttpsURL }, provide) => provide(telegramHttpsURL),
  ignoreHTTPSErrors: true,
  telegramUser: [{ id: 42, first_name: "Тест" }, { option: true }],
  telegramInitData: [
    async ({ telegramUser }, provide, testInfo) => {
      const token = testInfo.config.webServer?.env?.TELEGRAM_BOT_TOKEN;
      if (!token) throw new Error("Missing test token in Playwright webServer.env.");
      await provide(sign({ user: telegramUser }, token, new Date()));
    },
    { option: true },
  ],
  context: async ({ context, telegramInitData }, provide) => {
    await mockTelegram(context, telegramInitData);
    await provide(context);
  },
});

export { expect };
