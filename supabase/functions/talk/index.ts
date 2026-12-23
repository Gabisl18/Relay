// A call where the user's browser does the listening and speaking, and this decides
// what Relay says next. Either the user plays the person who answers, or it's a real
// call that the user's own phone makes. Those are "real" calls without a phone_call_id.
import { UserError } from "../_shared/rules.ts";
import { appKey, endCall, must, ownCall, realCallNumber, serveUser } from "../_shared/server.ts";
import { mustBeLive, sayOnCall, startTalkedCall } from "../_shared/talking.ts";

serveUser(async ({ user, db, body }) => {
  const call = await ownCall(db, user, body.callId);

  if (body.action === "start") {
    const onPhone = body.onPhone === true;
    if (onPhone) {
      realCallNumber(call, body.personAgreed); // Any account and any number: the user's own phone makes the call.
      if (body.personAgreed === true) must(await db.from("calls").update({ person_agreed: true }).eq("call_id", call.call_id));
    }
    const transcript = await startTalkedCall(db, call, onPhone ? "real" : "practice");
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
