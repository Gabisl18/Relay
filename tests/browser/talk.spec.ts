// Talking to Relay instead of typing, with a pretend microphone and voice in the browser.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { pretend, signIn } from "./pretend";

type Test = Window & { said: string[]; listening: number; hear: (words: string) => void; finishSpeaking: () => void };

async function withVoice(page: Page) {
  await page.addInitScript(() => {
    const page = window as unknown as Test;
    Object.assign(page, { said: [], listening: 0 });
    let ear: Record<string, (event?: unknown) => void> | undefined;
    class Listening {
      start() { ear = this as never; page.listening++; setTimeout(() => ear?.onstart?.()); }
      stop() { page.listening--; ear = undefined; setTimeout(() => (this as never as { onend: () => void }).onend()); }
      abort() { if (ear === (this as never)) { page.listening--; ear = undefined; } }
    }
    page.hear = (words) => ear!.onresult({ results: [[{ transcript: words }]] });
    let done: (() => void) | undefined;
    page.finishSpeaking = () => done?.();
    class Utterance { onend?: () => void; constructor(public text: string) {} }
    const speechSynthesis = { getVoices: () => [], cancel: () => { done = undefined; }, speak: (words: Utterance) => { page.said.push(words.text); done = () => words.onend?.(); } };
    Object.defineProperty(window, "speechSynthesis", { value: speechSynthesis });
    Object.assign(window, { SpeechRecognition: Listening, webkitSpeechRecognition: Listening, SpeechSynthesisUtterance: Utterance });
  });
}
const hear = (page: Page, words: string) => page.evaluate((words) => (window as unknown as Test).hear(words), words);
const said = (page: Page) => page.evaluate(() => (window as unknown as Test).said);
const listening = (page: Page) => page.evaluate(() => (window as unknown as Test).listening);
const finishSpeaking = (page: Page) => page.evaluate(() => (window as unknown as Test).finishSpeaking());

test("a whole chat works by talking: a silence sends it, Relay answers out loud and listens again", async ({ page }) => {
  const sent: unknown[] = [];
  await withVoice(page);
  await signIn(page);
  await pretend(page, { chat: (body) => { sent.push(body); return { chatId: "c2" }; } });
  await page.goto("/dashboard");
  expect(await listening(page)).toBe(0); // Never before a press.
  await page.getByRole("button", { name: "Talk instead of typing" }).click();
  await expect(page.getByText("Relay is listening…")).toBeVisible();
  await expect(page.getByText("may send the sound to its maker")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
  const screen = page.getByRole("dialog", { name: "Talking with Relay" });
  await expect(screen).toContainText("Who should Relay call");
  await hear(page, "Find me cafés");
  await expect(screen).toContainText("Find me cafés"); // The words appear while they are heard.
  await page.waitForTimeout(900); // Stopping to think doesn't send it.
  await hear(page, "Find me cafés for a tasting");
  expect(sent).toEqual([]);
  await expect.poll(() => sent, { timeout: 4000 }).toEqual([{ message: "Find me cafés for a tasting" }]);

  await expect(page).toHaveURL(/\/chats\/c2$/);
  await expect(page.getByText("Relay is talking…")).toBeVisible();
  await expect(screen).toContainText("When would you like to meet them?");
  expect(await said(page)).toEqual(["When would you like to meet them?"]);
  expect(await listening(page)).toBe(0); // It doesn't hear itself.
  await finishSpeaking(page);
  await expect(page.getByText("Relay is listening…")).toBeVisible();
  await hear(page, "Next week");
  await expect.poll(() => sent.length, { timeout: 4000 }).toBe(2);
  expect(sent[1]).toEqual({ chatId: "c2", message: "Next week" });
  await expect(page.getByText("Relay is talking…")).toBeVisible();
  await page.getByRole("button", { name: "Stop talking" }).click();
  await expect(page.getByText("Relay is talking…")).toHaveCount(0);
  expect(await listening(page)).toBe(0);
});

test("a plan is read out loud, and nothing starts without a press", async ({ page }) => {
  const placed: unknown[] = [];
  await withVoice(page);
  await signIn(page);
  await pretend(page, { chat: () => ({ chatId: "c1" }), "place-call": (body) => { placed.push(body); return { ok: true }; } });
  await page.goto("/chats/c1");
  await page.getByRole("button", { name: "Talk instead of typing" }).click();
  await hear(page, "Call them now");
  await expect.poll(() => said(page), { timeout: 5000 }).toEqual(["Here's the plan for Luna Trattoria. Book a table for 4 this Friday at 7pm. Check it on the screen, then choose a button to start."]);
  await expect(page.getByRole("dialog")).toHaveCount(0); // The plan isn't covered while it's read.
  await expect(page.getByText("Relay is talking…")).toBeVisible();
  await expect(page.getByRole("button", { name: "Call now" })).toBeInViewport({ ratio: 1 });
  await finishSpeaking(page);
  await expect(page.getByRole("button", { name: "Talk instead of typing" })).toBeVisible(); // It stops listening here.
  expect(await listening(page)).toBe(0);
  expect(placed).toEqual([]);
});

test("typing stays silent, and stops the microphone", async ({ page }) => {
  await withVoice(page);
  await signIn(page);
  await pretend(page, { chat: () => ({ chatId: "c2" }) });
  await page.goto("/chats/c2");
  await page.getByRole("button", { name: "Talk instead of typing" }).click();
  await expect.poll(() => listening(page)).toBe(1);
  await hear(page, "Next");
  await page.getByRole("button", { name: "Type instead" }).click();
  await expect(page.getByLabel("Message")).toBeFocused();
  await expect(page.getByLabel("Message")).toHaveValue("Next"); // What was said stays.
  await page.getByLabel("Message").fill("Next week");
  await expect(page.getByRole("button", { name: "Talk instead of typing" })).toBeVisible();
  expect(await listening(page)).toBe(0);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByLabel("Message")).toHaveValue("");
  await page.waitForTimeout(500);
  expect(await said(page)).toEqual([]);
});

test("a browser that can't listen shows no microphone", async ({ page }) => {
  await page.addInitScript(() => { for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) delete (window as unknown as Record<string, unknown>)[name]; });
  await signIn(page);
  await pretend(page);
  await page.goto("/chats/c2");
  await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Talk instead of typing" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Choose from my contacts" })).toHaveCount(0); // Only in the apps.
});

for (const [width, height] of [[1366, 768], [375, 667]]) test(`the talking screen fits ${width} by ${height}, and Escape or a press beside it stops the microphone`, async ({ page }) => {
  await withVoice(page);
  await signIn(page);
  await pretend(page);
  await page.setViewportSize({ width, height });
  await page.goto("/chats/c2");
  const talk = page.getByRole("button", { name: "Talk instead of typing" });
  await talk.click();
  const screen = page.getByRole("dialog", { name: "Talking with Relay" });
  await expect(screen).toContainText("When would you like to meet them?"); // What Relay wants to know.
  await hear(page, "Any day next week works for me, but I'd rather not have it before ten in the morning, and please ask them whether we could bring two more people along, because my sister and her friend may want to join us too");
  for (const name of ["Stop talking", "Type instead"]) await expect(screen.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  expect(await screen.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(screen).toHaveCount(0);
  expect(await listening(page)).toBe(0);
  if (width < 1024) return;
  await talk.click();
  await expect.poll(() => listening(page)).toBe(1);
  await page.mouse.click(100, 400); // The menu, which stays in sight.
  await expect(screen).toHaveCount(0);
  expect(await listening(page)).toBe(0);
});
