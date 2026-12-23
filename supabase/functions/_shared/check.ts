// Asks whether a call is over, and closes it. The call's page asks every 5 seconds, and the timer asks when no page is open.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { NOT_COUNTED } from "./rules.ts";
import { endCall, must, twilioKeys } from "./server.ts";
import { readCall } from "./twilio.ts";

const GIVE_UP_AFTER_MS = 20 * 60 * 1000;

export async function checkCall(db: SupabaseClient, call: Record<string, any>) {
  if (call.status !== "calling") return { status: call.status };

  const age = Date.now() - new Date(call.started_at).getTime();
  if (!call.phone_call_id) {
    // A practice call, or a real one that was never dialed, that stopped halfway.
    if (age > GIVE_UP_AFTER_MS) must(await db.rpc("fail_call", { p_call: call.call_id, p_error: `The call stopped before it finished. ${NOT_COUNTED}` }));
    return { status: "calling" };
  }

  const state = await readCall(twilioKeys(), call.phone_call_id);
  if (!state.ended) return { status: "calling" };
  try {
    return { status: await endCall(db, call, state.noAnswer, state.seconds) };
  } catch (error) {
    // The page asks again in a few seconds. Stop trying once the call is old.
    if (age > GIVE_UP_AFTER_MS) {
      must(await db.rpc("fail_call", { p_call: call.call_id, p_error: `The call ended, but Relay couldn't summarize it. ${NOT_COUNTED}` }));
      return { status: "failed" };
    }
    throw error;
  }
}
