// Sets or cancels the time of a planned call. The user's press here is the yes for that call at that time.
import { checkNotBlocked } from "../_shared/blocked.ts";
import { freshenPlan } from "../_shared/plan.ts";
import { UserError } from "../_shared/rules.ts";
import { MAX_SCHEDULED, readTime } from "../_shared/schedule.ts";
import { appKey, googleEmail, must, ownCall, realCallNumber, serveUser } from "../_shared/server.ts";
import { checkTwilioCall } from "../_shared/twilio-call.ts";

serveUser(async ({ user, db, body }) => {
  const call = await ownCall(db, user, body.callId);
  const change = async (values: Record<string, unknown>) => {
    const changed = must(await db.from("calls").update({ ...values, error: null }).eq("call_id", call.call_id).eq("status", "planned").select("call_id"));
    if (!changed?.length) throw new UserError("This call has already started.", 409);
  };
  if (body.action === "cancel") {
    await change({ scheduled_at: null, scheduled_way: null });
    return { ok: true };
  }
  if (body.action !== "set") throw new UserError("Choose set or cancel.");
  if (body.way !== "phone" && body.way !== "relay") throw new UserError("Choose your phone or Relay's number.");

  // The same checks as for a call now, so the user hears about a problem while they are here.
  if (body.way === "relay") checkTwilioCall(call, googleEmail(user), body.personAgreed);
  else realCallNumber(call, body.personAgreed);
  await checkNotBlocked(db, call.phone_number);
  const time = readTime(body.at);
  if (body.way === "relay") {
    await freshenPlan(db, user.id);
    if (!must(await db.rpc("minutes_left", { p_user: user.id }))) throw new UserError("You're out of minutes. Practice calls are still free.", 402);
  }
  const { count, error } = await db.from("calls").select("call_id", { count: "exact", head: true })
    .eq("user_id", user.id).eq("status", "planned").not("scheduled_at", "is", null).neq("call_id", call.call_id);
  if (error) throw new Error(error.message);
  if ((count ?? 0) >= MAX_SCHEDULED) throw new UserError(`You can have ${MAX_SCHEDULED} scheduled calls at a time.`, 429);

  await change({ scheduled_at: time, scheduled_way: body.way, person_agreed: body.personAgreed === true });
  return body.way === "phone" ? { appKey: await appKey(call.call_id) } : { ok: true };
});
