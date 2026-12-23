// The menu, beside the page on a computer and over it on a phone, and a first page that needs no scrolling.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

test.beforeEach(async ({ page }) => { await signIn(page); await pretend(page); });

for (const [width, height] of [[1920, 940], [1366, 768], [1366, 650], [390, 844], [375, 667]])
  test(`the first page fits on a screen of ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Hi Dana. What call don't you want to make?" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Cancel on a friend" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Send" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText("Leave out card numbers")).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  });

test("on a computer the menu stays beside every page, and shows where you are", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/dashboard");
  const menu = page.getByRole("navigation", { name: "Main pages" });
  await expect(page.getByRole("button", { name: "Open the menu" })).toBeHidden();
  await menu.getByRole("link", { name: "Dinner on Friday" }).click();
  await expect(page.getByText("Book dinner at Luna Trattoria.")).toBeVisible();
  await expect(menu.getByRole("link", { name: "Dinner on Friday" })).toHaveAttribute("aria-current", "page");
  await expect(menu.getByRole("link", { name: "Internet bill" })).not.toHaveAttribute("aria-current");
  await expect(menu.getByRole("link", { name: "10 minutes left" })).toBeInViewport({ ratio: 1 }); // Also after the chat scrolled down.
  await menu.getByRole("link", { name: "Relay's voice" }).click();
  await expect(page.getByRole("heading", { name: "Relay's voice" })).toBeVisible();
});

test("on a phone the menu opens over the page and closes in every usual way", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/dashboard");
  const menu = page.getByRole("dialog", { name: "Menu" });
  const open = page.getByRole("button", { name: "Open the menu" });
  await open.click();
  await expect(menu.getByRole("link", { name: "Settings" })).toBeInViewport({ ratio: 1 });
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await page.mouse.click(360, 300); // Next to the menu.
  await expect(menu).toBeHidden();
  await open.click();
  await menu.getByRole("button", { name: "Close the menu" }).click();
  await expect(menu).toBeHidden();
  await open.click();
  await menu.getByRole("link", { name: "New chat" }).click(); // The page that's open already.
  await expect(menu).toBeHidden();
  await open.click();
  await page.setViewportSize({ width: 1366, height: 768 }); // A tablet that turns.
  await expect(menu).toBeHidden();
  await page.getByRole("link", { name: "Calls" }).click();
  await expect(page.getByRole("heading", { name: "Your calls" })).toBeVisible();
});

test("words that aren't sent yet wait while someone chooses a voice", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Reserve a table" }).click();
  await expect(page.getByLabel("Message")).toHaveValue("Call Luna Trattoria. Book a table for 4.");
  await page.getByRole("link", { name: "Relay's voice: the usual one. Change it" }).click();
  await expect(page.getByRole("heading", { name: "Relay's voice" })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Message")).toHaveValue("Call Luna Trattoria. Book a table for 4.");
});

test("the menu can be skipped with the keyboard", async ({ page }) => {
  await page.goto("/calls");
  await expect(page.getByRole("heading", { name: "Your calls" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip the menu" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Plan a call" })).toBeFocused();
});
