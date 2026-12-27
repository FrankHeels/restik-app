import { expect, test } from "./telegram";

test("Меню открывается на русском языке", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await expect(page.getByRole("heading", { level: 1, name: /меню/i })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("listitem")).toHaveCount(9);
});

test("Меню и формы следуют системной теме и переключаются вручную", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const body = page.locator("body");
  const management = page.getByRole("button", { name: "Управление", exact: true });
  const light = page.getByRole("button", { name: "Включить светлую тему" });
  const dark = page.getByRole("button", { name: "Включить тёмную тему" });
  await expect(body).toHaveCSS("background-color", "rgb(3, 3, 3)");
  await expect(page.getByRole("banner")).toHaveCSS("background-color", "rgb(65, 65, 65)");
  await expect(page.getByRole("heading", { name: "Меню" })).toHaveCSS("color", "rgb(193, 176, 128)");
  await expect(page.getByRole("radio", { name: "Все" })).toHaveCSS("background-color", "rgb(193, 176, 128)");
  await management.tap();
  await expect(page.getByRole("dialog")).toHaveCSS("background-color", "rgb(255, 247, 231)");
  await page.getByRole("button", { name: "Закрыть управление" }).tap();
  await light.tap();
  await expect(body).toHaveCSS("background-color", "rgb(245, 245, 245)");
  await page.reload();
  await expect(body).toHaveCSS("background-color", "rgb(245, 245, 245)");
  await management.tap();
  await expect(page.getByRole("dialog")).toHaveCSS("background-color", "rgb(255, 247, 231)");
  await page.keyboard.press("Escape");
  await dark.press("Space");
  await expect(light).toBeFocused();
  await expect(body).toHaveCSS("background-color", "rgb(3, 3, 3)");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(dark).toBeVisible();
  await expect(body).toHaveCSS("background-color", "rgb(245, 245, 245)");
});

test("Из поиска можно открыть карточку и вернуться к выбранной категории", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox", { name: "Поиск блюд" });
  const salads = page.getByRole("radio", { name: "Салаты" });
  await salads.tap();
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await search.fill("смородин");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("listitem")).toContainText("смородины");
  const beet = page.getByRole("button", { name: /Открыть блюдо «Печёная свёкла»/ });
  await beet.tap();
  const dialog = page.getByRole("dialog", { name: "Печёная свёкла" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Свёклу запекаем целиком");
  await dialog.getByRole("button", { name: "Закрыть карточку" }).tap();
  await expect(dialog).toHaveCount(0);
  await expect(search).toHaveValue("смородин");
  await expect(salads).toBeChecked();
  await page.getByRole("button", { name: "Очистить поиск" }).tap();
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await search.fill("нет такого блюда");
  await page.getByRole("button", { name: "Сбросить поиск и фильтр" }).tap();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("radio", { name: "Все" })).toBeChecked();
});

test("Клавиатура переключает категории, Escape возвращает фокус к блюду", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "Все" }).press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Салаты" })).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "Все" })).toBeChecked();
  const card = page.getByRole("button", { name: /Крем-суп из тыквы/ });
  await card.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeFocused();
});
