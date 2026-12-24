import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { pretend, signIn } from "../browser/pretend";

test("the app opens a call and a chat from its lists, and goes back", async ({ page }) => {
  await signIn(page);
  await pretend(page);
  await page.goto("/");
  await expect(page.getByText("What call don't you want to make?")).toBeVisible(); // Signed in, so it skips the first page.
  const menu = page.getByRole("dialog", { name: "Menu" });
  await page.getByRole("button", { name: "Open the menu" }).click();
  await menu.getByRole("link", { name: "Calls" }).click();
  await expect(menu).toBeHidden();
  await page.getByRole("link", { name: /Luna Trattoria.*Finished|Luna Trattoria.*Done/s }).first().click();
  await expect(page).toHaveURL(/\/calls\/open\?id=/);
  await expect(page.getByText("What happened")).toBeVisible();
  await expect(page.getByRole("button", { name: "Share" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Your calls" })).toBeVisible();
  await page.getByRole("button", { name: "Open the menu" }).click();
  await menu.getByRole("link", { name: "Dinner on Friday" }).click();
  await expect(page.getByText("Book dinner at Luna Trattoria.")).toBeVisible();
});

test("the app never offers something to buy, or a way of calling that isn't Relay's", async ({ page }) => {
  await signIn(page);
  await pretend(page);
  for (const [path, shows] of [["/plan", "You have 10 minutes left"], ["/calls/open?id=planned", "Call now"], ["/dashboard", "Hi Dana."], ["/help", "How it works"], ["/settings", "Sign out"]]) {
    await page.goto(path);
    await expect(page.getByText(shows).first()).toBeVisible();
    await page.waitForLoadState("networkidle"); // Prices could come later than the title.
    await expect(page.getByText(/\$\d|Buy |Stripe|Get your own|Shizuku|Relay Phone app|Call from my phone/).filter({ visible: true }), path).toHaveCount(0);
  }
});

test("a page still opens when the phone reloads the app there", async ({ page }) => {
  await pretend(page);
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/privacy/i);
  await signIn(page);
  await page.goto("/calls/open?id=done");
  await expect(page).toHaveURL(/\/calls\/open\?id=done$/);
  await expect(page.getByText("What happened")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open the menu" })).toBeVisible();
});

test("without internet the app says so, and one press tries again", async ({ page }) => {
  await signIn(page);
  await pretend(page);
  await page.route("**/rest/v1/calls**", (route) => route.abort());
  await page.goto("/calls");
  await expect(page.getByText("Couldn't load your calls.")).toBeVisible({ timeout: 20_000 });
  await page.unroute("**/rest/v1/calls**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: /Luna Trattoria/ }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/calls$/);
});

test("the first screen is one short page with one way in, and no prices", async ({ page }) => {
  await pretend(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("button")).toHaveCount(1);
  await expect(page.getByText(/\$\d|Price|How it works/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((problem) => `${problem.id}: ${problem.nodes[0].html.slice(0, 150)}`)).toEqual([]);
  await page.getByRole("link", { name: "Terms" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/terms/i);
});

test("someone who signed in never sees the first screen's button, until they sign out", async ({ page }) => {
  await signIn(page);
  await pretend(page);
  let seen = false;
  await page.exposeFunction("sawButton", () => { seen = true; });
  await page.addInitScript(() => new MutationObserver(() => {
    if (location.pathname === "/" && document.body?.innerText.includes("Continue with Google")) void (window as unknown as { sawButton: () => void }).sawButton();
  }).observe(document, { childList: true, subtree: true }));
  await page.goto("/");
  await expect(page.getByText("What call don't you want to make?")).toBeVisible();
  expect(seen).toBe(false);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) test(`everyone can use the app in ${colorScheme} colors`, async ({ page }) => {
  await signIn(page);
  await pretend(page);
  await page.emulateMedia({ colorScheme });
  for (const [path, shows] of [["/dashboard", "Hi Dana."], ["/help", "How it works"], ["/calls", "Your calls"], ["/chats/open?id=c1", "Book dinner"], ["/plan", "You have 10 minutes left"], ["/settings", "Colors"]]) {
    await page.goto(path);
    await expect(page.getByText(shows).first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((problem) => `${problem.id}: ${problem.nodes[0].html.slice(0, 150)}`), path).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
  }
});
