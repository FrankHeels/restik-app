// @vitest-environment node

import { afterEach, expect, test, vi } from "vitest";
import { isAdmin } from "../app/server/admins";

vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.unstubAllEnvs();
});

test("matches only configured IDs and accepts whitespace, duplicates and large IDs", () => {
  vi.stubEnv("TELEGRAM_ADMIN_IDS", " 42, 4294967296 ,42, 9007199254740991 ");

  expect(isAdmin(42)).toBe(true);
  expect(isAdmin(4_294_967_296)).toBe(true);
  expect(isAdmin(Number.MAX_SAFE_INTEGER)).toBe(true);
  expect(isAdmin(43)).toBe(false);
});

test.each([undefined, "", " \t "])("denies access for an empty list (%j)", (value) => {
  vi.stubEnv("TELEGRAM_ADMIN_IDS", value);

  expect(isAdmin(42)).toBe(false);
});

test.each([
  "",
  " ",
  "@manager",
  "42suffix",
  "0",
  "-7",
  "+7",
  "007",
  "7.0",
  "7e1",
  "0x7",
  "0b111",
  "0o7",
  "7 8",
  "７",
  "9007199254740992",
])("denies the entire list when one entry is invalid (%j)", (invalidEntry) => {
  vi.stubEnv("TELEGRAM_ADMIN_IDS", `42,${invalidEntry},43`);

  expect(isAdmin(42)).toBe(false);
  expect(isAdmin(43)).toBe(false);
});

test("uses the current configuration on every call", () => {
  vi.stubEnv("TELEGRAM_ADMIN_IDS", "42");
  expect(isAdmin(42)).toBe(true);
  expect(isAdmin(43)).toBe(false);

  vi.stubEnv("TELEGRAM_ADMIN_IDS", "43");
  expect(isAdmin(42)).toBe(false);
  expect(isAdmin(43)).toBe(true);

  vi.stubEnv("TELEGRAM_ADMIN_IDS", undefined);
  expect(isAdmin(43)).toBe(false);
});
