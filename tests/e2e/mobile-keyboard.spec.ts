import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./telegram";

const tallViewport = { width: 320, height: 501 };
const shortViewport = { width: 320, height: 300 };
const originalDishName = "Крем-суп из тыквы";
const longDishName =
  "Крем-суп из запечённой тыквы с хрустящими гренками, молодым сыром, ароматными травами и пряными тыквенными семечками";
const longCategoryName =
  "Маленькие сезонные закуски из печёных овощей с пряными травами, домашними соусами и свежей зеленью";
const longDescription =
  "Запечённую тыкву взбиваем со сливками. Суп подаём с гренками и пряными тыквенными семечками.\n\n".repeat(
    6,
  );
const lastLine = "Перед подачей добавляем каплю оливкового масла.";

test.use({ viewport: tallViewport });

async function shrinkWhileFocused(page: Page, field: Locator) {
  await expect(field).toBeFocused();
  await page.setViewportSize(shortViewport);
  await expect(field).toBeFocused();
}

async function expectNoHorizontalOverflow(page: Page, dialog?: Locator) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);
  if (dialog) {
    await expect
      .poll(() => dialog.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBeLessThanOrEqual(0);
  }
}

async function expectInputInReach(field: Locator) {
  await field.scrollIntoViewIfNeeded();
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(field).toBeFocused();
}

async function tapVisible(button: Locator) {
  await expect(button).toBeInViewport({ ratio: 1 });
  await button.tap();
}

async function openManagement(page: Page) {
  await page.getByRole("button", { name: "Управление", exact: true }).tap();
  return page.getByRole("dialog", { name: "Управление", exact: true });
}

