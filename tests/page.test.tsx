import { act, render, screen, within } from "@testing-library/react";
import { createLocalStorage } from "@ui-sdk/core";
import { createAgent, type AgentStep } from "@ui-sdk/react/agent";
import { beforeEach, expect, test } from "vitest";
import Menu from "../app/menu";
import { Theme } from "../app/theme";

let approve = false;
const agent = createAgent({ allow: (step) => !step.confirm || approve });

beforeEach(() => {
  approve = false;
  render(<Menu role="admin" />, { wrapper: Theme });
});

function namedControls() {
  const snapshot = agent
    .snapshot()
    .filter(
      (entry) => !entry.offPage && entry.component !== "more" && entry.component !== "closed",
    );
  for (const entry of snapshot) {
    expect(entry.label, `${entry.component} ${entry.ref} без названия`).toBeTruthy();
  }
  return snapshot;
}

async function perform(step: AgentStep, allowed = true) {
  const result = await agent.act({ steps: [step] });
  expect(result.ok, result.error?.message).toBe(allowed);
}

function choose(ref: string, label: string) {
  const control = namedControls().find((entry) => entry.label === ref);
  const item = control?.items?.find((item) => item.label === label);
  expect(item).toBeDefined();
  return perform({ ref, action: "setValue", args: [item?.value] });
}

test("Меню можно открыть и отфильтровать через UI SDK", async () => {
  expect(screen.getByRole("heading", { name: "Меню", level: 1 })).toBeDefined();
  const controls = namedControls();
  expect(controls.map((entry) => entry.label)).toEqual(
    expect.arrayContaining([
      "Поиск блюд",
      "Категории блюд",
      "Управление",
      "Открыть блюдо «Печёная свёкла»",
      "Включить тёмную тему",
    ]),
  );
  await choose("Категории блюд", "Салаты");
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  await perform({ ref: "Поиск блюд", action: "setValue", args: ["СВЕКЛ"] });
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByText("Печёная свёкла")).toBeDefined();
  await perform({ ref: "Открыть блюдо «Печёная свёкла»", action: "setOpen", args: [true] });
  expect(screen.getByRole("dialog", { name: "Печёная свёкла" })).toBeDefined();
});

test("Переключатель меняет тему меню", async () => {
  const storage = createLocalStorage("restik-theme");
  const previous = storage.get();
  const root = document.documentElement;
  const dark = "Включить тёмную тему";
  const light = "Включить светлую тему";

  try {
    await act(() => {
      storage.set("light");
    });
    expect(root.getAttribute("data-color-scheme")).toBe("light");
    await perform({ ref: dark, action: "press" });
    expect(root.getAttribute("data-color-scheme")).toBe("dark");
    await perform({ ref: light, action: "press" });
    expect(screen.getByRole("button", { name: dark })).toBeDefined();
  } finally {
    await act(() => {
      if (previous === null) storage.remove();
      else storage.set(previous);
    });
  }
});

test("Управление открывает поля блюда и запрашивает подтверждение удаления", async () => {
  await perform({ ref: "Управление", action: "setOpen", args: [true] });
  const edit = "Изменить блюдо «Крем-суп из тыквы»";
  expect(namedControls().map((entry) => entry.label)).toEqual(
    expect.arrayContaining(["Раздел управления", "Добавить блюдо", edit]),
  );
  await perform({ ref: edit, action: "setOpen", args: [true] });
  expect(namedControls().map((entry) => entry.label)).toEqual(
    expect.arrayContaining([
      "Фотография блюда Заменить фото",
      "Название блюда",
      "Категория",
      "Описание",
      "Сохранить",
      "Удалить «Крем-суп из тыквы»",
    ]),
  );
  await perform({ ref: "Название блюда", action: "setValue", args: ["Тыквенный суп"] });
  await perform({ ref: "Описание", action: "setValue", args: ["Описание блюда"] });
  await choose("Категория", "Горячее");
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Название блюда" }).value).toBe(
    "Тыквенный суп",
  );
  expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Описание" }).value).toBe(
    "Описание блюда",
  );
  const remove = {
    ref: "Удалить «Крем-суп из тыквы»",
    action: "press",
    args: ["Удалить навсегда"],
  };
  await perform(remove, false);
  expect(screen.getByRole("dialog", { name: "Изменить блюдо" })).toBeDefined();
  approve = true;
  await perform(remove);
  expect(screen.getByRole("button", { name: "Добавить блюдо" })).toBeDefined();
  expect(screen.queryByRole("button", { name: edit })).toBeNull();
});

test("Управление сохраняет изменения существующего блюда", async () => {
  const edit = "Изменить блюдо «Крем-суп из тыквы»";
  const name = "Тыквенный суп с гренками";
  const description = "Подаём с гренками.\n\nТыкву запекаем со специями.";
  await perform({ ref: "Управление", action: "setOpen", args: [true] });
  await perform({ ref: edit, action: "setOpen", args: [true] });
  await perform({ ref: "Название блюда", action: "setValue", args: [name] });
  await perform({ ref: "Описание", action: "setValue", args: [description] });
  await choose("Категория", "Горячее");
  await perform({ ref: "Сохранить", action: "press" });

  expect(screen.queryByRole("dialog", { name: "Изменить блюдо" })).toBeNull();
  expect(screen.queryByRole("button", { name: edit })).toBeNull();
  await perform({ ref: `Изменить блюдо «${name}»`, action: "setOpen", args: [true] });
  const editor = within(screen.getByRole("dialog", { name: "Изменить блюдо" }));
  expect(editor.getByRole<HTMLInputElement>("textbox", { name: "Название блюда" }).value).toBe(
    name,
  );
  expect(editor.getByRole<HTMLTextAreaElement>("textbox", { name: "Описание" }).value).toBe(
    description,
  );
  expect(editor.getByRole("combobox", { name: "Категория" }).textContent).toBe("Горячее");
});

test("Из управления можно добавить категорию", async () => {
  await perform({ ref: "Управление", action: "setOpen", args: [true] });
  await choose("Раздел управления", "Категории");
  await perform({ ref: "Добавить категорию", action: "setOpen", args: [true] });
  expect(namedControls().map((entry) => entry.label)).toContain("Название категории");
  await perform({ ref: "Название категории", action: "setValue", args: ["Завтраки"] });
  await perform({ ref: "Сохранить", action: "press" });
  expect(screen.getByRole("button", { name: "Изменить категорию «Завтраки»" })).toBeDefined();
});

test("Управление позволяет проверить пример партии", async () => {
  await perform({ ref: "Управление", action: "setOpen", args: [true] });
  await choose("Раздел управления", "Партия");
  const dish = "Тыквенный суп с тимьяном";
  await choose(`Категория для «${dish}»`, "Супы");
  const apply = { ref: "Импортировать", action: "press" };
  await perform(apply, false);
  expect(screen.getByRole("button", { name: "Импортировать" })).toBeDefined();
  approve = true;
  await perform(apply);
  expect(screen.getByRole("button", { name: `Изменить блюдо «${dish}»` })).toBeDefined();
});
