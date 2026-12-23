// Puts the business the user chose from Google's matches into the plan.
// The browser sends only which match it was, never a number, so it can't put in a number of its own.
import { MAX_MATCHES, type Match } from "../_shared/places.ts";
import { UserError } from "../_shared/rules.ts";
import { must, ownCall, serveUser } from "../_shared/server.ts";

serveUser(async ({ user, db, body }) => {
  const call = await ownCall(db, user, body.callId);
  if (call.status !== "planned") throw new UserError("This call has already started, so its number can't change.", 409);

  const choices: Match[] = Array.isArray(call.number_choices) ? call.number_choices : [];
  const choice = body.choice;
  if (typeof choice !== "number" || !Number.isInteger(choice) || choice < 0 || choice >= Math.min(choices.length, MAX_MATCHES)) {
    throw new UserError("Choose one of the businesses on the plan.");
  }

  const updated = must(await db.from("calls")
    .update({ phone_number: choices[choice].number, number_source: "lookup" })
    .eq("call_id", call.call_id).eq("user_id", user.id).eq("status", "planned")
    .select("call_id"));
  if (!updated?.length) throw new UserError("This call has already started, so its number can't change.", 409);
  return { ok: true };
});
