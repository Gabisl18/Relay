// On a phone with the Relay Phone app, one press hands the call to the app.
import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

test.use({ userAgent: "Mozilla/5.0 (Linux; Android 17; Pixel) Chrome/140 Mobile", viewport: { width: 390, height: 800 } });

test("one press starts the call for the app", async ({ page, context }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { talk: (body) => { sent.push(body); return { transcript: "", finished: false, appKey: "a1" }; } });
  await page.goto("/calls/planned?app=1");
  await expect(page.getByRole("button", { name: "Call from my phone" })).toHaveCount(0);
  await page.getByRole("button", { name: "Call Luna Trattoria now" }).click();
  await expect.poll(() => sent).toEqual([{ callId: "planned", action: "start", onPhone: true, personAgreed: false }]);
  // The browser remembers the app without ?app=1. A new tab, because the first one is busy opening the app.
  const tab = await context.newPage();
  await signIn(tab);
  await pretend(tab);
  await tab.goto("/calls/planned");
  await expect(tab.getByText("from your own number")).toBeVisible();
});

test("the page follows the app's call, and can return the credit", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await page.addInitScript(() => sessionStorage.setItem("relay-call-phone", "a1"));
  await pretend(page, { talk: (body) => { sent.push(body); return { ended: true }; } });
  await page.goto("/calls/phone?app=1");
  await expect(page.getByText("Relay Phone is calling Luna Trattoria from your number.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Relay Phone" })).toHaveAttribute("href",
    "intent://call/phone#Intent;scheme=relay;package=com.relay.phone;S.key=a1;S.browser_fallback_url=http%3A%2F%2Flocalhost%3A3210%2Fcalls%2Fphone%3Fapp%3D0;end");
  await page.getByRole("button", { name: "The call didn't happen" }).click();
  await expect.poll(() => sent).toEqual([{ callId: "phone", action: "end" }]);
});

test("an app that didn't open once isn't forgotten, unless the user says it's gone", async ({ page }) => {
  await signIn(page);
  await pretend(page);
  await page.goto("/calls/planned?app=1");
  await page.evaluate(() => sessionStorage.setItem("relay-call-phone", "a1"));
  await page.goto("/calls/phone?app=0");
  await expect(page.getByText("Relay Phone didn't open")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Relay Phone" })).toBeVisible();
  await page.goto("/calls/planned");
  await expect(page.getByText("from your own number")).toBeVisible();
  await page.goto("/calls/phone?app=0");
  await page.getByRole("button", { name: "I don't have the app" }).click();
  await expect(page.getByRole("link", { name: "Call +13105550123" })).toBeVisible();
});

test("an Android phone can always choose the app, even in a browser that doesn't know about it", async ({ page }) => {
  const sent: { onPhone?: boolean }[] = [];
  await signIn(page);
  await pretend(page, { talk: (body) => { sent.push(body); return { transcript: "", finished: false, appKey: "a1" }; } });
  await page.goto("/calls/planned");
  await page.getByText("Other ways to call").click();
  await page.getByRole("button", { name: "Call with the Relay Phone app" }).click();
  await expect.poll(() => sent.map((body) => body.onPhone)).toEqual([true]);
});
