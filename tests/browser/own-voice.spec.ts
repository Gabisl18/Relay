import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { pretend, signIn } from "./pretend";

const TEXT = ["This is my own voice, and I let Relay make a copy of it for my calls. Today's words are amber, harbor, tiger, window, garden.", "Hi, how are you?"];
const profile = () => ({ user_id: "u1", full_name: "Dana", minutes: 10, plans: null, voice: null as string | null, agreed_at: "2026-12-23T00:00:00Z" });

/** A pretend microphone. `released` says that it was turned off again. */
const microphone = (page: Page, allowed = true) => page.addInitScript((ok) => {
  Object.assign(window, { released: 0 });
  const track = { stop: () => { (window as unknown as { released: number }).released++; } };
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => { if (!ok) throw new DOMException("no", "NotAllowedError"); return { getTracks: () => [track] }; } } });
  class Recorder {
    state = "inactive"; mimeType = "audio/webm;codecs=opus"; ondataavailable?: (event: { data: Blob }) => void; onstop?: () => void;
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; setTimeout(() => { this.ondataavailable?.({ data: new Blob(["sound"]) }); this.onstop?.(); }, 0); }
  }
  Object.assign(window, { MediaRecorder: Recorder });
}, allowed);
const released = (page: Page) => page.evaluate(() => (window as unknown as { released: number }).released);

test("a user records their own voice, chooses it and deletes it", async ({ page }) => {
  const me = profile();
  let made = false;
  const sent: Record<string, unknown>[] = [];
  await microphone(page);
  await pretend(page, {
    "own-voice": (body) => {
      sent.push(body);
      if (body.action === "start") return { text: TEXT };
      if (body.action === "make") made = true;
      if (body.action === "delete") { made = false; me.voice = null; }
      return { open: true, made };
    },
    "choose-voice": (body) => { me.voice = body.voice as string; return body; },
  }, { profiles: [me] });
  await signIn(page);
  await page.goto("/voice");
  const box = page.getByRole("region", { name: "Your own voice" });
  await expect(box.getByRole("button", { name: "Record my voice" })).toBeDisabled();
  await box.getByRole("checkbox").check();
  await box.getByRole("button", { name: "Record my voice" }).click();
  await expect(box.getByText("amber, harbor, tiger")).toBeVisible();
  await box.getByRole("button", { name: "Start recording" }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await box.getByRole("button", { name: "I'm done reading" }).click();
  await expect(box.getByRole("button", { name: "Hear your voice" })).toBeVisible();
  expect(await released(page)).toBe(1);
  expect(sent.find((body) => body.action === "make")).toEqual({ action: "make", audio: Buffer.from("sound").toString("base64"), type: "audio/webm;codecs=opus" });

  await box.getByRole("button", { name: "Use this voice: your own" }).click();
  await expect(box.getByText("Relay's voice now")).toBeVisible();
  // The plan shows what people will hear.
  await page.goto("/calls/planned");
  await expect(page.getByText("I'm an AI assistant with a copied voice, calling on behalf of Dana.")).toBeVisible();

  await page.goto("/voice");
  page.on("dialog", (dialog) => void dialog.accept());
  await box.getByRole("button", { name: "Delete my voice" }).click();
  await expect(box.getByRole("button", { name: "Hear your voice" })).toHaveCount(0);
  await expect(page.getByText("Relay's voice now")).toHaveCount(1); // The usual one again.
});

test("a refused recording says why and needs a new text, and Cancel turns the microphone off", async ({ page }) => {
  await microphone(page);
  await pretend(page, { "own-voice": (body) => (body.action === "status" ? { open: true, made: false } : body.action === "start" ? { text: TEXT } : undefined) });
  await signIn(page);
  await page.goto("/voice");
  await page.getByRole("region", { name: "Your own voice" }).getByRole("checkbox").check();
  await page.getByRole("button", { name: "Record my voice" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.getByRole("button", { name: "I'm done reading" }).click();
  await expect(page.getByText("Not in this test.")).toBeVisible();
  await expect(page.getByText("amber, harbor")).toHaveCount(0);
  await page.getByRole("button", { name: "Record my voice" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByRole("button", { name: "I'm done reading" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(await released(page)).toBe(2);
});

test("without permission for the microphone it says so, and other accounts can't record", async ({ page }) => {
  let open = true;
  await microphone(page, false);
  await pretend(page, { "own-voice": (body) => (body.action === "status" ? { open, made: false } : { text: TEXT }) });
  await signIn(page);
  await page.goto("/voice");
  await page.getByRole("region", { name: "Your own voice" }).getByRole("checkbox").check();
  await page.getByRole("button", { name: "Record my voice" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Relay can't use the microphone.")).toBeVisible();
  open = false;
  const asked = page.waitForResponse("**/functions/v1/own-voice");
  await page.reload();
  await asked;
  await expect(page.getByRole("heading", { name: "Female voices" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your own voice" })).toContainText("Coming soon.");
  await expect(page.getByRole("button", { name: "Record my voice" })).toHaveCount(0);
});
