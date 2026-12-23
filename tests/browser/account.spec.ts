import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

test("nothing goes to the AI before the user agrees", async ({ page }) => {
  const profile = { user_id: "u1", full_name: "Dana", minutes: 10, plans: null, voice: null, agreed_at: null as string | null };
  await signIn(page);
  await pretend(page, { account: (body) => { expect(body.action).toBe("agree"); profile.agreed_at = "2026-12-23T00:00:00Z"; return { agreed: true }; } }, { profiles: [profile] });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  const agree = page.getByRole("button", { name: "Agree and continue" });
  await expect(agree).toBeDisabled();
  await page.getByRole("checkbox").check();
  await agree.click();
  await expect(page.getByText("What call don't you want to make?")).toBeVisible();
});

test("a user reports what Relay said", async ({ page }) => {
  const asked: unknown[] = [];
  await signIn(page);
  await pretend(page, { account: (body) => { asked.push(body); return { sent: true }; } });
  await page.goto("/calls/done");
  await page.getByRole("button", { name: "Report a problem" }).click();
  await page.getByLabel("What went wrong?").fill("It got the time wrong.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Thanks, we got your report.")).toBeVisible();
  expect(asked).toEqual([{ action: "report", words: "It got the time wrong.", callId: "done" }]);
});

test("a user deletes their account from Settings", async ({ page }) => {
  let deleted = 0;
  await page.goto("about:blank");
  await pretend(page, { account: (body) => { if (body.action === "delete") deleted++; return { deleted: true }; } });
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("link", { name: "Delete my account" }).click();
  const button = page.getByRole("button", { name: "Delete my account" });
  await expect(button).toBeDisabled();
  await page.getByLabel("Type delete to confirm").fill("Delete");
  await button.click();
  await expect(page.getByText("Your Relay account is deleted")).toBeVisible();
  expect(deleted).toBe(1);
});

test("a visitor can read how to delete an account", async ({ page }) => {
  await pretend(page);
  await page.goto("/delete-account");
  await expect(page.getByText("Sign in first")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete my account" })).toHaveCount(0);
});
