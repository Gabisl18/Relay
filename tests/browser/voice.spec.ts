import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

// A pretend Phonon: half a second of a quiet tone for each request. The real one is a large download.
const PROGRAM = `export const PhononTTS = { load: async ({ model, onProgress }) => {
  onProgress({ file: model.weights.q8, loaded: 1, total: 2 });
  window.asked = [];
  return { sampleRate: 24000, async *stream(words, { voice }) { window.asked.push([voice, words]); for (let i = 0; i < 6; i++) yield new Float32Array(1920).fill(0.01); } };
} };`;

test("a chosen voice is saved, downloaded, and then speaks on a practice call", async ({ page }) => {
  const sent: unknown[] = [];
  const profile = { user_id: "u1", full_name: "Dana", minutes: 10, plans: null, voice: null as string | null, agreed_at: "2026-12-23T00:00:00Z" };
  await page.route("**/phonon/index.js", (route) => route.fulfill({ contentType: "text/javascript", body: PROGRAM }));
  await pretend(page, {
    "choose-voice": (body) => { sent.push(body); profile.voice = body.voice as string; return { voice: body.voice }; },
    talk: () => ({ transcript: "Relay: Hi.\nBusiness: (not saved)\nRelay: Is it OK if I take written notes?", words: "I'm calling for Dana. Is it OK if I take written notes?", finished: false }),
  }, { profiles: [profile] });
  await signIn(page);
  await page.goto("/voice");
  await page.getByRole("button", { name: "Use this voice: Easton" }).click();
  await expect(page.getByRole("status")).toContainText("Easton is ready");
  await expect(page.getByText("Relay's voice now")).toBeVisible();
  expect(sent).toEqual([{ voice: "Easton" }]);

  await page.goto("/calls/talking");
  await page.getByLabel("What the other person says").fill("Who is this?");
  await page.getByRole("button", { name: "Say it" }).click();
  // Relay's reaction is said and shown, though the saved transcript leaves it out.
  await expect(page.getByText("I'm calling for Dana. Is it OK")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { asked: unknown }).asked)).toEqual([["Easton", "I'm calling for Dana. Is it OK if I take written notes?"]]);
});

test("a voice that can't be saved says so", async ({ page }) => {
  await pretend(page);
  await signIn(page);
  await page.goto("/voice");
  await page.getByRole("button", { name: "Use this voice: Zoey" }).click();
  await expect(page.getByText("Not in this test.")).toBeVisible();
  await expect(page.getByText("Relay's voice now")).toHaveCount(1); // Still the usual one.
});
