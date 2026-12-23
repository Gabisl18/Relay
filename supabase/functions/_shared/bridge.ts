// The sound bridge in bridge/ carries a website call's sound to Google's live voice. This talks to it.
// Without the secret LIVE_BRIDGE_URL, calls work the older way.
import { bridgeKey, env } from "./server.ts";

const address = (callId: string) => `${env("LIVE_BRIDGE_URL")!.replace(/\/+$/, "")}/call/${callId}`;

const post = async (callId: string, action: string, timeoutMs: number) =>
  fetch(`${address(callId)}/${action}`, {
    method: "POST", signal: AbortSignal.timeout(timeoutMs), body: JSON.stringify({ key: await bridgeKey(callId) }),
  });

export const hasBridge = () => !!env("LIVE_BRIDGE_URL");

/** Connects to Google during the opening, so the first answer comes sooner. If this fails, the bridge tries again later. */
export async function prepareLive(callId: string): Promise<void> {
  try {
    await (await post(callId, "prepare", 10_000)).body?.cancel();
  } catch (error) {
    console.error("The bridge didn't answer", error instanceof Error ? error.name : "");
  }
}

/** What Twilio needs to connect the call's sound. `heard` is their yes to notes. */
export const soundTo = async (callId: string, heard: string) => ({ url: address(callId), details: { key: await bridgeKey(callId), heard } });

export type LiveResult = { next: "hang up" | "last words" | "go on"; unanswered?: string };

/** Why the live voice stopped. When the bridge can't say, Relay goes on the older way. */
export async function liveResult(callId: string): Promise<LiveResult> {
  try {
    const response = await post(callId, "result", 1_200);
    if (response.ok) return await response.json();
    await response.body?.cancel();
  } catch (error) {
    console.error("The bridge didn't answer", error instanceof Error ? error.name : "");
  }
  return { next: "go on" };
}
