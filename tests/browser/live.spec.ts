// The live voice in a practice call, with a pretend Google and the browser's pretend microphone.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { calls, pretend, signIn } from "./pretend";

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] } });

const opening = "Relay: Hi, I'm an AI assistant calling on behalf of Dana. Is it OK if I take written notes on this call?";
type Google = { got: any[]; say: (heard: string, words: string, seconds?: number) => void; close: () => void };

async function practice(page: Page, mayGoLive = true) {
  const asked: any[] = [];
  const google: Google = { got: [], say: () => {}, close: () => {} };
  const call = calls.find((item) => item.call_id === "live")!;
  Object.assign(call, { status: "planned", mode: null, transcript: null });
  await signIn(page);
  await page.addInitScript(() => {
    class Listening { onend?: () => void; start() {} abort() { this.onend?.(); } }
    Object.assign(window, { SpeechRecognition: Listening, webkitSpeechRecognition: Listening });
  });
  await page.routeWebSocket(/generativelanguage/, (socket) => {
    const send = (serverContent: object) => socket.send(JSON.stringify({ serverContent }));
    google.say = (heard, words, seconds = 0.3) => {
      if (heard) send({ inputTranscription: { text: heard } });
      send({ modelTurn: { parts: [{ inlineData: { data: Buffer.alloc(48_000 * seconds, 3).toString("base64") } }] }, outputTranscription: { text: words } });
      send({ turnComplete: true });
    };
    google.close = () => void socket.close({ code: 1011 });
    socket.onMessage((data) => {
      const message = JSON.parse(String(data));
      if (message.setup) return socket.send(JSON.stringify({ setupComplete: {} }));
      google.got.push(message);
    });
  });
  await pretend(page, { talk: (body) => {
    asked.push(body);
    if (body.action === "start") { Object.assign(call, { status: "calling", mode: "practice", transcript: opening }); return { transcript: opening, finished: false, mayGoLive }; }
    if (body.action === "live") return { token: "one-call" };
    if (body.action === "lines") return { finished: JSON.stringify(body.lines).includes("no notes") };
    if (body.action === "end") { Object.assign(call, { status: "completed", summary: "Practice is over." }); return { ended: true }; }
    return asked.filter(({ action }) => action === "say").length === 1 && body.live
      ? { transcript: `${opening}\nBusiness: ${body.words}`, words: "", finished: false }
      : { transcript: `${opening}\nBusiness: Yes\nRelay: Usual voice.`, words: "Usual voice.", finished: false };
  } });
  await page.goto("/calls/live");
  await page.getByRole("button", { name: "Practice first" }).click();
  await page.getByRole("button", { name: "Talk to Relay yourself" }).click();
  await expect(page.getByLabel("What the other person says")).toBeVisible();
  return { asked, google, choice: page.getByRole("checkbox", { name: "Try the live voice" }) };
}
async function goLive(page: Page, { google, choice }: Awaited<ReturnType<typeof practice>>) {
  await choice.click();
  await expect(choice).toBeEnabled({ timeout: 10_000 });
  await expect(choice).toBeChecked();
  expect(google.got).toEqual([]); // Nothing is sent before the yes.
  await page.getByLabel("What the other person says").fill("Yes, sure");
  await page.getByRole("button", { name: "Say it" }).click();
  await expect(page.getByText("You're talking with the live voice.")).toBeVisible();
}

test("after a yes, the live voice talks, and the call ends after its goodbye", async ({ page }) => {
  const started = await practice(page);
  await goLive(page, started);
  const { google, asked } = started;
  await expect.poll(() => google.got.filter((message) => message.realtimeInput).length).toBeGreaterThan(5);
  expect(google.got[0].clientContent.turns[0].parts[0].text).toContain('They answered: "Yes, sure"');
  expect(google.got.find((message) => message.realtimeInput).realtimeInput.audio.mimeType).toBe("audio/pcm;rate=16000");
  google.say("", "Do you have a table at seven?");
  await expect(page.getByText("Do you have a table at seven?")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.waitForTimeout(1_200);
  google.say("Yes, seven works.", "Wonderful. Goodbye.");
  await expect(page.getByText("Practice is over.")).toBeVisible({ timeout: 8_000 });
  expect(asked.filter(({ action }) => action === "lines").flatMap(({ lines }) => lines.map((line: any) => line.words))).toEqual(["Do you have a table at seven?", "Yes, seven works.", "Wonderful. Goodbye."]);
});

test("when the live voice breaks, the usual voice answers the last words", async ({ page }) => {
  const started = await practice(page);
  await goLive(page, started);
  started.google.close();
  await expect(page.getByText("Usual voice.")).toBeVisible();
  await expect(page.getByLabel("What the other person says")).toBeEnabled();
  await expect(page.getByText("The live voice stopped, so the usual voice goes on.")).toBeVisible(); // Still, after Relay talked.
  expect(started.asked.filter(({ action }) => action === "say").at(-1)).toMatchObject({ words: "Yes, sure", live: true });
});

test("other accounts don't see the choice", async ({ page }) => {
  const { choice } = await practice(page, false);
  await expect(choice).toHaveCount(0);
});
