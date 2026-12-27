import "server-only";

import type { NextRequest } from "next/server";
import { isAdmin } from "./admins";
import { forbiddenResponse, isAllowedSessionRequest, readSession, unauthenticatedResponse } from "./session";

// Чтение тела запроса и запись должны выполняться внутри action.
export async function withAdmin(
  request: NextRequest,
  action: (telegramId: number) => Response | Promise<Response>,
): Promise<Response> {
  if (!isAllowedSessionRequest(request)) return forbiddenResponse();

  const session = await readSession(request);
  if (!session) return unauthenticatedResponse(request);
  if (!isAdmin(session.telegramId)) return forbiddenResponse();

  return action(session.telegramId);
}
