// Runs a planned call after the user confirms it: a practice call, or a real one.
import { firstWords, practiceCall } from "../_shared/ai.ts";
import { checkRealCall, UserError } from "../_shared/rules.ts";
import { aiKeys, env, finishCall, must, ownCall, realCallNumber, serveUser, twilioKeys } from "../_shared/server.ts";
import { dial, turnUrl } from "../_shared/twilio.ts";

serveUser(async ({ user, db, body }) => {
  const mode = body.mode;
  if (mode !== "practice" && mode !== "real") throw new UserError("Choose a practice call or a real call.");
  const call = await ownCall(db, user, body.callId);

  // Every check on a real call happens before a credit is spent or a number is dialed.
  let number = "";
  const twilio = twilioKeys();
  if (mode === "real") {
    realCallNumber(call, body.personAgreed);
    // Relay's owner pays for these calls, so the account and the number must be approved.
    // Only trust an email that Google verified. Anyone can type any address into an email sign-up.
    const viaGoogle = user.app_metadata.providers?.includes("google");
    number = checkRealCall(call.phone_number, viaGoogle ? user.email : undefined, {
      allowedNumbers: env("ALLOWED_NUMBERS"),
      callerEmails: env("REAL_CALLER_EMAILS"),
    });
    if (!twilio.sid || !twilio.token) {
      throw new UserError("Real calls aren't set up on this site. You can run a practice call.", 503);
    }
  }

  if (mode === "real" && body.personAgreed === true) {
    must(await db.from("calls").update({ person_agreed: true }).eq("call_id", call.call_id));
  }
  const started = must(await db.rpc("start_call", { p_user: user.id, p_call: call.call_id, p_mode: mode }));
  if (started === "no_credits") throw new UserError("You're out of call credits. Buy more to continue.", 402);
  if (started !== "ok") throw new UserError("This call has already been started.", 409);

  try {
    if (mode === "practice") {
      await finishCall(db, { ...call, mode }, await practiceCall(aiKeys(), { business_name: call.business_name, instructions: call.instructions, opening_line: firstWords(call) }));
    } else {
      const phoneCallId = await dial(twilio, number, await turnUrl(env("SUPABASE_URL")!, twilio.token!, call.call_id, 0));
      must(await db.from("calls").update({ phone_call_id: phoneCallId }).eq("call_id", call.call_id));
    }
  } catch (error) {
    const message = error instanceof UserError ? error.message : "The call couldn't be completed.";
    must(await db.rpc("fail_call", { p_call: call.call_id, p_error: message }));
    throw error;
  }
  return { ok: true };
});
