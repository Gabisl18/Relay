import { createHash } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";

const google = { initialize: vi.fn(async () => {}), signIn: vi.fn(), signOut: vi.fn(async () => {}) };
let platform = "android";
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => platform } }));
vi.mock("@capawesome/capacitor-google-sign-in", () => ({ GoogleSignIn: google }));

/** The app is built with these settings, so each test loads the file again. */
async function app(settings: { inApp?: string; clientId?: string } = {}) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_STORE_APP", settings.inApp ?? "1");
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", settings.clientId ?? "website.apps.googleusercontent.com");
  return import("../lib/google-sign-in");
}

beforeEach(() => {
  platform = "android";
  vi.clearAllMocks();
  google.signIn.mockResolvedValue({ idToken: "signed-note" });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

test("Google gets the hash and Supabase the number, and each sign-in has a new one", async () => {
  const { askGoogle } = await app();
  const first = await askGoogle(), second = await askGoogle();
  if (typeof first === "string" || typeof second === "string") throw new Error("The panel should have answered.");
  expect(first.token).toBe("signed-note");
  expect(google.initialize).toHaveBeenCalledWith({ clientId: "website.apps.googleusercontent.com" });
  expect(google.signIn.mock.calls[0][0]).toEqual({ nonce: createHash("sha256").update(first.nonce).digest("hex") });
  expect(first.nonce).toMatch(/^[0-9a-f]{64}$/);
  expect(second.nonce).not.toBe(first.nonce);
});

test("closing the panel isn't a problem, and doesn't open the browser", async () => {
  google.signIn.mockRejectedValue(Object.assign(new Error("The user canceled the sign-in flow."), { code: "SIGN_IN_CANCELED" }));
  expect(await (await app()).askGoogle()).toBe("closed");
});

test("a phone that can't show the panel uses the browser", async () => {
  for (const code of ["NO_CREDENTIAL_AVAILABLE", "PROVIDER_CONFIGURATION_ERROR", undefined]) {
    google.signIn.mockRejectedValue(Object.assign(new Error("No panel."), { code }));
    expect(await (await app()).askGoogle(), code).toBe("browser");
  }
});

test("the website, iPhones and an app without a client ID never ask for the panel", async () => {
  expect(await (await app({ inApp: "" })).askGoogle()).toBe("browser");
  expect(await (await app({ clientId: "" })).askGoogle()).toBe("browser");
  platform = "ios";
  const { askGoogle, forgetGoogle } = await app();
  expect(await askGoogle()).toBe("browser");
  await forgetGoogle();
  expect(google.signIn).not.toHaveBeenCalled();
  expect(google.signOut).not.toHaveBeenCalled();
});

test("signing out also makes the panel forget the account, and never fails because of it", async () => {
  const { forgetGoogle } = await app();
  await forgetGoogle();
  google.signOut.mockRejectedValue(new Error("Busy."));
  await forgetGoogle();
  expect(google.signOut).toHaveBeenCalledTimes(2);
});
