import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { pretend, signIn } from "./pretend";

test("one press puts what Relay booked in the calendar", async ({ page }) => {
  await signIn(page);
  await pretend(page);
  await page.goto("/calls/booked");
  await expect(page.getByText("Friday, December 25")).toBeVisible();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Add to my calendar" }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("relay-event.ics");
  expect(readFileSync(await file.path(), "utf8")).toContain("DTSTART:20261225T193000");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.goto("/calls/done"); // A practice call booked nothing.
  await expect(page.getByText("What happened")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add to my calendar" })).toHaveCount(0);
});
