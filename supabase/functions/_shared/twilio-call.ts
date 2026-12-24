// Real calls through Relay's phone account, right away or at a scheduled time.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { checkNotBlocked } from "./blocked.ts";
import { isUsNumber } from "./calling-rules.ts";
import { chooseOwnVoice } from "./own-voice.ts";
import { CALL_LIMITS, checkRealCall, FREE_CALLS, isOwner, OWNER_CALL_LIMITS, UserError } from "./rules.ts";
import { env, googleEmail, must, realCallNumber, twilioKeys } from "./server.ts";
import { dial, Refused, turnUrl } from "./twilio.ts";

const LIMITS: Record<string, string> = {
  user: "You've reached your limit for real calls today. Try again tomorrow.",
  number: "Relay has already called this number today. Try again tomorrow, so nobody gets too many calls.",
  site: "Relay has reached its limit for real calls today. Try again tomorrow.",
};

/** Every check that doesn't change anything. The email must be one that Google verified. */
export function checkTwilioCall(call: Record<string, any>, email: string | undefined, personAgreed: unknown) {
  const number = realCallNumber(call, personAgreed);
  const siteLimit = Math.floor(Number(env("REAL_CALLS_PER_DAY"))) || 0;
  // Relay's owner pays for these calls. Without a daily limit for the site, only approved numbers may be called.
  if (siteLimit) {
    if (!email) throw new UserError("Sign in with Google to make real calls.", 403);
    if (!isUsNumber(number)) throw new UserError("Relay can only call normal US numbers for now.", 403);
  } else {
    checkRealCall(number, email, { allowedNumbers: env("ALLOWED_NUMBERS"), callerEmails: env("REAL_CALLER_EMAILS") });
  }
  const twilio = twilioKeys();
  if (!twilio.sid || !twilio.token) throw new UserError("Real calls aren't set up on this site. You can run a practice call.", 503);
  return { number, siteLimit, twilio, limits: isOwner(email, env("REAL_CALLER_EMAILS")) ? OWNER_CALL_LIMITS : CALL_LIMITS };
}

/** Moves the call from planned to calling. `billed` calls go through Relay's phone account and use minutes. Every call starts here, so nobody who asked for no more calls gets one. */
export async function startCall(db: SupabaseClient, call: Record<string, any>, mode: "practice" | "real", billed = false) {
  if (mode === "real") await checkNotBlocked(db, call.phone_number);
  let freeLimit = FREE_CALLS.user;
  if (!billed) {
    const { data } = await db.auth.admin.getUserById(call.user_id);
    if (data.user && isOwner(googleEmail(data.user), env("REAL_CALLER_EMAILS"))) freeLimit = FREE_CALLS.owner;
  }
  const started = must(await db.rpc("start_call", { p_user: call.user_id, p_call: call.call_id, p_mode: mode, p_billed: billed, p_free_limit: freeLimit }));
  if (started === "no_minutes") throw new UserError("You're out of minutes. Practice calls are still free.", 402);
  if (started === "too_many") throw new UserError(`You've made ${freeLimit} free calls today. You can make more tomorrow.`, 429);
  if (started !== "ok") throw new UserError("This call has already been started.", 409);
}

/** Takes back the last count for a call that Twilio refused. The limits are there for people's phones and the owner's bill, and neither was touched. */
async function uncount(db: SupabaseClient, userId: string, number: string) {
  const last = must(await db.from("phone_call_log").select("log_id").eq("user_id", userId).eq("phone_number", number).order("log_id", { ascending: false }).limit(1).maybeSingle());
  if (last) must(await db.from("phone_call_log").delete().eq("log_id", last.log_id));
}

/** Checks everything before the call starts, then dials. */
export async function startTwilioCall(db: SupabaseClient, call: Record<string, any>, email: string | undefined, personAgreed: unknown) {
  const { number, siteLimit, twilio, limits } = checkTwilioCall(call, email, personAgreed);
  await checkNotBlocked(db, number); // Before it counts toward a limit.
  if (siteLimit && call.status === "planned") {
    const claimed = must(await db.rpc("claim_phone_call", {
      p_user: call.user_id, p_number: number, p_user_limit: limits.user, p_number_limit: limits.number, p_site_limit: siteLimit,
    }));
    if (claimed !== "ok") throw new UserError(LIMITS[claimed] ?? LIMITS.site, 429);
  }
  if (personAgreed === true) must(await db.from("calls").update({ person_agreed: true }).eq("call_id", call.call_id));
  // People see the user's own Relay number if they pay for one. A phone can't call itself, so then it's the shared number.
  const own = must(await db.from("relay_numbers").select("phone_number").eq("user_id", call.user_id).eq("status", "active").maybeSingle())?.phone_number;
  if (own && own !== number) twilio.from = own;

  await chooseOwnVoice(db, call);
  await startCall(db, call, "real", true);
  try {
    const phoneCallId = await dial(twilio, number, await turnUrl(env("SUPABASE_URL")!, twilio.token!, call.call_id, 0, undefined, true, env("DATABASE_REGION")));
    must(await db.from("calls").update({ phone_call_id: phoneCallId, error: null }).eq("call_id", call.call_id));
  } catch (error) {
    must(await db.rpc("fail_call", { p_call: call.call_id, p_error: error instanceof UserError ? error.message : "The call couldn't be completed." }));
    if (siteLimit && error instanceof Refused) await uncount(db, call.user_id, number).catch((problem) => console.error("Couldn't take back the count:", problem));
    throw error;
  }
}
