// "Call Mom" and talking in the apps, with a pretend phone behind Capacitor.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { pretend, signIn } from "../browser/pretend";

const mom = { name: "Mom", number: "(310) 555-0123", label: "mobile" };
const work = { name: "Mom", number: "310-555-0188", label: "work" };
type Phone = { people?: object[]; contacts?: string; allows?: string; picks?: object };
type Test = Window & { asked: [string, string, unknown][]; tell: (event: string, data: unknown) => void };

async function onPhone(page: Page, phone: Phone) {
  const sent: string[] = [];
  await signIn(page);
  await page.addInitScript((phone) => {
    const page = window as unknown as Test;
    page.asked = [];
    const listeners: Record<string, (data: unknown) => void> = {};
    page.tell = (event, data) => listeners[event]?.(data);
    let contacts = phone.contacts ?? "granted";
    const answers: Record<string, () => unknown> = {
      "RelayContacts.checkPermissions": () => ({ contacts }),
      "RelayContacts.requestPermissions": () => { contacts = phone.allows ?? "granted"; return { contacts }; },
      "RelayContacts.find": () => ({ people: phone.people ?? [] }), "RelayContacts.pick": () => (phone.picks ? { person: phone.picks } : {}),
      "SpeechRecognition.available": () => ({ available: true }), "SpeechRecognition.requestPermissions": () => ({ speechRecognition: "granted" }),
      "SpeechRecognition.stop": () => new Promise(() => {}), // As on Android.
    };
    const promise = (name: string) => ({ name, rtype: "promise" });
    Object.assign(window, { Capacitor: {
      PluginHeaders: [
        { name: "RelayContacts", methods: ["checkPermissions", "requestPermissions", "find", "pick"].map(promise) },
        { name: "SpeechRecognition", methods: [...["available", "requestPermissions", "start", "stop", "removeListener"].map(promise), { name: "addListener", rtype: "callback" }] },
        { name: "TextToSpeech", methods: ["speak", "stop"].map(promise) },
      ],
      nativePromise: async (plugin: string, method: string, options: unknown) => { page.asked.push([plugin, method, options]); return answers[`${plugin}.${method}`]?.(); },
      nativeCallback: async (_: string, __: string, { eventName }: { eventName: string }, callback: (data: unknown) => void) => { listeners[eventName] = callback; return eventName; },
    } });
  }, phone);
  await pretend(page, { chat: ({ message }) => { sent.push(message as string); return { chatId: "c2" }; } });
  return sent;
}
const asked = (page: Page, plugin: string) => page.evaluate((plugin) => (window as unknown as Test).asked.filter(([name]) => name === plugin).map(([, method, options]) => [method, options]), plugin);
const write = async (page: Page, words: string) => { await page.getByLabel("Message").fill(words); await page.getByRole("button", { name: "Send" }).click(); };

