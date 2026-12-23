// Takes the pictures in docs/user-guide.md, with made-up calls. Run it with: PICTURES=1 npx playwright test pictures
import { test } from "@playwright/test";
import { calls, pretend, signIn } from "./pretend";

test.skip(!process.env.PICTURES, "Only when asked for.");
const said = (words: string[], call_id: string) => words.map((body, index) => ({ message_id: index + 1, sender: index % 2 ? "relay" : "user", body, call_id: index === words.length - 1 ? call_id : null })).reverse();
const talk = ["Can you book dinner at Luna Trattoria? Their number is (310) 555-0123.", "Happy to. What day and time would you like, and for how many people?", "Friday at 7 for 4 people. 6:30 or 7:30 also work.", "Check the plan, then choose a button to start."];
const task = "Book a table for 4 this Friday at 7pm for Dana. 6:30 or 7:30 also work.";
const plan = { ...calls[0], task };
const result = { ...calls[2], call_id: "result", mode: "real" as const, task, summary: "The restaurant was full at 7:00, so Relay booked a table for 4 on Friday at 7:30pm.", details: ["Friday at 7:30pm", "4 people", "Confirmation number L204"], next_steps: ["Tell your group the table is at 7:30, not 7:00."] };

for (const [name, path, data] of [
  ["first-page", "/dashboard", {}], ["chat-plan", "/chats/c1", { calls: [plan], messages: said(talk, "planned") }], ["chat-result", "/chats/c1", { calls: [result], messages: said(talk, "result") }],
] as const) test(name, async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 780 });
  await signIn(page);
  await pretend(page, {}, data as never);
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `docs/images/${name}.png` });
});
