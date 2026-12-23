// Starts the scheduled calls whose time has come. The database's timer asks for this every minute (13_call_timer.sql).
// It takes no input and each call is claimed once, so it doesn't matter who asks, or how often.
import { UserError } from "../_shared/rules.ts";
import { googleEmail, must, serveTimer } from "../_shared/server.ts";
import { startTwilioCall } from "../_shared/twilio-call.ts";

serveTimer(async (db) => {
  const due = must(await db.rpc("claim_due_calls")) as { call_id: string; user_id: string }[];
  await Promise.all(due.map(async ({ call_id, user_id }) => {
    try {
      const { data, error } = await db.auth.admin.getUserById(user_id);
      if (error || !data.user) throw new Error("The caller's account wasn't found.");
      const call = must(await db.from("calls").select("*").eq("call_id", call_id).single())!;
      await startTwilioCall(db, call, googleEmail(data.user), call.person_agreed);
    } catch (error) {
      if (!(error instanceof UserError)) console.error("Scheduled call", call_id, error);
      const why = error instanceof UserError ? error.message : "Something went wrong on our side.";
      // Only when it's still a plan. A call that failed later already says why.
      must(await db.from("calls").update({ error: `The scheduled call didn't start. ${why}` }).eq("call_id", call_id).eq("status", "planned"));
    }
  }));
  return { ok: true };
});
