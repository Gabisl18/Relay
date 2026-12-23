// Runs a planned call after the user confirms it: a practice call, or a real one.
import { firstWords, practiceCall } from "../_shared/ai.ts";
import { freshenPlan } from "../_shared/plan.ts";
import { UserError } from "../_shared/rules.ts";
import { aiKeys, finishCall, googleEmail, must, ownCall, serveUser } from "../_shared/server.ts";
import { startCall, startTwilioCall } from "../_shared/twilio-call.ts";

serveUser(async ({ user, db, body }) => {
  const mode = body.mode;
  if (mode !== "practice" && mode !== "real") throw new UserError("Choose a practice call or a real call.");
  const call = await ownCall(db, user, body.callId);
  if (mode === "real") {
    await freshenPlan(db, user.id);
    await startTwilioCall(db, call, googleEmail(user), body.personAgreed);
    return { ok: true };
  }

  await startCall(db, call, "practice");
  try {
    await finishCall(db, { ...call, mode }, await practiceCall(aiKeys(), { business_name: call.business_name, instructions: call.instructions, opening_line: firstWords(call) }));
  } catch (error) {
    must(await db.rpc("fail_call", { p_call: call.call_id, p_error: error instanceof UserError ? error.message : "The call couldn't be completed." }));
    throw error;
  }
  return { ok: true };
});
