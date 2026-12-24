// Google's own panel for signing in, inside the Android app. Everywhere else people sign in through the browser.
// The iPhone app can have it too, once Google's kit for iPhones has a client ID of its own (docs/specs/028-sign-in-inside-the-app.md).
import { IN_APP } from "./store-app";

/** The website's client ID at Google. It's public, and Supabase knows it too. */
const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

export type Answer = { token: string; nonce: string } | "closed" | "browser";

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Google puts only the hash in its signed note. Supabase gets the number and compares, so nobody can use an old note again. */
export async function newNonce() {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(32)));
  return { nonce, hash: hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce)))) };
}

async function panel() {
  if (!IN_APP || !CLIENT_ID) return null;
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.getPlatform() !== "android") return null;
  const { GoogleSignIn } = await import("@capawesome/capacitor-google-sign-in");
  return { GoogleSignIn }; // Not the plugin itself: it answers to every name, so `await` would take it for a promise.
}

/** Opens the panel with the phone's Google accounts. "closed" means the user changed their mind, and "browser" that this phone can't show it. */
export async function askGoogle(): Promise<Answer> {
  const found = await panel();
  if (!found) return "browser";
  const { nonce, hash } = await newNonce();
  try {
    await found.GoogleSignIn.initialize({ clientId: CLIENT_ID! });
    const { idToken } = await found.GoogleSignIn.signIn({ nonce: hash });
    return { token: idToken, nonce };
  } catch (problem) {
    if ((problem as { code?: string }).code === "SIGN_IN_CANCELED") return "closed";
    console.warn("Google's panel didn't open, so Relay uses the browser.", problem instanceof Error ? problem.message : "");
    return "browser";
  }
}

/** After signing out, so the panel asks which account to use. */
export async function forgetGoogle() {
  await (await panel())?.GoogleSignIn.signOut().catch(() => {}); // Then the panel may suggest the same account again.
}
