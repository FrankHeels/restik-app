import { expect, test } from "./telegram";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Управление", exact: true }).tap();
  await expect(page.getByRole("dialog", { name: "Управление" })).toContainText("Макет");
});

test("Блюда можно создавать и редактировать в макете без crypto.randomUUID", async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(window.crypto, "randomUUID", { value: undefined });
  });
  const title = "Тёплый салат с молодым картофелем и запечённой свёклой";
  const secondTitle = "Салат со свежими овощами";
  const description = "Текст с первой строкой.\n\nВторой абзац.";
  const add = page.getByRole("button", { name: "Добавить блюдо" });
  await add.tap();
  const editor = page.getByRole("dialog", { name: "Новое блюдо" });
  const save = editor.getByRole("button", { name: "Сохранить" });
  await save.tap();
  for (const error of [
    "Добавьте фотографию",
    "Введите название блюда",
    "Выберите категорию",
    "Добавьте описание",
  ]) {
    await expect(
      editor.locator('[data-slot="field-error"]').filter({ hasText: error }),
    ).toBeVisible();
  }
  async function saveNewDish(name: string) {
    const picker = page.waitForEvent("filechooser");
    await editor.getByRole("button", { name: "Выбрать фото" }).tap();
    await (await picker).setFiles("public/demo/beet.webp");
    await expect(editor.getByRole("img", { name: "Предпросмотр фото" })).toHaveAttribute(
      "src",
      /^data:image\/webp/,
    );
    await editor.getByLabel("Название блюда").fill(name);
    await editor.getByRole("combobox").tap();
    await page.getByRole("option", { name: "Салаты" }).tap();
    await editor.getByLabel("Описание").fill(description);
    await save.tap();
    const created = page.getByRole("button", { name: `Изменить блюдо «${name}»` });
    await expect(created).toBeVisible();
    return created;
  }
  const created = await saveNewDish(title);
  await add.tap();
  const second = await saveNewDish(secondTitle);
  await created.tap();
  const edit = page.getByRole("dialog", { name: "Изменить блюдо" });
  await expect(edit.getByLabel("Описание", { exact: true })).toHaveValue(description);
  await edit.getByLabel("Название блюда").fill("Тёплый картофельный салат");
  await edit.getByRole("button", { name: "Сохранить" }).tap();
  await expect(created).toHaveCount(0);
  await expect(second).toBeVisible();
  const renamed = page.getByRole("button", { name: "Изменить блюдо «Тёплый картофельный салат»" });
  await expect(renamed).toBeVisible();
  await page.getByRole("button", { name: "Закрыть управление" }).tap();
  await page.getByRole("button", { name: "Управление", exact: true }).tap();
  await expect(add).toBeVisible();
  await expect(renamed).toHaveCount(0);
  await expect(second).toHaveCount(0);
});

test("Отмена сохраняет блюдо, подтверждение удаляет его из макета", async ({ page }) => {
  const original = page.getByRole("button", { name: "Изменить блюдо «Крем-суп из тыквы»" });
  await original.press("Enter");
  await page.getByRole("textbox", { name: "Название блюда" }).fill("Другое название");
  await page.getByRole("button", { name: "Отмена" }).press("Enter");
  await expect(original).toBeFocused();
  await original.press("Enter");
  const remove = page.getByRole("button", { name: "Удалить «Крем-суп из тыквы»" });
  await remove.press("Enter");
  const confirm = page.getByRole("alertdialog", { name: /Крем-суп из тыквы/ });
  await expect(confirm).toContainText("Восстановить позицию после удаления невозможно");
  await confirm.getByRole("button", { name: "Отмена" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Название блюда" })).toHaveValue(
    "Крем-суп из тыквы",
  );
  await remove.tap();
  await confirm.getByRole("button", { name: "Удалить навсегда" }).tap();
  await expect(original).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Добавить блюдо" })).toBeVisible();
});

test("Категории можно перемещать, переименовывать и удалять только пустые", async ({ page }) => {
  await page.getByRole("radio", { name: "Категории", exact: true }).tap();
  const list = page.getByRole("dialog", { name: "Управление" }).getByRole("listitem");
  await page.getByRole("button", { name: "Переместить «Салаты» вниз" }).tap();
  await expect(list.nth(1)).toContainText("Салаты");
  await page.getByRole("button", { name: "Переместить «Салаты» вверх" }).tap();
  await expect(list.first()).toContainText("Салаты");
  await page.getByRole("button", { name: "Изменить категорию «Салаты»" }).tap();
  await expect(page.getByText(/сначала перенесите/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Удалить «Салаты»" })).toHaveCount(0);
  await page.getByRole("button", { name: "Закрыть редактор" }).tap();
  await page.getByRole("button", { name: "Добавить категорию" }).tap();
  const field = page.getByRole("textbox", { name: "Название категории" });
  const save = page.getByRole("button", { name: "Сохранить" });
  await save.tap();
  await expect(page.getByText("Введите название категории")).toBeVisible();
  await field.fill(" супы ");
  await save.tap();
  await expect(page.getByText("Такая категория уже есть")).toBeVisible();
  await field.fill("Новая");
  await save.tap();
  await page.getByRole("button", { name: "Изменить категорию «Новая»" }).tap();
  await field.fill("Новинки");
  await save.tap();
  const renamed = page.getByRole("button", { name: "Изменить категорию «Новинки»" });
  await renamed.tap();
  await page.getByRole("button", { name: "Удалить «Новинки»" }).tap();
  await page.getByRole("button", { name: "Удалить навсегда" }).tap();
  await expect(renamed).toHaveCount(0);
});

test("Партия требует выбора категории, учитывает пропуск и подтверждение", async ({ page }) => {
  await page.getByRole("radio", { name: "Партия" }).tap();
  const apply = page.getByRole("button", { name: "Импортировать" });
  await expect(apply).toBeDisabled();
  await page.getByRole("combobox", { name: /Тыквенный суп/ }).tap();
  await page.getByRole("option", { name: "Супы" }).tap();
  await page.getByRole("button", { name: "Пропустить «Буррата с томатами»" }).tap();
  await expect(page.getByText("Новых 1 · Обновляемых 0 · Пропущено 2")).toBeVisible();
  await page.getByRole("button", { name: "Вернуть «Буррата с томатами»" }).tap();
  await expect(page.getByText("Новых 1 · Обновляемых 1 · Пропущено 1")).toBeVisible();
  await apply.tap();
  await expect(
    page.getByRole("button", { name: "Изменить блюдо «Тыквенный суп с тимьяном»" }),
  ).toBeVisible();
});
