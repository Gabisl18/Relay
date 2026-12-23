// Starts the scheduled calls whose time has come, and closes calls that ended while nobody had their page open.
// The database's timer asks for this every minute (93_minutes.sql). It takes no input. A call is claimed once and closed once,
// so it doesn't matter who asks, or how often.
import { checkCall } from "../_shared/check.ts";
import { freshenPlan } from "../_shared/plan.ts";
import { UserError } from "../_shared/rules.ts";
import { googleEmail, must, serveTimer } from "../_shared/server.ts";
import { startTwilioCall } from "../_shared/twilio-call.ts";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

serveTimer(async (db) => {
  // No call lasts longer than 10 minutes. Without this, a call would use no minutes when its page is closed.
  const over = must(await db.from("calls").select("*").eq("status", "calling").not("phone_call_id", "is", null)
    .lt("started_at", ago(11)).gt("started_at", ago(24 * 60)).order("started_at").limit(5)) ?? [];
  const closing = Promise.all(over.map((call) => checkCall(db, call).catch((error) => console.error("Closing call", call.call_id, error))));

  const due = must(await db.rpc("claim_due_calls")) as { call_id: string; user_id: string }[];
  await Promise.all(due.map(async ({ call_id, user_id }) => {
    try {
      const { data, error } = await db.auth.admin.getUserById(user_id);
      if (error || !data.user) throw new Error("The caller's account wasn't found.");
      const call = must(await db.from("calls").select("*").eq("call_id", call_id).single())!;
      await freshenPlan(db, user_id);
      await startTwilioCall(db, call, googleEmail(data.user), call.person_agreed);
    } catch (error) {
      if (!(error instanceof UserError)) console.error("Scheduled call", call_id, error);
      const why = error instanceof UserError ? error.message : "Something went wrong on our side.";
      // Only when it's still a plan. A call that failed later already says why.
      must(await db.from("calls").update({ error: `The scheduled call didn't start. ${why}` }).eq("call_id", call_id).eq("status", "planned"));
    }
  }));
  await closing;
  return { ok: true };
});
