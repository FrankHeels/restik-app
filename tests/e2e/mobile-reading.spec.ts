import type { Locator } from "@playwright/test";
import { getDemoDish } from "../../app/demo-menu";
import { expect, test } from "./telegram";

const shrimp = getDemoDish("shrimp");
const lastParagraph = shrimp.description.split("\n\n").at(-1)!;
const longDishName =
  "Запечённое филе дальневосточного лосося с картофельным пюре, зелёной спаржей и сливочным соусом с лимоном";
const longCategoryName =
  "Сезонные горячие закуски из печёных овощей с пряными травами и домашними соусами";

async function buttonInReach(button: Locator) {
  await expect(button).toBeInViewport({ ratio: 1 });
  const box = (await button.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await expect
    .poll(() =>
      button.evaluate((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }),
    )
    .toBe(true);
}

async function visibleTextLines(element: Locator, text: string) {
  return element.evaluate((element, text) => {
    const node = Array.from(element.childNodes).find(
      (node): node is Text => node instanceof Text && node.data.includes(text),
    );
    if (!node) throw new Error("Отсутствует ожидаемый текст");
    const start = node.data.indexOf(text);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + text.length);
    const button = element.closest("button");
    return Array.from(range.getClientRects(), ({ left, top, right, bottom }) => {
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      return {
        left,
        top,
        right,
        bottom,
        uncovered: hit !== null && (hit === button || element.contains(hit)),
      };
    });
  }, text);
}

async function expectWrappedTextIn(element: Locator, text: string, boundary: Locator) {
  const bounds = (await boundary.boundingBox())!;
  const lines = await visibleTextLines(element, text);
  expect(lines.length).toBeGreaterThan(1);
  for (const line of lines) {
    expect(line.left).toBeGreaterThanOrEqual(bounds.x - 1);
    expect(line.right).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
    expect(line.top).toBeGreaterThanOrEqual(bounds.y - 1);
    expect(line.bottom).toBeLessThanOrEqual(bounds.y + bounds.height + 1);
    expect(line.uncovered).toBe(true);
  }
}

for (const size of ["Профиль телефона", "320×501"] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${size}, ${colorScheme}`, () => {
      test.use({
        colorScheme,
        ...(size === "320×501" ? { viewport: { width: 320, height: 501 } } : {}),
      });

      const surface = "rgb(255, 247, 231)";
      const ink = "rgb(74, 68, 62)";

      test.beforeEach(async ({ page }) => {
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await expect(
          page.getByRole("button", {
            name: colorScheme === "light" ? "Включить тёмную тему" : "Включить светлую тему",
          }),
        ).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true);
      });

      test("Весь текст карточки доступен, закрытие возвращает позицию и фокус", async ({
        page,
      }) => {
        const search = page.getByRole("searchbox", { name: "Поиск блюд" });
        await search.fill("с");
        const open = page.getByRole("button", { name: `Открыть блюдо «${shrimp.name}»` });
        await expect(open).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 130));
        await open.scrollIntoViewIfNeeded();
        const scrollBefore = await page.evaluate(() => window.scrollY);
        expect(scrollBefore).toBeGreaterThan(0);
        await expect(open).toBeInViewport({ ratio: 1 });
        await open.tap();

        const dialog = page.getByRole("dialog", { name: shrimp.name });
        const reader = dialog.getByRole("region", { name: "Описание блюда" });
        const description = reader.getByText(lastParagraph, { exact: false });
        const close = dialog.getByRole("button", { name: "Закрыть карточку" });
        await expect(dialog).toHaveCSS("background-color", surface);
        await expect(description).toHaveCSS("color", ink);
        await expect(description).toHaveCSS("white-space", "pre-line");
        expect(await description.textContent()).toBe(shrimp.description);
        await buttonInReach(close);
        const closeBefore = (await close.boundingBox())!;
        const readerBefore = (await reader.boundingBox())!;
        expect(closeBefore.y + closeBefore.height).toBeLessThanOrEqual(readerBefore.y);
        expect(await reader.evaluate((element) => element.scrollTop)).toBe(0);
        if (size === "320×501") {
          expect((await visibleTextLines(description, lastParagraph)).at(-1)?.uncovered).toBe(
            false,
          );
          expect(
            await reader.evaluate((element) => element.scrollHeight - element.clientHeight),
          ).toBeGreaterThan(0);
        }

        await reader.press("End");
        await expect
          .poll(() =>
            reader.evaluate(
              (element) => element.scrollHeight - element.clientHeight - element.scrollTop,
            ),
          )
          .toBeLessThanOrEqual(1);
        await expectWrappedTextIn(description, lastParagraph, reader);
        await buttonInReach(close);
        expect((await close.boundingBox())!.y).toBeCloseTo(closeBefore.y, 0);

        await close.tap();
        await expect(dialog).toHaveCount(0);
        await expect(open).toBeFocused();
        await expect(search).toHaveValue("с");
        await expect(page.getByRole("radio", { name: "Все", exact: true })).toBeChecked();
        await expect
          .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore))
          .toBeLessThanOrEqual(1);
      });

      test("Длинные названия в управлении и подтверждении видны целиком", async ({ page }) => {
        await page.getByRole("button", { name: "Управление", exact: true }).tap();
        const management = page.getByRole("dialog", { name: "Управление" });
        await expect(management).toHaveCSS("background-color", surface);

        for (const { label, form, name, openForm } of [
          {
            label: "Название блюда",
            form: "Изменить блюдо",
            name: longDishName,
            openForm: () =>
              management.getByRole("button", { name: `Изменить блюдо «${shrimp.name}»` }).tap(),
          },
          {
            label: "Название категории",
            form: "Изменить категорию",
            name: longCategoryName,
            openForm: async () => {
              await management.getByRole("radio", { name: "Категории", exact: true }).tap();
              await management.getByRole("button", { name: "Добавить категорию" }).tap();
            },
          },
        ]) {
          await openForm();
          await page.getByRole("textbox", { name: label }).fill(name);
          await page.getByRole("button", { name: "Сохранить", exact: true }).tap();
          const row = management.getByRole("button", { name: `${form} «${name}»` });
          await row.scrollIntoViewIfNeeded();
          await expectWrappedTextIn(row.locator("span").first(), name, row);
          await row.tap();

          const editor = page.getByRole("dialog", { name: form, exact: true });
          await expect(editor.getByRole("textbox", { name: label })).toHaveValue(name);
          const remove = editor.getByRole("button", { name: `Удалить «${name}»`, exact: true });
          await remove.tap();
          const question = `Удалить «${name}»?`;
          const confirmation = page.getByRole("alertdialog", { name: question, exact: true });
          const title = confirmation.getByRole("heading", { name: question, exact: true });
          const cancel = confirmation.getByRole("button", { name: "Отмена" });
          const confirm = confirmation.getByRole("button", { name: "Удалить навсегда" });
          await expect(confirmation).toHaveCSS("background-color", surface);
          await expect(title).toHaveCSS("color", ink);
          await expectWrappedTextIn(title, name, confirmation);
          await expect(
            confirmation.getByText("Восстановить позицию после удаления невозможно."),
          ).toBeInViewport({ ratio: 1 });
          await buttonInReach(cancel);
          await buttonInReach(confirm);
          await cancel.tap();
          await expect(confirmation).toHaveCount(0);
          await expect(remove).toBeFocused();
          await editor.getByRole("button", { name: "Закрыть редактор" }).tap();
          await expect(row).toBeFocused();
        }
      });
    });
  }
}
