// The chat shows what Relay knows, offers short answers, and a real personal call needs the person's yes.
import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

test("a short answer is sent with one tap", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { chat: (body) => { sent.push(body); return { chatId: "c2" }; } });
  await page.goto("/chats/c2");
  await expect(page.getByLabel("What Relay knows so far")).toContainText("Sales or advertising");
  await expect(page.getByLabel("What Relay knows so far")).toContainText("practice only");
  await page.getByRole("button", { name: "Next week" }).click();
  await expect.poll(() => sent).toEqual([{ chatId: "c2", message: "Next week" }]);
});

test("a real personal call waits for the person's yes", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { "place-call": (body) => { sent.push(body); return { ok: true }; } });
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/calls/personal");
  const real = page.getByRole("button", { name: "Call from Relay's number" });
  await expect(real).toBeDisabled();
  await expect(real).toContainText("Check the box above first.");
  await page.getByRole("checkbox").check();
  await real.click();
  await expect.poll(() => sent).toEqual([{ callId: "personal", mode: "real", personAgreed: true }]);
});
