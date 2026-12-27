import "server-only";

import { decimalInteger } from "./positive-integers";

export function isAdmin(telegramId: number): boolean {
  const configuredIds = process.env.TELEGRAM_ADMIN_IDS;
  if (!configuredIds) return false;

  let matches = false;
  for (const entry of configuredIds.split(",")) {
    const id = decimalInteger.safeParse(entry.trim());
    if (!id.success) return false;

    if (id.data === telegramId) matches = true;
  }

  return matches;
}
