import { expect, test } from "@playwright/test";
import { calls, pretend, signIn } from "./pretend";

for (const [from, button] of [["failed", "Try again"], ["done", "Plan the real call"], ["booked", "Call again"]]) test(`"${button}" makes a new plan and calls nobody`, async ({ page }) => {
  const sent: string[] = [];
  await signIn(page);
  await pretend(page, { "repeat-call": (body) => { sent.push(`plan ${body.callId}`); return { callId: "planned" }; }, "place-call": () => { sent.push("call"); return {}; } });
  await page.goto(`/calls/${from}`);
  await page.getByRole("button", { name: button }).click();
  await expect(page).toHaveURL(/\/calls\/planned$/);
  await expect(page.getByText("Relay's first words")).toBeVisible();
  expect(sent).toEqual([`plan ${from}`]);
});

test("a notice says that a call ended while the user was somewhere else", async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    class Pretend { static permission = "default"; static requestPermission = async () => (Pretend.permission = "granted"); constructor(title: string, more: { body: string }) { seen.push(`${title}. ${more.body}`); } close() {} }
    Object.assign(window, { Notification: Pretend, seen });
  });
  await signIn(page);
  const live = { ...calls[0], call_id: "going", status: "calling", mode: "real", phone_call_id: "CA1" };
  const data = { calls: [live] };
  await pretend(page, { "check-call": () => { Object.assign(live, { status: "completed", outcome: "done", summary: "Booked." }); return {}; } }, data);
  await page.goto("/calls/going");
  await page.getByRole("button", { name: "Tell me when it ends" }).click();
  await expect(page.getByText("We'll tell you when it ends")).toBeVisible();
  await page.evaluate(() => Object.defineProperty(document, "hidden", { value: true, configurable: true }));
  await expect(page.getByText("What happened")).toBeVisible({ timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(["Your call ended. See what happened."]);
});

test("a wrong address gets a page with a way back", async ({ page }) => {
  await pretend(page);
  const response = await page.goto("/nothing-here");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Go to Relay" })).toBeVisible();
});

test("no other site can show Relay inside its own page, and phones can keep it on their home screen", async ({ request }) => {
  const home = await request.get("/");
  expect(home.headers()["x-frame-options"]).toBe("DENY");
  expect(await home.text()).toContain("opengraph-image");
  const { icons, start_url } = await (await request.get("/manifest.webmanifest")).json();
  expect(start_url).toBe("/dashboard");
  for (const { src } of icons) expect((await request.get(src)).status()).toBe(200);
});

test("the reason a call couldn't start appears once", async ({ page }) => {
  const reason = "This number isn't verified there yet, so trying again won't help. No minutes were used.";
  const plan = { ...calls[0], call_id: "unverified" };
  await signIn(page);
  await pretend(page, {}, { calls: [plan] });
  await page.route("**/functions/v1/place-call", async (route) => {
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    Object.assign(plan, { status: "failed", mode: "practice", error: reason });
    return route.fulfill({ status: 502, headers, json: { error: reason } });
  });
  await page.goto("/calls/unverified");
  await page.getByRole("button", { name: "Practice first" }).click();
  await page.getByRole("button", { name: "Run a practice call" }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByText(reason)).toHaveCount(1);
});
