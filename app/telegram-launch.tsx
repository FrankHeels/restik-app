"use client";

import { Button } from "@ui-sdk/react/button";
import { ChefHat } from "lucide-react";
import Script from "next/script";
import { useEffect, useState } from "react";
import Menu from "./menu";
import { sessionRoles, type SessionRole } from "./session-response";

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        ready(): void;
      };
    };
  }
}

type Launch =
  | { status: "loading" | "browser" | "sdk-error" | "session-error" }
  | { status: "authenticated"; role: SessionRole }
  | { status: "awaiting-verification"; initData: string };

async function readSessionRole(response: Response): Promise<SessionRole | null> {
  if (!response.ok) return null;
  const result: unknown = await response.json();
  if (
    typeof result === "object" &&
    result !== null &&
    "authenticated" in result &&
    result.authenticated === true &&
    "role" in result
  ) {
    const { role } = result;
    return sessionRoles.find((allowedRole) => allowedRole === role) ?? null;
  }
  return null;
}

export function initializeTelegram(): Launch {
  try {
    const webApp = window.Telegram?.WebApp;
    const initData = webApp?.initData;
    if (typeof webApp?.ready !== "function" || typeof initData !== "string") {
      return { status: "sdk-error" };
    }
    webApp.ready();
    if (!initData) return { status: "browser" };
    return { status: "awaiting-verification", initData };
  } catch {
    return { status: "sdk-error" };
  }
}

const launchMessage: Record<Exclude<Launch["status"], "authenticated">, string> = {
  loading: "Откройте Restik в Telegram, чтобы пользоваться справочником.",
  browser: "Откройте Restik в Telegram, чтобы пользоваться справочником.",
  "sdk-error": "Не удалось подключиться к Telegram. Попробуйте открыть Restik в Telegram.",
  "awaiting-verification": "Ожидаем проверки входа в Telegram.",
  "session-error": "Не удалось подтвердить вход. Откройте Restik в Telegram ещё раз.",
};

export function TelegramLaunch({ telegramUrl }: { telegramUrl: string | null }) {
  const [launch, setLaunch] = useState<Launch>({ status: "loading" });

  useEffect(() => {
    if (launch.status !== "loading") return;
    const timeout = window.setTimeout(() => {
      setLaunch((current) => current.status === "loading" ? { status: "sdk-error" } : current);
    }, 8000);
    return () => window.clearTimeout(timeout);
  }, [launch.status]);

  useEffect(() => {
    if (launch.status !== "awaiting-verification") return;
    const { initData } = launch;
    const controller = new AbortController();

    async function openSession() {
      let role: SessionRole | null;
      try {
        const response = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData }),
          mode: "same-origin",
          redirect: "error",
          signal: controller.signal,
        });
        role = await readSessionRole(response);
      } catch {
        role = null;
      }
      if (!controller.signal.aborted) {
        const next: Launch = role ? { status: "authenticated", role } : { status: "session-error" };
        setLaunch((current) => current === launch ? next : current);
      }
    }

    void openSession();
    return () => controller.abort();
  }, [launch]);

  useEffect(() => {
    if (launch.status !== "authenticated") return;
    const { role: currentRole } = launch;
    let pendingCheck: AbortController | undefined;

    async function checkSession() {
      if (pendingCheck) return;
      const controller = new AbortController();
      pendingCheck = controller;
      try {
        const response = await fetch("/api/session", {
          method: "GET",
          cache: "no-store",
          mode: "same-origin",
          redirect: "error",
          signal: controller.signal,
        });
        if (response.status === 401) {
          if (!controller.signal.aborted) {
            setLaunch((current) => current === launch ? { status: "session-error" } : current);
          }
          return;
        }
        const role = await readSessionRole(response);
        if (role && role !== currentRole && !controller.signal.aborted) {
          setLaunch((current) => current === launch ? { status: "authenticated", role } : current);
        }
      } catch {
        // A later foreground event can retry after a network interruption.
      } finally {
        if (pendingCheck === controller) pendingCheck = undefined;
      }
    }

    function cancelCheck() {
      pendingCheck?.abort();
      pendingCheck = undefined;
    }

    function checkVisibleSession() {
      if (document.visibilityState === "visible") {
        void checkSession();
      } else {
        cancelCheck();
      }
    }

    function checkRestoredSession(event: PageTransitionEvent) {
      if (event.persisted) void checkSession();
    }

    document.addEventListener("visibilitychange", checkVisibleSession);
    window.addEventListener("pageshow", checkRestoredSession);
    return () => {
      cancelCheck();
      document.removeEventListener("visibilitychange", checkVisibleSession);
      window.removeEventListener("pageshow", checkRestoredSession);
    };
  }, [launch]);

  return (
    <>
      <Script
        src="https://telegram.org/js/telegram-web-app.js?65"
        strategy="afterInteractive"
        onReady={() => {
          const result = initializeTelegram();
          setLaunch((current) => current.status === "loading" || current.status === "sdk-error"
            ? result
            : current);
        }}
        onError={() => setLaunch((current) => current.status === "loading"
          ? { status: "sdk-error" }
          : current)}
      />
      {launch.status === "authenticated" ? <Menu role={launch.role} /> : (
        <main className="wrap telegram-launch">
          <div className="telegram-launch-card">
            <div className="brand">
              <span className="brand-icon">
                <ChefHat size={27} strokeWidth={2.1} aria-hidden="true" />
              </span>
              Restik
            </div>
            <h1>Справочник меню</h1>
            <p role="status">{launchMessage[launch.status]}</p>
            {launch.status !== "awaiting-verification" && (
              <>
                <Button
                  className="action"
                  disabled={!telegramUrl}
                  render={telegramUrl ? <a href={telegramUrl} /> : undefined}
                >
                  Открыть в Telegram
                </Button>
                {!telegramUrl && <p>Ссылка на приложение пока не настроена.</p>}
              </>
            )}
          </div>
        </main>
      )}
    </>
  );
}
