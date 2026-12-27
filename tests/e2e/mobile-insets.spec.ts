import type { Locator, Page } from "@playwright/test";
import { getDemoDish } from "../../app/demo-menu";
import { expect, test } from "./telegram";

const portrait = { width: 390, height: 740 };
const compact = { width: 360, height: 500 };
const deviceInsets = { top: 47, bottom: 34, left: 18, right: 16 };
const panelInsets = { top: 46, bottom: 48, left: 8, right: 12 };
const dish = getDemoDish("shrimp");

test.use({ viewport: portrait, colorScheme: "light" });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
});

async function applyTelegramInsets(page: Page) {
  await page.addStyleTag({
    content: `:root {
      ${Object.entries(deviceInsets)
        .map(([edge, value]) => `--tg-safe-area-inset-${edge}: ${value}px;`)
        .join("\n")}
      ${Object.entries(panelInsets)
        .map(([edge, value]) => `--tg-content-safe-area-inset-${edge}: ${value}px;`)
        .join("\n")}
    }`,
  });
}

async function expectInSafeArea(page: Page, target: Locator) {
  const { width, height } = page.viewportSize()!;
  const safe = {
    left: deviceInsets.left + panelInsets.left,
    top: deviceInsets.top + panelInsets.top,
    right: width - deviceInsets.right - panelInsets.right,
    bottom: height - deviceInsets.bottom - panelInsets.bottom,
  };

  await expect(target).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      target.evaluate((element, safe) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        const center = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
        return {
          insideLeft: left >= safe.left - 1,
          insideTop: top >= safe.top - 1,
          insideRight: right <= safe.right + 1,
          insideBottom: bottom <= safe.bottom + 1,
          uncovered: element.contains(center),
        };
      }, safe),
    )
    .toEqual({
      insideLeft: true,
      insideTop: true,
      insideRight: true,
      insideBottom: true,
      uncovered: true,
    });
}

async function tapInSafeArea(page: Page, target: Locator) {
  await expectInSafeArea(page, target);
  await target.tap();
}

test("Шапка, конец списка и закрытие карточки доступны при отступах Telegram", async ({ page }) => {
  await applyTelegramInsets(page);
  const header = page.getByRole("banner");
  const theme = header.getByRole("button", { name: "Включить тёмную тему" });
  const management = header.getByRole("button", { name: "Управление", exact: true });
  for (const target of [header.getByText("Restik", { exact: true }), theme, management]) {
    await expectInSafeArea(page, target);
  }

  await tapInSafeArea(page, page.getByRole("button", { name: `Открыть блюдо «${dish.name}»` }));
  const dialog = page.getByRole("dialog", { name: dish.name });
  await expectInSafeArea(page, dialog);
  await page.setViewportSize(compact);
  await expectInSafeArea(page, dialog);

  const reader = dialog.getByRole("region", { name: "Описание блюда" });
  const description = reader.getByText(dish.description);
  await reader.press("End");
  await expect.poll(() => reader.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect
    .poll(() =>
      description.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const { left, right, top, bottom } = Array.from(range.getClientRects()).at(-1)!;
        const x = (left + right) / 2;
        return (
          element.contains(document.elementFromPoint(x, top + 1)) &&
          element.contains(document.elementFromPoint(x, bottom - 1))
        );
      }),
    )
    .toBe(true);
  await tapInSafeArea(page, dialog.getByRole("button", { name: "Закрыть карточку" }));
  await expect(dialog).toHaveCount(0);
  await expectInSafeArea(page, management);

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const lastDish = getDemoDish("panna-cotta");
  await expectInSafeArea(
    page,
    page.getByRole("button", { name: `Открыть блюдо «${lastDish.name}»` }),
  );
});

