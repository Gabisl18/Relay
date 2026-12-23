// Makes a fresh plan from a call that ended, for when nobody answered or a practice call went well.
// It only plans. The user reads the plan and presses a button, as with any other call.
import { DAILY_MESSAGE_LIMIT, UserError } from "../_shared/rules.ts";
import { must, ownCall, serveUser } from "../_shared/server.ts";

serveUser(async ({ user, db, body }) => {
  const old = await ownCall(db, user, body.callId);
  if (old.status !== "completed" && old.status !== "failed") throw new UserError("This call hasn't ended yet.", 409);
  const allowed = must(await db.rpc("claim_plan", { p_user: user.id, p_limit: DAILY_MESSAGE_LIMIT })); // Counts like a message in the chat.
  if (!allowed) throw new UserError("You've reached today's limit. Try again tomorrow.", 429);

  // The person's yes to an AI call isn't copied, so the user has to say it again.
  const { task, business_name, phone_number, number_source, number_choices, opening_line, instructions, purpose, stated_state } = old;
  const plan = must(await db.from("calls").insert({
    user_id: user.id, task, business_name, phone_number, number_source, number_choices, opening_line, instructions, purpose, stated_state,
  }).select("call_id").single())!;

  // The chat it came from shows the new plan too, so Relay can talk about it there.
  const from = must(await db.from("messages").select("chat_id").eq("call_id", old.call_id).eq("user_id", user.id).limit(1).maybeSingle());
  if (from) {
    must(await db.from("messages").insert({
      chat_id: from.chat_id, user_id: user.id, sender: "relay", body: "Here's the same plan again. Check it, then choose a button to start.", call_id: plan.call_id,
    }));
  }
  return { callId: plan.call_id };
});
