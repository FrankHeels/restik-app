import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { SessionResponse } from "../../session-response";
import { isAdmin } from "../../server/admins";
import {
  forbiddenResponse,
  isAllowedSessionRequest,
  readSession,
  setSession,
  unauthenticatedResponse,
  verifyTelegramInitData,
} from "../../server/session";

const MAX_INIT_DATA_LENGTH = 16_384;
const sessionRequest = z.strictObject({
  initData: z.string().min(1).refine((value) => value.length <= MAX_INIT_DATA_LENGTH),
});
const sessionHeaders = { "Cache-Control": "no-store" };

function authenticatedSession(telegramId: number) {
  return NextResponse.json<SessionResponse>(
    { authenticated: true, role: isAdmin(telegramId) ? "admin" : "waiter" },
    { headers: sessionHeaders },
  );
}

function sessionUnavailable() {
  return NextResponse.json<SessionResponse>(
    { authenticated: false },
    { status: 503, headers: sessionHeaders },
  );
}

export async function GET(request: NextRequest) {
  if (!isAllowedSessionRequest(request)) return forbiddenResponse();

  const session = await readSession(request);
  return session ? authenticatedSession(session.telegramId) : unauthenticatedResponse(request);
}

export async function POST(request: Request) {
  if (!isAllowedSessionRequest(request)) return forbiddenResponse();

  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") return unauthenticatedResponse(request);

  const body = sessionRequest.safeParse(await request.json().catch(() => null));
  if (!body.success) return unauthenticatedResponse(request);

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return sessionUnavailable();

  const telegramId = verifyTelegramInitData(body.data.initData, botToken);
  if (telegramId === null) return unauthenticatedResponse(request);

  const response = authenticatedSession(telegramId);
  return (await setSession(request, response, telegramId)) ? response : sessionUnavailable();
}
