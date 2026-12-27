import "server-only";

import { validate } from "@tma.js/init-data-node";
import { jwtVerify, SignJWT } from "jose";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { SessionResponse } from "../session-response";
import { decimalInteger, positiveSafeInteger } from "./positive-integers";

export const SESSION_COOKIE_NAME = "restik_session";

const SESSION_MAX_AGE = 12 * 60 * 60;
const TELEGRAM_INIT_DATA_MAX_AGE = 60 * 60;
const TELEGRAM_CLOCK_SKEW = 60;
const SESSION_ALGORITHM = "HS256";
const SESSION_ISSUER = "restik";
const SESSION_TYPE = "restik-session+jwt";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

const telegramUser = z.object({ id: positiveSafeInteger });
const sessionPayload = z.object({ sub: decimalInteger });

export function verifyTelegramInitData(initData: string, botToken: string): number | null {
  const params = new URLSearchParams(initData);
  const seen = new Set<string>();
  for (const [key, value] of params) {
    if (!key || /[\r\n=]/.test(key) || /[\r\n]/.test(value) || seen.has(key)) {
      return null;
    }
    seen.add(key);
  }

  const authDate = decimalInteger.safeParse(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!authDate.success || authDate.data > now + TELEGRAM_CLOCK_SKEW) return null;

  const user = params.get("user");
  if (!user) return null;

  try {
    validate(initData, botToken, { expiresIn: TELEGRAM_INIT_DATA_MAX_AGE });
    const data = telegramUser.safeParse(JSON.parse(user));
    return data.success ? data.data.id : null;
  } catch {
    return null;
  }
}

function sessionKey(): Uint8Array | null {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret === process.env.TELEGRAM_BOT_TOKEN?.trim()) return null;

  const key = new TextEncoder().encode(secret);
  return key.byteLength >= 32 ? key : null;
}

function requestTarget(request: Request): URL | null {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (host === null) return url;
  if (!host || /[/\\?#@\s,]/.test(host)) return null;

  // Next provides the scheme, while a reverse proxy can preserve the public Host.
  return URL.parse(`${url.protocol}//${host}`);
}

export function isAllowedSessionRequest(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  if (origin === null && (site === "same-origin" || referer === null)) return true;

  const source = origin ?? URL.parse(referer ?? "")?.origin;
  const target = requestTarget(request);
  return target !== null && source === target.origin;
}

export function forbiddenResponse() {
  return NextResponse.json(
    { error: "forbidden" },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

function writeSessionCookie(request: Request, response: NextResponse, value: string, maxAge: number) {
  const target = requestTarget(request);
  const loopbackHttp = process.env.NODE_ENV !== "production" &&
    target?.protocol === "http:" && LOOPBACK_HOSTS.has(target.hostname);
  response.cookies.set(SESSION_COOKIE_NAME, value, {
    httpOnly: true,
    maxAge,
    partitioned: !loopbackHttp,
    path: "/",
    sameSite: loopbackHttp ? "lax" : "none",
    secure: !loopbackHttp,
  });
}

export function unauthenticatedResponse(request: Request) {
  const response = NextResponse.json<SessionResponse>(
    { authenticated: false },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
  writeSessionCookie(request, response, "", 0);
  return response;
}

export async function setSession(request: Request, response: NextResponse, telegramId: number): Promise<boolean> {
  const key = sessionKey();
  if (!key) return false;

  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT()
    .setProtectedHeader({ alg: SESSION_ALGORITHM, typ: SESSION_TYPE })
    .setIssuer(SESSION_ISSUER)
    .setSubject(String(telegramId))
    .setIssuedAt(now)
    .setExpirationTime(now + SESSION_MAX_AGE)
    .sign(key);

  writeSessionCookie(request, response, token, SESSION_MAX_AGE);
  return true;
}

export async function readSession(request: NextRequest): Promise<{ telegramId: number } | null> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const key = sessionKey();
  if (!token || !key) return null;

  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: [SESSION_ALGORITHM],
      issuer: SESSION_ISSUER,
      maxTokenAge: SESSION_MAX_AGE,
      requiredClaims: ["sub", "exp"],
      typ: SESSION_TYPE,
    });
    const session = sessionPayload.safeParse(payload);
    return session.success ? { telegramId: session.data.sub } : null;
  } catch {
    return null;
  }
}
