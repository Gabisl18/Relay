// Asks Twilio whether a real call has ended. The call's page asks every 5 seconds.
import { finishCall, must, ownCall, serveUser, twilioKeys } from "../_shared/server.ts";
import { readCall } from "../_shared/twilio.ts";

const GIVE_UP_AFTER_MS = 20 * 60 * 1000;

serveUser(async ({ user, db, body }) => {
  const call = await ownCall(db, user, body.callId);
  if (call.status !== "calling") return { status: call.status };

  const age = Date.now() - new Date(call.started_at).getTime();
  if (!call.phone_call_id) {
    // A practice call, or a real one that was never dialed, that stopped halfway.
    if (age > GIVE_UP_AFTER_MS) {
      must(await db.rpc("fail_call", { p_call: call.call_id, p_error: "The call stopped before it finished. Your credit was returned." }));
    }
    return { status: "calling" };
  }

  const state = await readCall(twilioKeys(), call.phone_call_id);
  if (!state.ended) return { status: "calling" };
  if (!call.transcript?.includes("\nBusiness: ")) {
    must(await db.rpc("fail_call", { p_call: call.call_id, p_error: `${state.noAnswer} Your credit was returned.` }));
    return { status: "failed" };
  }
  try {
    await finishCall(db, call, call.transcript);
  } catch (error) {
    // The page asks again in a few seconds. Stop trying once the call is old.
    if (age > GIVE_UP_AFTER_MS) {
      must(await db.rpc("fail_call", { p_call: call.call_id, p_error: "The call ended, but Relay couldn't summarize it. Your credit was returned." }));
      return { status: "failed" };
    }
    throw error;
  }
  return { status: "completed" };
});
