import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

for (const [width, height] of [[1920, 940], [1366, 768], [390, 844], [375, 667]]) test(`a visitor sees what Relay does and how to start, on a screen of ${width} by ${height}`, async ({ page }) => {
  await pretend(page);
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Continue with Google" }).first()).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("Your first 3 calls are free.")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("what a visitor types waits in the message box after signing in, and nothing is sent", async ({ page }) => {
  const sent: unknown[] = [];
  await pretend(page, { chat: (body) => { sent.push(body); return { chatId: "c2" }; } });
  await page.route("**/auth/v1/authorize**", (route) => route.fulfill({ contentType: "text/html", body: "Google" }));
  await page.goto("/");
  await page.getByRole("button", { name: "Question a bill" }).click();
  await page.getByLabel("What call don't you want to make?").press("Enter");
  await page.waitForURL("**/auth/v1/authorize**");
  expect(page.url()).not.toContain("bill"); // The words don't go along.
  await page.goto("/privacy");
  await signIn(page);
  await page.goto("/dashboard");
  await expect(page.getByLabel("Message")).toHaveValue("Ask my internet company why this month's bill is higher.");
  expect(sent).toEqual([]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Reserve a table" })).toBeVisible();
  await expect(page.getByLabel("Message")).toHaveValue(""); // Only once.
});