test("Управление, редактор и финальные действия доступны после уменьшения окна", async ({
  page,
}) => {
  await applyTelegramInsets(page);
  await tapInSafeArea(page, page.getByRole("button", { name: "Управление", exact: true }));
  const management = page.getByRole("dialog", { name: "Управление", exact: true });
  await expectInSafeArea(page, management);
  const row = management.getByRole("button", { name: `Изменить блюдо «${dish.name}»` });
  await tapInSafeArea(page, row);
  const editor = page.getByRole("dialog", { name: "Изменить блюдо", exact: true });
  await page.setViewportSize(compact);
  await expectInSafeArea(page, editor);
  await expectInSafeArea(page, editor.getByRole("button", { name: "Закрыть редактор" }));
  await expectInSafeArea(page, editor.getByRole("button", { name: "Отмена", exact: true }));

  const description = editor.getByRole("textbox", { name: "Описание", exact: true });
  await description.scrollIntoViewIfNeeded();
  await expectInSafeArea(page, description);
  await description.fill("Описание после проверки отступов.");
  await tapInSafeArea(page, editor.getByRole("button", { name: "Сохранить" }));
  await expect(editor).toHaveCount(0);

  await row.scrollIntoViewIfNeeded();
  await tapInSafeArea(page, row);
  await expect(description).toHaveValue("Описание после проверки отступов.");
  await tapInSafeArea(page, editor.getByRole("button", { name: `Удалить «${dish.name}»` }));
  const confirmation = page.getByRole("alertdialog", { name: `Удалить «${dish.name}»?` });
  await expectInSafeArea(page, confirmation.getByRole("button", { name: "Удалить навсегда" }));
  await tapInSafeArea(page, confirmation.getByRole("button", { name: "Отмена", exact: true }));
  await tapInSafeArea(page, editor.getByRole("button", { name: "Отмена", exact: true }));

  await tapInSafeArea(page, management.getByRole("radio", { name: "Партия", exact: true }));
  const heading = management.getByRole("heading", { name: "Проверка партии" });
  await heading.scrollIntoViewIfNeeded();
  await expectInSafeArea(page, heading);
  await expectInSafeArea(page, management.getByText(/^Пример из трёх позиций\./));
  const skipSoup = management.getByRole("button", {
    name: "Пропустить «Тыквенный суп с тимьяном»",
  });
  await skipSoup.scrollIntoViewIfNeeded();
  await tapInSafeArea(page, skipSoup);
  const lastBatchItem = management.getByRole("button", { name: "Вернуть «Тирамису»" });
  await lastBatchItem.scrollIntoViewIfNeeded();
  await expectInSafeArea(page, lastBatchItem);
  const apply = management.getByRole("button", { name: "Импортировать" });
  await apply.scrollIntoViewIfNeeded();
  await tapInSafeArea(page, apply);
  await expect(management.getByRole("radio", { name: "Блюда", exact: true })).toBeChecked();
  const close = management.getByRole("button", { name: "Закрыть управление" });
  await close.scrollIntoViewIfNeeded();
  await tapInSafeArea(page, close);
  await expect(management).toHaveCount(0);
});

test("На высокой панели шапка и импорт остаются видимыми при прокрутке списка", async ({
  page,
}) => {
  await page.setViewportSize({ ...portrait, height: 744 });
  await page.getByRole("button", { name: "Управление", exact: true }).tap();
  const management = page.getByRole("dialog", { name: "Управление", exact: true });
  await management.getByRole("radio", { name: "Партия", exact: true }).tap();
  const close = management.getByRole("button", { name: "Закрыть управление" });
  const apply = management.getByRole("button", { name: "Импортировать" });
  const lastBatchItem = management.getByRole("button", { name: "Вернуть «Тирамису»" });

  async function expectBatchScroll() {
    await lastBatchItem.scrollIntoViewIfNeeded();
    await expect(lastBatchItem).toBeInViewport({ ratio: 1 });
    const outerScroll = await management.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop;
    });
    expect(outerScroll).toBe(0);
    await expect(close).toBeInViewport({ ratio: 1 });
    await expect(apply).toBeInViewport({ ratio: 1 });
  }

  await expectBatchScroll();
  await page.setViewportSize(portrait);
  await applyTelegramInsets(page);
  await expectBatchScroll();
  await expectInSafeArea(page, close);
  await expectInSafeArea(page, apply);
});
