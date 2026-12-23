// A number of the user's own for Relay's calls, paid monthly.
import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

const mine = { status: "active", phone_number: "+12125550199", ends_at: null, refunded: false };

test("a user chooses an area code and goes to pay", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { "rent-number": (body) => { sent.push(body); return body.action === "check" ? { open: true } : { url: "/calls" }; } });
  await page.goto("/plan");
  await page.getByLabel("Area code").fill("212");
  await page.getByRole("button", { name: "Get a number for $5 a month" }).click();
  await page.waitForURL("**/calls");
  expect(sent).toContainEqual({ action: "start", area: "212" });
});

test("it says coming soon while it's closed", async ({ page }) => {
  await signIn(page);
  await pretend(page, { "rent-number": () => ({ open: false }) });
  await page.goto("/plan");
  await expect(page.locator("#number").getByText("Coming soon.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Get a number/ })).toHaveCount(0);
});

test("a user sees their number, on the plan too, and can stop it", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { "rent-number": (body) => { sent.push(body); return { open: true }; } }, { relay_numbers: [mine] });
  await page.goto("/plan");
  await expect(page.getByText("(212) 555-0199")).toBeVisible();
  await page.getByRole("button", { name: "Stop at the end of the month" }).click();
  await expect.poll(() => sent).toContainEqual({ action: "stop", area: "" });
  await page.goto("/calls/planned");
  await expect(page.getByText("They see your Relay number, (212) 555-0199.")).toBeVisible();
});
