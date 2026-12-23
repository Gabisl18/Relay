// On a wide screen the plan is next to the chat, and the list of calls is next to the open call. On a phone each has the whole screen.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { calls, pretend, signIn } from "./pretend";

const box = async (item: import("@playwright/test").Locator) => (await item.boundingBox())!;

test("the plan is next to the chat, all of it in view", async ({ page }) => {
  await signIn(page);
  await pretend(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/chats/c1");
  const call = page.getByRole("button", { name: "Call now" });
  await expect(call).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Practice first" })).toBeInViewport({ ratio: 1 });
  const message = await box(page.getByLabel("Message"));
  expect((await box(call)).x).toBeGreaterThan(message.x + message.width); // Nothing lies over the chat.
  await expect(page.getByText("Check the plan, then choose a button to start.")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await call.scrollIntoViewIfNeeded();
  expect((await box(call)).x).toBeLessThan(80); // Back in the chat.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const [where, path] of [["chat", "/chats/c1"], ["call", "/calls/personal"]]) for (const width of [1366, 375])
  test(`everything folded away on a plan opens and can be read, in a ${where}, ${width} wide`, async ({ page }) => {
    await signIn(page);
    await pretend(page);
    await page.setViewportSize({ width, height: 800 });
    await page.goto(path);
    await page.getByText("See what's allowed on this call").click();
    await expect(page.getByText("Off on every call")).toBeVisible();
    await expect(page.getByText("This isn't legal advice.")).toBeVisible();
    await page.getByText("Everything Relay will be told").click();
    await page.getByText("Other ways to call").click();
    await page.getByRole("button", { name: "Practice first" }).click();
    await expect(page.getByRole("button", { name: "Run a practice call" })).toBeVisible();
    await expect(page.getByText("may send the sound to Google or Microsoft").first()).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => `${id} ${nodes[0].html.slice(0, 120)}`)).toEqual([]);
    await page.getByRole("button", { name: "Schedule it for later" }).click();
    await expect(page.getByLabel("Day and time, on your clock")).toBeVisible();
    await expect(page.getByRole("button", { name: "Run a practice call" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

test("a practice call starts from the plan, and is never a real one", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { "place-call": (body) => { sent.push(body); return { ok: true }; } });
  await page.goto("/chats/c1");
  await page.getByRole("button", { name: "Practice first" }).click();
  expect(sent).toEqual([]); // It only opens the choices.
  await page.getByRole("button", { name: "Run a practice call" }).click();
  await expect.poll(() => sent).toEqual([{ callId: "planned", mode: "practice", personAgreed: false }]);
});

test("the list stays next to an open call, and follows it", async ({ page }) => {
  const going = { ...calls[0], call_id: "going", business_name: "Dr. Kim", status: "calling" as const, mode: "real" as const, phone_call_id: "CA1" };
  await signIn(page);
  await pretend(page, { "check-call": () => { Object.assign(going, { status: "completed", outcome: "done", summary: "Booked." }); return {}; } }, { calls: [going, calls[2]] });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/calls");
  await page.getByRole("link", { name: /Dr\. Kim/ }).click();
  const open = page.getByRole("region", { name: "Your calls" }).getByRole("link", { name: /Dr\. Kim/ });
  await expect(open).toHaveAttribute("aria-current", "page");
  await expect(open).toContainText("On the call");
  await expect(page.getByText("What happened")).toBeVisible({ timeout: 10_000 });
  await expect(open).toContainText("Done");
  await page.getByRole("region", { name: "Your calls" }).getByRole("link", { name: /Luna Trattoria/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Luna Trattoria" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(open).toBeHidden();
  await page.getByRole("link", { name: "← All calls" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your calls" })).toBeVisible();
});
