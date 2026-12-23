// A call where the user's browser does the listening and speaking, and this decides
// what Relay says next. Either the user plays the person who answers, or it's a real
// call that the user's own phone makes. Those are "real" calls without a phone_call_id.
import { firstWords, takeTurn } from "../_shared/ai.ts";
import { hasSensitiveNumber, heardWords, linesOf, MAX_TURNS, saidGoodbye, UserError } from "../_shared/rules.ts";
import { aiKeys, endCall, must, ownCall, realCallNumber, serveUser } from "../_shared/server.ts";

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
    return { transcript, finished: false };
  }

  if (call.status !== "calling" || call.phone_call_id || !call.transcript) {
    throw new UserError("This call isn't going on anymore. Reload the page.", 409);
  }
  const said = linesOf(call.transcript, "Relay");

  if (body.action === "end") {
    await endCall(db, call, call.mode === "real" ? "Nobody answered." : "The practice call ended before you said anything.");
    return { ended: true };
  }

  if (body.action !== "say") throw new UserError("Choose start, say or end.");
  if (said.length >= MAX_TURNS || saidGoodbye(said[said.length - 1])) return { transcript: call.transcript, finished: true };
  let heard = heardWords(body.words);
  if (!heard) throw new UserError("Relay didn't hear anything. Try again.");
  if (hasSensitiveNumber(heard)) {
    if (call.mode === "practice") throw new UserError("Leave out card and Social Security numbers, even in practice.");
    heard = heard.replace(/\d/g, "x"); // A real call has to go on, so only the digits are left out.
  }

  const { transcript, finished } = await takeTurn(aiKeys(), {
    opening_line: call.opening_line, instructions: call.instructions, transcript: call.transcript, phone_number: call.phone_number, purpose: call.purpose, stated_state: call.stated_state,
  }, heard, said.length >= MAX_TURNS - 1);
  must(await db.from("calls").update({ transcript }).eq("call_id", call.call_id).eq("status", "calling"));
  return { transcript, finished };
});
