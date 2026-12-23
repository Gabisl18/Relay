// A call from the user's own phone: the phone dials, and Relay talks only after someone answers.
import { expect, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

test("calling from my phone needs the person's yes", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { talk: (body) => { sent.push(body); return { transcript: "", finished: false }; } });
  await page.goto("/calls/personal");
  await page.getByText("Other ways to call").click();
  const button = page.getByRole("button", { name: "Call from my phone" });
  await expect(button).toBeDisabled();
  await page.getByRole("checkbox").check();
  await button.click();
  await expect.poll(() => sent).toEqual([{ callId: "personal", action: "start", onPhone: true, personAgreed: true }]);
});

test("Relay talks only after they answered, and listens again if it's quiet", async ({ page }) => {
  const sent: unknown[] = [];
  await page.addInitScript(() => {
    const state = window as unknown as { spoken: string[]; listens: number };
    state.spoken = [];
    state.listens = 0;
    window.speechSynthesis.speak = (speech) => { state.spoken.push(speech.text); setTimeout(() => speech.onend?.(new Event("end") as SpeechSynthesisEvent), 20); };
    class Ears {
      onresult?: (event: unknown) => void; onerror?: (event: unknown) => void; onend?: () => void;
      start() {
        const turn = ++state.listens;
        setTimeout(() => {
          if (turn === 1) this.onerror?.({ error: "no-speech" });
          if (turn === 2) this.onresult?.({ results: [[{ transcript: "Yes, that's fine." }]] });
          if (turn <= 2) this.onend?.();
        }, 20);
      }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Ears, webkitSpeechRecognition: Ears });
  });
  await signIn(page);
  await pretend(page, { talk: (body) => { sent.push(body); return { transcript: "Relay: Hi.\nBusiness: Yes, that's fine.\nRelay: Great, thanks!", finished: false }; } });
  await page.goto("/calls/phone");
  await expect(page.getByRole("link", { name: "Call +13105550123" })).toHaveAttribute("href", "tel:+13105550123");
  expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual([]);
  await page.getByRole("button", { name: "They answered" }).click();
  await expect.poll(() => sent).toEqual([{ callId: "phone", action: "say", words: "Yes, that's fine." }]);
  await expect(page.getByText("Great, thanks!")).toBeVisible();
  const spoken = await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
  expect(spoken[0]).toContain("I'm an AI assistant");
});

test("nobody answered ends the call", async ({ page }) => {
  const sent: unknown[] = [];
  await signIn(page);
  await pretend(page, { talk: (body) => { sent.push(body); return { ended: true }; } });
  await page.goto("/calls/phone");
  await page.getByRole("button", { name: "Nobody answered" }).click();
  await expect.poll(() => sent).toEqual([{ callId: "phone", action: "end" }]);
});
