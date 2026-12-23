// The choice to interrupt Relay by talking (lib/interrupt.ts), with the browser's pretend microphone.
import { expect, test, type Page } from "@playwright/test";
import { calls, pretend, signIn } from "./pretend";

/** A sound file of silence, for Relay's words. */
function silence(seconds: number): string {
  const samples = 24_000 * seconds;
  const file = Buffer.alloc(44 + samples * 2);
  file.write("RIFF", 0); file.writeUInt32LE(36 + samples * 2, 4); file.write("WAVEfmt ", 8); file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22); file.writeUInt32LE(24_000, 24); file.writeUInt32LE(48_000, 28);
  file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34); file.write("data", 36); file.writeUInt32LE(samples * 2, 40);
  return file.toString("base64");
}

async function relayTalks(page: Page, interrupting: boolean) {
  const said = calls.find((call) => call.call_id === "talking")!.transcript;
  await signIn(page);
  await page.addInitScript(() => {
    class Listening { onend?: () => void; start() {} abort() { this.onend?.(); } }
    Object.assign(window, { SpeechRecognition: Listening, webkitSpeechRecognition: Listening });
  });
  await pretend(page, {
    talk: () => ({ transcript: `${said}\nBusiness: Yes.\nRelay: Do you have a table on Friday at seven?`, finished: false }),
    speak: () => ({ audio: silence(6) }),
  });
  await page.goto("/calls/talking");
  const choice = page.getByRole("checkbox", { name: "Let me interrupt" });
  if (interrupting) { await choice.click(); await expect(choice).toBeEnabled({ timeout: 15_000 }); await expect(choice).toBeChecked(); }
  await page.getByLabel("What the other person says").fill("Yes.");
  await page.getByRole("button", { name: "Say it" }).click();
  await expect(page.getByText("Relay is talking…")).toBeVisible();
  return Date.now();
}

// The browser's pretend microphone beeps. To test with a voice, set RELAY_SPEECH_FILE to a .wav file of someone talking.
const speech = process.env.RELAY_SPEECH_FILE;
test.use({ launchOptions: { args: [
  "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", ...(speech ? [`--use-file-for-fake-audio-capture=${speech}`] : []),
] } });

test("talking stops Relay, and beeps don't", async ({ page }) => {
  const start = await relayTalks(page, true);
  if (speech) {
    await expect(page.getByText("Relay is listening.")).toBeVisible({ timeout: 4500 });
    console.log("Relay stopped after", Date.now() - start, "ms");
  } else {
    await page.waitForTimeout(4000);
    await expect(page.getByText("Relay is talking…")).toBeVisible();
    await expect(page.getByText("Relay is listening.")).toBeVisible({ timeout: 5000 }); // Its turn ends by itself.
  }
});

test("nothing stops Relay when interrupting is off", async ({ page }) => {
  await relayTalks(page, false);
  await page.waitForTimeout(4000);
  await expect(page.getByText("Relay is talking…")).toBeVisible();
});

test("a blocked microphone is explained, and the choice goes off", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
    Object.assign(window, { SpeechRecognition: class {} });
  });
  await signIn(page);
  await pretend(page);
  await page.goto("/calls/talking");
  await page.getByRole("checkbox", { name: "Let me interrupt" }).click();
  await expect(page.getByText("Interrupting needs your microphone.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Let me interrupt" })).not.toBeChecked();
});