function editDishRow(management: Locator, name: string) {
  return management.getByRole("button", { name: `Изменить блюдо «${name}»`, exact: true });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

// Высота уменьшена средствами браузера, без экранной клавиатуры.
test("Очистка длинного запроса доступна после уменьшения окна", async ({ page }) => {
  const search = page.getByRole("searchbox", { name: "Поиск блюд" });
  await search.tap();
  await shrinkWhileFocused(page, search);
  await page.keyboard.insertText(longDishName);
  await expect(search).toHaveValue(longDishName);
  await expect(page.getByRole("heading", { name: "Блюд не найдено" })).toBeVisible();
  await expectInputInReach(search);
  await expectNoHorizontalOverflow(page);

  await tapVisible(page.getByRole("button", { name: "Очистить поиск" }));
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(
    page.getByRole("button", { name: `Открыть блюдо «${originalDishName}»` }),
  ).toBeVisible();
});

test("Название и многострочное описание можно изменить и сохранить в низком окне", async ({
  page,
}) => {
  const management = await openManagement(page);
  await editDishRow(management, originalDishName).tap();
  const editor = page.getByRole("dialog", { name: "Изменить блюдо", exact: true });
  const name = editor.getByRole("textbox", { name: "Название блюда" });
  const description = editor.getByRole("textbox", { name: "Описание", exact: true });
  const save = editor.getByRole("button", { name: "Сохранить", exact: true });

  await name.fill(`${longDishName} `);
  await shrinkWhileFocused(page, name);
  await expectInputInReach(name);
  await page.keyboard.insertText("при подаче");
  const savedName = `${longDishName} при подаче`;
  await expect(name).toHaveValue(savedName);
  await expect(save).toBeInViewport({ ratio: 1 });

  await page.setViewportSize(tallViewport);
  await description.fill(longDescription);
  await shrinkWhileFocused(page, description);
  await expectInputInReach(description);
  await page.keyboard.insertText(lastLine.slice(0, -1));
  // В WebKit вставка из Playwright может оставить прокрутку в начале поля.
  await description.press(".");
  const savedDescription = longDescription + lastLine;
  await expect(description).toHaveValue(savedDescription);
  await expect
    .poll(() =>
      description.evaluate(
        (element: HTMLTextAreaElement) =>
          element.scrollHeight - element.clientHeight - element.scrollTop,
      ),
    )
    .toBeLessThanOrEqual(12);
  await expect(description).toBeInViewport({ ratio: 1 });
  await expectNoHorizontalOverflow(page, editor);
  await tapVisible(save);

  const renamed = editDishRow(management, savedName);
  await expect(renamed).toBeVisible();
  await renamed.tap();
  await expect(name).toHaveValue(savedName);
  await expect(description).toHaveValue(savedDescription);
  await description.fill("Это изменение нужно отменить.");
  await tapVisible(editor.getByRole("button", { name: "Отмена", exact: true }));
  await expect(editor).toHaveCount(0);
  await renamed.tap();
  await expect(description).toHaveValue(savedDescription);
  await name.tap();
  await tapVisible(editor.getByRole("button", { name: `Удалить «${savedName}»`, exact: true }));
  const confirmation = page.getByRole("alertdialog", {
    name: `Удалить «${savedName}»?`,
    exact: true,
  });
  const confirm = confirmation.getByRole("button", { name: "Удалить навсегда", exact: true });
  await confirm.scrollIntoViewIfNeeded();
  await tapVisible(confirm);
  await expect(renamed).toHaveCount(0);
});

test("Длинное название категории оставляет доступными сохранение, отмену и удаление", async ({
  page,
}) => {
  const management = await openManagement(page);
  await management.getByRole("radio", { name: "Категории", exact: true }).tap();
  await management.getByRole("button", { name: "Добавить категорию" }).tap();
  const create = page.getByRole("dialog", { name: "Новая категория", exact: true });
  const newName = create.getByRole("textbox", { name: "Название категории" });
  await newName.tap();
  await shrinkWhileFocused(page, newName);
  await page.keyboard.insertText(longCategoryName);
  await expect(newName).toHaveValue(longCategoryName);
  await expectInputInReach(newName);
  await expectNoHorizontalOverflow(page, create);
  await tapVisible(create.getByRole("button", { name: "Сохранить", exact: true }));

  const row = management.getByRole("button", {
    name: `Изменить категорию «${longCategoryName}»`,
    exact: true,
  });
  await row.tap();
  const edit = page.getByRole("dialog", { name: "Изменить категорию", exact: true });
  const name = edit.getByRole("textbox", { name: "Название категории" });
  await name.fill("Другое название");
  await expectInputInReach(name);
  await tapVisible(edit.getByRole("button", { name: "Отмена", exact: true }));
  await row.tap();
  await expect(name).toHaveValue(longCategoryName);
  await name.tap();

  const remove = edit.getByRole("button", { name: `Удалить «${longCategoryName}»`, exact: true });
  const confirmation = page.getByRole("alertdialog", {
    name: `Удалить «${longCategoryName}»?`,
    exact: true,
  });
  await tapVisible(remove);
  await expectNoHorizontalOverflow(page, confirmation);
  const cancel = confirmation.getByRole("button", { name: "Отмена", exact: true });
  const confirm = confirmation.getByRole("button", { name: "Удалить навсегда", exact: true });
  await cancel.scrollIntoViewIfNeeded();
  await tapVisible(cancel);
  await expect(confirmation).toHaveCount(0);
  await expect(name).toHaveValue(longCategoryName);
  await tapVisible(remove);
  await confirm.scrollIntoViewIfNeeded();
  await tapVisible(confirm);
  await expect(row).toHaveCount(0);
});

test("Редактор блюда помещается в уменьшенный visualViewport при прежней высоте раскладки", async ({
  page,
}) => {
  const management = await openManagement(page);
  await editDishRow(management, originalDishName).tap();
  const editor = page.getByRole("dialog", { name: "Изменить блюдо", exact: true });
  const name = editor.getByRole("textbox", { name: "Название блюда" });
  await name.tap();
  await expect(name).toBeFocused();

  // Подменяем только показания VisualViewport, оставляя высоту раскладки прежней.
  const top = 60;
  const height = shortViewport.height;
  await page.evaluate(
    ({ top, height }) => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, {
        height: { configurable: true, value: height },
        offsetTop: { configurable: true, value: top },
      });
      viewport.dispatchEvent(new Event("resize"));
    },
    { top, height },
  );
  expect(await page.evaluate(() => window.innerHeight)).toBe(tallViewport.height);
  await expect
    .poll(() =>
      editor.evaluate((element) => {
        const { top, bottom } = element.getBoundingClientRect();
        const viewport = window.visualViewport!;
        return top >= viewport.offsetTop - 1 && bottom <= viewport.offsetTop + viewport.height + 1;
      }),
    )
    .toBe(true);

  await expectInputInReach(name);
  await name.fill(longDishName);
  await expectNoHorizontalOverflow(page, editor);
  await tapVisible(editor.getByRole("button", { name: "Отмена", exact: true }));
  await expect(editDishRow(management, originalDishName)).toBeVisible();
});
