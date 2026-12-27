import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3101";
// Playwright workers reload this config and inherit the test token.
const telegramBotToken = (process.env.RESTIK_PLAYWRIGHT_BOT_TOKEN ??=
  `0:${randomBytes(26).toString("base64url")}`);

export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL, locale: "ru-RU", screenshot: "only-on-failure" },
  webServer: {
    command: "npm run build && npm start -- --hostname 127.0.0.1 --port 3101",
    env: {
      NEXT_PUBLIC_TELEGRAM_BOT_USERNAME: "sobrane_bot",
      TELEGRAM_BOT_TOKEN: telegramBotToken,
      TELEGRAM_ADMIN_IDS: "42",
      SESSION_SECRET: randomBytes(32).toString("hex"),
    },
    url: baseURL,
    timeout: 120_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Pixel 7"] } },
    { name: "webkit", use: { ...devices["iPhone 13"] } },
  ],
});
