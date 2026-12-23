// A call where the user's browser does the listening and speaking, and this decides
// what Relay says next. Either the user plays the person who answers, or it's a real
// call that the user's own phone makes. Those are "real" calls without a phone_call_id.
import { firstWords } from "../_shared/ai.ts";
import { UserError } from "../_shared/rules.ts";
import { appKey, endCall, must, ownCall, realCallNumber, serveUser } from "../_shared/server.ts";
import { mustBeLive, sayOnCall } from "../_shared/talking.ts";

serveUser(async ({ user, db, body }) => {
  const call = await ownCall(db, user, body.callId);

  if (body.action === "start") {
    const onPhone = body.onPhone === true;
    if (onPhone) {
      realCallNumber(call, body.personAgreed); // Any account and any number: the user's own phone makes the call.
      if (body.personAgreed === true) must(await db.from("calls").update({ person_agreed: true }).eq("call_id", call.call_id));
    }
    const started = must(await db.rpc("start_call", { p_user: user.id, p_call: call.call_id, p_mode: onPhone ? "real" : "practice" }));
    if (started === "no_credits") throw new UserError("You're out of call credits. Buy more to continue.", 402);
    if (started !== "ok") throw new UserError("This call has already been started.", 409);
    const transcript = `Relay: ${firstWords(call)}`;
    const { error } = await db.from("calls").update({ transcript }).eq("call_id", call.call_id);
    if (error) {
      must(await db.rpc("fail_call", { p_call: call.call_id, p_error: "The call couldn't start. Your credit was returned." }));
      throw new Error(error.message);
    }
    return { transcript, finished: false, ...(onPhone ? { appKey: await appKey(call.call_id) } : {}) };
  }

  mustBeLive(call);
  if (body.action === "end") {
    await endCall(db, call, call.mode === "real" ? "Nobody answered." : "The practice call ended before you said anything.");
    return { ended: true };
  }

  if (body.action !== "say") throw new UserError("Choose start, say or end.");
  return await sayOnCall(db, call, body.words);
});
