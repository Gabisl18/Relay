// Runs a planned call after the user confirms it: a practice call, or a real one.
import { firstWords, practiceCall } from "../_shared/ai.ts";
import { isUsNumber } from "../_shared/calling-rules.ts";
import { CALL_LIMITS, checkRealCall, isOwner, OWNER_CALL_LIMITS, UserError } from "../_shared/rules.ts";
import { aiKeys, env, finishCall, googleEmail, must, ownCall, realCallNumber, serveUser, twilioKeys } from "../_shared/server.ts";
import { dial, turnUrl } from "../_shared/twilio.ts";

const LIMITS: Record<string, string> = {
  user: "You've reached your limit for real calls today. Try again tomorrow.",
  number: "Relay has already called this number today. Try again tomorrow, so nobody gets too many calls.",
  site: "Relay has reached its limit for real calls today. Try again tomorrow.",
};

serveUser(async ({ user, db, body }) => {
  const mode = body.mode;
  if (mode !== "practice" && mode !== "real") throw new UserError("Choose a practice call or a real call.");
  const call = await ownCall(db, user, body.callId);

  // Every check on a real call happens before a credit is spent or a number is dialed.
  let number = "";
  const siteLimit = Math.floor(Number(env("REAL_CALLS_PER_DAY"))) || 0;
  let limits = CALL_LIMITS;
  const twilio = twilioKeys();
  if (mode === "real") {
    number = realCallNumber(call, body.personAgreed);
    const email = googleEmail(user);
    // Relay's owner pays for these calls. Without a daily limit for the site, only approved numbers may be called.
    if (siteLimit) {
      if (!email) throw new UserError("Sign in with Google to make real calls.", 403);
      if (isOwner(email, env("REAL_CALLER_EMAILS"))) limits = OWNER_CALL_LIMITS;
      if (!isUsNumber(number)) throw new UserError("Relay can only call normal US numbers for now.", 403);
    } else {
      checkRealCall(number, email, { allowedNumbers: env("ALLOWED_NUMBERS"), callerEmails: env("REAL_CALLER_EMAILS") });
    }
    if (!twilio.sid || !twilio.token) {
      throw new UserError("Real calls aren't set up on this site. You can run a practice call.", 503);
    }
  }

  if (mode === "real" && siteLimit && call.status === "planned") {
    const claimed = must(await db.rpc("claim_phone_call", {
      p_user: user.id, p_number: number, p_user_limit: limits.user, p_number_limit: limits.number, p_site_limit: siteLimit,
    }));
    if (claimed !== "ok") throw new UserError(LIMITS[claimed] ?? LIMITS.site, 429);
  }

  if (mode === "real" && body.personAgreed === true) {
    must(await db.from("calls").update({ person_agreed: true }).eq("call_id", call.call_id));
  }
  // People see the user's own Relay number if they pay for one. A phone can't call itself, so then it's the shared number.
  const own = mode === "real"
    ? must(await db.from("relay_numbers").select("phone_number").eq("user_id", user.id).eq("status", "active").maybeSingle())?.phone_number
    : null;
  if (own && own !== number) twilio.from = own;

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
