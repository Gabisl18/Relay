import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

const inTwoDays = () => { const day = new Date(Date.now() + 2 * 24 * 3600_000); return `${day.toLocaleDateString("en-CA")}T`; };

test("a call can wait for a time, from a Relay number", async ({ page }) => {
  const sent: any[] = [];
  await signIn(page);
  await pretend(page, { "schedule-call": (body) => { sent.push(body); return { ok: true }; } });
  await page.goto("/calls/planned");
  await page.getByRole("button", { name: "Schedule it for later" }).click();
  await expect(page.getByText("your phone and this page can be off")).toBeVisible();
  const time = `${inTwoDays()}13:30`;
  await page.getByLabel("Day and time, on your clock").fill(time);
  await page.getByRole("button", { name: "Schedule the call" }).click();
  await expect.poll(() => sent).toEqual([{ callId: "planned", action: "set", at: await page.evaluate((value) => new Date(value).toISOString(), time), way: "relay", personAgreed: false }]);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test.describe("in California", () => {
  test.use({ timezoneId: "America/New_York" });
  test("the card warns about a bad hour there", async ({ page }) => {
    await signIn(page);
    await pretend(page);
    await page.goto("/calls/planned"); // A California number.
    await page.getByRole("button", { name: "Schedule it for later" }).click();
    await page.getByLabel("Day and time, on your clock").fill(`${inTwoDays()}09:00`);
    await expect(page.getByText("It will be about 6:00 AM where this number is from.")).toBeVisible();
    await page.getByLabel("Day and time, on your clock").fill(`${inTwoDays()}12:00`);
    await expect(page.getByText("where this number is from")).toHaveCount(0);
  });
});

test("a friend's call needs the box first, and a scheduled call can be canceled", async ({ page }) => {
  const sent: any[] = [];
  await signIn(page);
  await pretend(page, { "schedule-call": (body) => { sent.push(body); return { ok: true }; } });
  await page.goto("/calls/personal");
  await page.getByRole("button", { name: "Schedule it for later" }).click();
  await page.getByLabel("Day and time, on your clock").fill(`${inTwoDays()}13:30`);
  await expect(page.getByRole("button", { name: "Schedule the call" })).toBeDisabled();
  await page.getByRole("checkbox").check();
  await expect(page.getByRole("button", { name: "Schedule the call" })).toBeEnabled();
  await page.goto("/calls/later");
  await expect(page.getByText(/Relay will call Dr\. Kim on .*Jan/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Schedule it for later" })).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel this time" }).click();
  await expect.poll(() => sent).toEqual([{ callId: "later", action: "cancel" }]);
  await page.goto("/calls/missed");
  await expect(page.getByText("didn't start at its time")).toBeVisible();
});

test.describe("on a phone with the app", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 17; Pixel) Chrome/140 Mobile", viewport: { width: 390, height: 800 } });
  test("the phone makes the call, and the page helps when the app didn't open", async ({ page, context }) => {
    const sent: any[] = [];
    await signIn(page);
    await pretend(page, { "schedule-call": (body) => { sent.push(body); return { appKey: "a1" }; } });
    await page.goto("/calls/planned?app=1");
    await page.getByRole("button", { name: "Schedule it for later" }).click();
    await page.getByLabel("Day and time, on your clock").fill(`${inTwoDays()}13:30`);
    await page.getByRole("button", { name: "Schedule the call" }).click();
    await expect.poll(() => sent.map((body) => body.way)).toEqual(["phone"]);
    const tab = await context.newPage(); // The first one is busy opening the app.
    await signIn(tab);
    await tab.addInitScript(() => sessionStorage.setItem("relay-call-later", "a1"));
    await pretend(tab);
    await tab.goto("/calls/later?app=0");
    await expect(tab.getByRole("link", { name: "Open Relay Phone" })).toHaveAttribute("href", /S\.key=a1;S\.later=1;/);
  });
});
