export const sessionRoles = ["admin", "waiter"] as const;

export type SessionRole = (typeof sessionRoles)[number];

export type SessionResponse =
  | { authenticated: true; role: SessionRole }
  | { authenticated: false };
