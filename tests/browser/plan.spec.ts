// Minutes and Relay Plus.
import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

const me = (minutes: number, plans: object | null = null) => ({ profiles: [{ user_id: "u1", full_name: "Dana", minutes, plans, voice: null, agreed_at: "2026-12-23T00:00:00Z" }] });
const plan = { minutes: 80, carried: 12, period_end: "2099-01-22T15:00:00Z", cancels: false, ended: false };

test("a user sees their minutes and goes to pay for Relay Plus, also from the old address", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { "monthly-plan": (body) => { sent.push(body); return body.action === "check" ? { open: true } : { url: "/calls" }; } });
  await page.goto("/credits");
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole("heading", { name: "You have 10 minutes left" })).toBeVisible();
  await page.getByRole("button", { name: "Get Relay Plus" }).click();
  await page.waitForURL("**/calls");
  expect(sent).toContainEqual({ action: "start" });
});

test("Relay Plus says coming soon while it's closed", async ({ page }) => {
  await signIn(page);
  await pretend(page, { "monthly-plan": () => ({ open: false }), "rent-number": () => ({ open: true }) });
  await page.goto("/plan");
  await expect(page.getByText("Coming soon.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Get Relay Plus" })).toHaveCount(0);
});

test("a member sees both months' minutes and can cancel", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { "monthly-plan": (body) => { sent.push(body); return { open: true }; } }, me(6, plan));
  await page.goto("/plan");
  await expect(page.getByRole("heading", { name: "You have 98 minutes left" })).toBeVisible();
  await expect(page.getByText("80 minutes left from this month, and 12 from last month, which are used first. You also have 6 minutes that don't expire.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel my plan" }).click();
  await expect.poll(() => sent).toContainEqual({ action: "stop" });
});

test("without minutes, a real call waits but practice is still free", async ({ page }) => {
  await signIn(page);
  await pretend(page, {}, me(0, { ...plan, cancels: true, period_end: "2020-01-22T15:00:00Z" })); // The canceled plan's month is over.
  await page.goto("/calls/planned");
  await expect(page.getByRole("button", { name: "Call now" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Get more minutes" })).toHaveAttribute("href", "/plan");
  await page.getByRole("button", { name: "Practice first" }).click();
  await expect(page.getByRole("button", { name: /Run a practice call/ })).toBeEnabled();
});

test("a finished call says what it used", async ({ page }) => {
  await signIn(page);
  await pretend(page);
  await page.goto("/calls/booked");
  await expect(page.getByText("This call used 3 minutes. You have 10 left.")).toBeVisible();
});

test("your own voice says what is missing", async ({ page }) => {
  await signIn(page);
  let needsKey = true;
  await pretend(page, { "own-voice": () => ({ open: false, made: false, needsKey }) });
  await page.goto("/voice");
  const box = page.getByRole("region", { name: "Your own voice" });
  await expect(box).toContainText("It needs an ElevenLabs key");
  needsKey = false;
  await page.reload();
  await expect(box).toContainText("Coming soon.");
});
