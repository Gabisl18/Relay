// The menu of a chat: three dots or a right-click, on a computer and on a phone.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

test.beforeEach(async ({ page }) => { await signIn(page); await pretend(page); });
const menu = (page: Page, name = "Dinner on Friday") => page.getByRole("menu", { name });
const past = (page: Page) => page.getByRole("list", { name: "Past chats" }).getByRole("link");
const inside = async (page: Page) => {
  const box = (await menu(page).boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height).toBe(true);
};

for (const colorScheme of ["light", "dark"] as const) test(`the dots and a right-click open the same menu, in ${colorScheme} colors`, async ({ page }) => {
  await page.emulateMedia({ colorScheme });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/dashboard");
  const dots = page.getByRole("button", { name: "More for Dinner on Friday" });
  await dots.click();
  await expect(menu(page).getByRole("menuitem")).toHaveText(["Rename", "Pin", "Download the chat", "Download a summary", "Delete"]);
  await inside(page);
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
  await dots.click(); // The same button closes it.
  await expect(menu(page)).toHaveCount(0);
  await page.getByRole("link", { name: "Internet bill" }).click({ button: "right" });
  await expect(menu(page, "Internet bill")).toBeVisible();
  await page.getByRole("link", { name: "Dinner on Friday" }).click({ button: "right" }); // Straight to another chat.
  await expect(menu(page)).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(1);
  await page.mouse.click(900, 700);
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(page.url()).toContain("/dashboard"); // Nothing was opened.
});

test("the menu works with the keyboard", async ({ page }) => {
  await page.goto("/dashboard");
  const dots = page.getByRole("button", { name: "More for Dinner on Friday" });
  await dots.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(dots).toBeFocused();
});

test("a chat can be renamed and pinned", async ({ page }) => {
  await page.goto("/chats/c2");
  await page.getByRole("list", { name: "Past chats" }).getByRole("button", { name: "More for Internet bill" }).click();
  await page.getByRole("menuitem", { name: "Pin" }).click();
  await expect(past(page)).toHaveText(["Pinned: Internet bill", "Dinner on Friday"]);
  await page.getByRole("main").getByRole("button", { name: "More for Internet bill" }).click(); // The dots of the open chat.
  await expect(page.getByRole("menuitem", { name: "Unpin" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await expect(page.getByLabel("Name of the chat")).toBeFocused();
  await page.getByLabel("Name of the chat").fill("  Lower bill ");
  await page.keyboard.press("Enter");
  await expect(past(page)).toHaveText(["Pinned: Lower bill", "Dinner on Friday"]);
  await expect(page.getByRole("main").getByRole("button", { name: "More for Lower bill" })).toBeFocused();
});

test("the chat and its summary are saved as text files", async ({ page }) => {
  await page.goto("/dashboard");
  for (const [kind, item, words] of [["chat", "Download the chat", "You: Book dinner at Luna Trattoria."], ["summary", "Download a summary", "What you wanted: Book a table for 4 this Friday at 7pm."]]) {
    await page.getByRole("button", { name: "More for Dinner on Friday" }).click();
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: item }).click()]);
    expect(file.suggestedFilename()).toBe(`relay-${kind}-dinner-on-friday.txt`);
    expect(readFileSync(await file.path(), "utf8")).toContain(words);
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
});

test("deleting asks first, and leaves the page only if that chat is open", async ({ page }) => {
  await page.goto("/chats/c1");
  const remove = async (name: string) => { await past(page).filter({ hasText: name }).click({ button: "right" }); await page.getByRole("menuitem", { name: "Delete" }).click(); };
  page.once("dialog", (dialog) => dialog.dismiss());
  await remove("Dinner on Friday");
  await expect(past(page)).toHaveCount(2);
  page.on("dialog", (dialog) => { expect(dialog.message()).toContain("can't be undone"); void dialog.accept(); });
  await remove("Internet bill");
  await expect(past(page)).toHaveText(["Dinner on Friday"]);
  expect(page.url()).toContain("/chats/c1");
  await remove("Dinner on Friday");
  await page.waitForURL("**/dashboard");
  await expect(page.getByRole("button", { name: /^More for/ })).toHaveCount(0);
});

test("a change that fails says so, and the menu stays", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "More for Dinner on Friday" }).click();
  await page.route("**/rest/v1/chats**", (route) => route.fulfill({ status: 500, headers: { "Access-Control-Allow-Origin": "*" }, json: { message: "no" } }));
  await page.getByRole("menuitem", { name: "Pin" }).click();
  await expect(menu(page)).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't save that. Try again." })).toBeVisible();
});

test("on a phone the menu opens over the green menu, and Escape closes only the top one", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Open the menu" }).click();
  await page.getByRole("button", { name: "More for Dinner on Friday" }).click();
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeInViewport({ ratio: 1 });
  await inside(page);
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  await page.getByRole("button", { name: "More for Dinner on Friday" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Name of the chat").fill("Friday");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(past(page).first()).toHaveText("Friday");
});