test("the app explains itself once, then finds the one person who fits", async ({ page }) => {
  const sent = await onPhone(page, { contacts: "prompt", people: [mom, { name: "Mom's dentist", number: "3105550177", label: "work" }] });
  await page.goto("/dashboard");
  await write(page, "Call Mom and tell her I'm late");
  await expect(page.getByText("Your contact list stays on this phone.")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
  expect((await asked(page, "RelayContacts")).map(([method]) => method).filter((method) => method !== "checkPermissions")).toEqual([]);
  expect(sent).toEqual([]);
  await expect(page.getByRole("button", { name: "Continue" })).toBeInViewport({ ratio: 1 });
  const box = (await page.getByLabel("Message").boundingBox())!.y;
  expect((await page.getByRole("button", { name: "Continue" }).boundingBox())!.y + 40).toBeLessThan(box); // Not behind the message box.
  await page.getByRole("button", { name: "Continue" }).click();
  await expect.poll(() => sent).toEqual(["Call Mom and tell her I'm late\nMom's phone number, picked from my contacts, is (310) 555-0123."]);
  expect(sent.join()).not.toContain("0177"); // Nobody else's number leaves the phone.
});

test("a new user is asked about contacts right away, and the phone asks only after a press", async ({ page }) => {
  await onPhone(page, { contacts: "prompt", people: [mom] });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Call people by name" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
  expect((await asked(page, "RelayContacts")).map(([method]) => method)).not.toContain("requestPermissions");
  await expect(page.getByLabel("Message")).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Use my contacts" }).click();
  await expect(page.getByRole("heading", { name: "Call people by name" })).toBeHidden();
  expect((await asked(page, "RelayContacts")).map(([method]) => method)).toContain("requestPermissions");
});

test("after Not now the question stays away, and Settings still has it", async ({ page }) => {
  await onPhone(page, { contacts: "prompt" });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Not now" }).click();
  await page.goto("/dashboard");
  await expect(page.getByRole("group", { name: "Ideas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Call people by name" })).toHaveCount(0);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Use my contacts" }).click();
  await expect(page.getByText("On", { exact: true })).toBeVisible();
});

test("Tell Maya finds Maya too, and asks when only a part of the name fits", async ({ page }) => {
  const sent = await onPhone(page, { people: [{ ...mom, name: "Maya Cohen" }] });
  await page.goto("/dashboard");
  await write(page, "Tell Maya I can't make dinner");
  await expect(page.getByRole("heading", { name: "Who do you mean?" })).toBeVisible();
  expect(sent).toEqual([]);
  await page.getByRole("button", { name: /Maya Cohen/ }).click();
  await expect.poll(() => sent).toEqual(["Tell Maya I can't make dinner\nMaya Cohen's phone number, picked from my contacts, is (310) 555-0123."]);
});

test("without permission the message still goes, and the app doesn't ask again", async ({ page }) => {
  const sent = await onPhone(page, { contacts: "prompt", allows: "denied", people: [mom] });
  await page.goto("/chats/open?id=c2");
  await write(page, "Call Mom");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect.poll(() => sent).toEqual(["Call Mom"]);
  await write(page, "Call Mom");
  await expect.poll(() => sent).toEqual(["Call Mom", "Call Mom"]);
  expect((await asked(page, "RelayContacts")).map(([method]) => method)).not.toContain("find");
});

test("with two numbers the user chooses, or chooses none", async ({ page }) => {
  const sent = await onPhone(page, { people: [mom, work] });
  await page.goto("/chats/open?id=c2");
  await write(page, "Call Mom");
  await expect(page.getByRole("heading", { name: "Who do you mean?" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);
  await page.getByRole("button", { name: /work/ }).click();
  await expect.poll(() => sent).toEqual(["Call Mom\nMom's phone number, picked from my contacts, is (310) 555-0188."]);
  await write(page, "Call Mom");
  await page.getByRole("button", { name: "None of these" }).click();
  await expect.poll(() => sent[1]).toBe("Call Mom");
});

test("a message that names nobody never touches the contacts", async ({ page }) => {
  const sent = await onPhone(page, { people: [mom] });
  await page.goto("/chats/open?id=c2");
  await write(page, "Book a table for four on Friday");
  await expect.poll(() => sent.length).toBe(1);
  expect((await asked(page, "RelayContacts")).map(([method]) => method)).not.toContain("find");
});

test("one person can be picked from the phone's own list, without permission", async ({ page }) => {
  await onPhone(page, { contacts: "denied", picks: mom });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Choose from my contacts" }).click();
  await expect(page.getByLabel("Message")).toHaveValue("Call Mom at (310) 555-0123 and ");
  expect((await asked(page, "RelayContacts")).map(([method]) => method)).toEqual(["checkPermissions", "pick"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("talking in the app uses the phone's own listening and voice", async ({ page }) => {
  const sent = await onPhone(page, { people: [mom] });
  await page.goto("/chats/open?id=c2");
  await page.getByRole("button", { name: "Talk instead of typing" }).click();
  await expect.poll(async () => (await asked(page, "SpeechRecognition")).map(([method]) => method)).toContain("start");
  await page.evaluate(() => (window as unknown as Test).tell("partialResults", { matches: ["call mom"] }));
  await expect(page.getByRole("dialog", { name: "Talking with Relay" })).toContainText("call mom");
  await expect.poll(() => sent, { timeout: 5000 }).toEqual(["call mom\nMom's phone number, picked from my contacts, is (310) 555-0123."]);
  await expect.poll(() => asked(page, "TextToSpeech"), { timeout: 5000 }).toEqual([["speak", expect.objectContaining({ text: "When would you like to meet them?" })]]);
  // It listens again after the question.
  await expect.poll(async () => (await asked(page, "SpeechRecognition")).filter(([method]) => method === "start").length).toBe(2);
});
