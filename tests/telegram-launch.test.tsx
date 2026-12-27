import { act, render, screen } from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Home from "../app/page";
import { initializeTelegram } from "../app/telegram-launch";
import { Theme } from "../app/theme";

const agent = createAgent();
const script = vi.hoisted(() => ({ onReady: undefined as (() => void) | undefined }));
vi.mock("next/script", () => ({
  default: ({ onReady }: { onReady: () => void }) => {
    script.onReady = onReady;
    return null;
  },
}));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME", undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function activeControls() {
  return agent.snapshot().filter(
    (entry) => !entry.offPage && entry.component !== "more" && entry.component !== "closed",
  );
}

test("Предлагает открыть Restik по ссылке на бота пользователя", async () => {
  render(<Home />);

  const label = "Открыть в Telegram";
  const link = screen.getByRole("link", { name: label });
  expect(link.getAttribute("href")).toBe("https://t.me/sobrane_bot?startapp");
  expect(activeControls().map((entry) => entry.label)).toEqual([label]);
  expect(screen.queryByRole("heading", { name: "Меню" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Управление" })).toBeNull();

  const preventNavigation = vi.fn((event: MouseEvent) => event.preventDefault());
  link.addEventListener("click", preventNavigation, { once: true });

  const result = await agent.act({ steps: [{ ref: label, action: "press" }] });

  expect(result.ok, result.error?.message).toBe(true);
  expect(preventNavigation).toHaveBeenCalledOnce();
  expect(preventNavigation.mock.calls[0][0].defaultPrevented).toBe(true);
});

test("Принимает публичный username из настройки", () => {
  vi.stubEnv("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME", " RestikFixture_bot ");
  render(<Home />);

  expect(screen.getByRole("link", { name: "Открыть в Telegram" }).getAttribute("href")).toBe(
    "https://t.me/RestikFixture_bot?startapp",
  );
});

test.each(["", "open/redirectbot", "example", "a".repeat(30) + "bot"])(
  "Отключает переход, если имя бота пустое или содержит недопустимое значение %j",
  (username) => {
    vi.stubEnv("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME", username);
    render(<Home />);

    expect(screen.queryByRole("link", { name: "Открыть в Telegram" })).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Открыть в Telegram" }).disabled)
      .toBe(true);
    expect(screen.getByText("Ссылка на приложение пока не настроена.")).toBeDefined();
  },
);

test("Ссылка доступна до загрузки скрипта и после тайм-аута", () => {
  vi.useFakeTimers();
  render(<Home />);

  expect(screen.getByRole("link", { name: "Открыть в Telegram" })).toBeDefined();
  act(() => {
    vi.advanceTimersByTime(8000);
  });
  expect(screen.getByRole("status").textContent).toContain("Не удалось подключиться к Telegram");
  expect(screen.getByRole("link", { name: "Открыть в Telegram" })).toBeDefined();
});

test("Сохраняет исходную строку initData для дальнейшей проверки", () => {
  const initData = "user=%7b%22id%22%3a42%7d&start_param=table+one&hash=fixture";
  const ready = vi.fn();
  vi.stubGlobal("Telegram", {
    WebApp: {
      initData,
      ready,
      get initDataUnsafe() {
        throw new Error("initDataUnsafe используется");
      },
    },
  });

  expect(initializeTelegram()).toEqual({ status: "awaiting-verification", initData });
  expect(ready).toHaveBeenCalledOnce();
});

test("Передаёт raw initData серверу и открывает меню после ответа", async () => {
  const initData = "user=%7b%22id%22%3a42%7d&start_param=table+one&hash=fixture";
  const ready = vi.fn();
  vi.stubGlobal("Telegram", { WebApp: { initData, ready } });
  const reply = Promise.withResolvers<Response>();
  const request = vi.fn(() => reply.promise);
  vi.stubGlobal("fetch", request);

  render(<Home />, { wrapper: Theme });
  act(() => script.onReady?.());

  expect(ready).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledExactlyOnceWith("/api/session", expect.objectContaining({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData }),
  }));
  expect(screen.getByRole("status").textContent).toBe("Ожидаем проверки входа в Telegram.");
  expect(screen.queryByRole("heading", { name: "Меню" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Открыть в Telegram" })).toBeNull();

  reply.resolve(Response.json({ authenticated: true, role: "waiter" }));
  expect(await screen.findByRole("heading", { name: /^Меню$/ })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Управление" })).toBeNull();
});

test("Ответ с неизвестной ролью не открывает меню", async () => {
  vi.stubGlobal("Telegram", { WebApp: { initData: "hash=fixture", ready: vi.fn() } });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
    Response.json({ authenticated: true, role: "unknown" }),
  ));

  render(<Home />, { wrapper: Theme });
  await act(async () => script.onReady?.());

  expect(screen.getByRole("status").textContent).toContain("Не удалось подтвердить вход");
  expect(screen.queryByRole("heading", { name: /^Меню$/ })).toBeNull();
});

test("Перепроверяет сессию после сетевого сбоя и отбрасывает запоздалый отказ", async () => {
  vi.stubGlobal("Telegram", { WebApp: { initData: "hash=fixture", ready: vi.fn() } });
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const staleCheck = Promise.withResolvers<Response>();
  const currentCheck = Promise.withResolvers<Response>();
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ authenticated: true, role: "waiter" }))
    .mockRejectedValueOnce(new TypeError("Network unavailable"))
    .mockReturnValueOnce(staleCheck.promise)
    .mockReturnValueOnce(currentCheck.promise);
  vi.stubGlobal("fetch", request);

  render(<Home />, { wrapper: Theme });
  act(() => script.onReady?.());
  const menu = await screen.findByRole("heading", { name: /^Меню$/ });

  await act(async () => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(menu.isConnected).toBe(true);

  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(request).toHaveBeenCalledTimes(4);
  expect(request.mock.calls[2][1]?.signal?.aborted).toBe(true);

  await act(async () => staleCheck.resolve(Response.json({ authenticated: false }, { status: 401 })));
  expect(menu.isConnected).toBe(true);

  await act(async () => currentCheck.resolve(Response.json({ authenticated: false }, { status: 401 })));
  expect(screen.getByRole("status").textContent).toContain("Не удалось подтвердить вход");
  expect(menu.isConnected).toBe(false);
  expect(activeControls().map((entry) => entry.label)).toContain("Открыть в Telegram");
});

test("Потеря роли закрывает управление, сохраняет поиск и учитывает последующее восстановление прав", async () => {
  vi.stubGlobal("Telegram", { WebApp: { initData: "hash=fixture", ready: vi.fn() } });
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const staleCheck = Promise.withResolvers<Response>();
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ authenticated: true, role: "admin" }))
    .mockReturnValueOnce(staleCheck.promise)
    .mockResolvedValueOnce(Response.json({ authenticated: true, role: "waiter" }))
    .mockResolvedValueOnce(Response.json({ authenticated: true, role: "admin" }));
  vi.stubGlobal("fetch", request);

  render(<Home />, { wrapper: Theme });
  act(() => script.onReady?.());
  const label = "Управление";
  expect(await screen.findByRole("button", { name: label })).toBeDefined();
  await agent.act({ steps: [{ ref: "Поиск блюд", action: "setValue", args: ["СВЕКЛ"] }] });
  await agent.act({ steps: [{ ref: label, action: "setOpen", args: [true] }] });
  expect(screen.getByRole("dialog", { name: label })).toBeDefined();

  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
  expect(screen.queryByRole("dialog", { name: label })).toBeNull();
  expect(screen.queryByRole("button", { name: label })).toBeNull();
  expect(activeControls().map((entry) => entry.label)).not.toContain(label);
  expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Поиск блюд" }).value).toBe("СВЕКЛ");

  await act(async () => staleCheck.resolve(Response.json({ authenticated: true, role: "admin" })));
  expect(screen.queryByRole("button", { name: label })).toBeNull();

  await act(async () => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
  expect(screen.getByRole("button", { name: label })).toBeDefined();
  expect(screen.queryByRole("dialog", { name: label })).toBeNull();
});

test("Пустая initData соответствует прямому посещению сайта", () => {
  const ready = vi.fn();
  vi.stubGlobal("Telegram", { WebApp: { initData: "", ready } });

  expect(initializeTelegram()).toEqual({ status: "browser" });
  expect(ready).toHaveBeenCalledOnce();
});

test("Обрабатывает отсутствие WebApp после загрузки скрипта", () => {
  vi.stubGlobal("Telegram", {});
  expect(initializeTelegram()).toEqual({ status: "sdk-error" });
});

test("Обрабатывает ошибку ready", () => {
  vi.stubGlobal("Telegram", {
    WebApp: {
      initData: "hash=fixture",
      ready() {
        throw new Error("Telegram WebApp недоступен");
      },
    },
  });
  expect(initializeTelegram()).toEqual({ status: "sdk-error" });
});
