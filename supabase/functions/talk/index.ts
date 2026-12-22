// A practice call where the user plays the business. Their browser does the
// listening and speaking, and this decides what Relay says next.
import { nextWords } from "../_shared/ai.ts";
import { hasSensitiveNumber, heardWords, linesOf, MAX_TURNS, NOTES_LINE, saidGoodbye, UserError } from "../_shared/rules.ts";
import { aiKeys, finishCall, must, ownCall, serveUser } from "../_shared/server.ts";

serveUser(async ({ user, db, body }) => {
  const call = await ownCall(db, user, body.callId);

  if (body.action === "start") {
    const started = must(await db.rpc("start_call", { p_user: user.id, p_call: call.call_id, p_mode: "practice" }));
    if (started === "no_credits") throw new UserError("You're out of call credits. Buy more to continue.", 402);
    if (started !== "ok") throw new UserError("This call has already been started.", 409);
    const transcript = `Relay: ${call.opening_line} ${NOTES_LINE}`;
    const { error } = await db.from("calls").update({ transcript }).eq("call_id", call.call_id);
    if (error) {
      must(await db.rpc("fail_call", { p_call: call.call_id, p_error: "The practice call couldn't start. Your credit was returned." }));
      throw new Error(error.message);
    }
    return { transcript, finished: false };
  }

  if (call.status !== "calling" || call.mode !== "practice" || !call.transcript) {
    throw new UserError("This practice call isn't going on anymore. Reload the page.", 409);
  }
  const said = linesOf(call.transcript, "Relay");

  if (body.action === "end") {
    if (!linesOf(call.transcript, "Business").length) {
      must(await db.rpc("fail_call", { p_call: call.call_id, p_error: "The practice call ended before you said anything. Your credit was returned." }));
    } else {
      await finishCall(db, call, call.transcript);
    }
    return { ended: true };
  }

  if (body.action !== "say") throw new UserError("Choose start, say or end.");
  if (said.length >= MAX_TURNS || saidGoodbye(said[said.length - 1])) return { transcript: call.transcript, finished: true };
  const heard = heardWords(body.words);
  if (!heard) throw new UserError("Relay didn't hear anything. Try again.");
  if (hasSensitiveNumber(heard)) throw new UserError("Leave out card and Social Security numbers, even in practice.");

  const soFar = `${call.transcript}\nBusiness: ${heard}`;
  const { words, finished } = await nextWords(aiKeys(), call.instructions, soFar, said.length >= MAX_TURNS - 1);
  const transcript = `${soFar}\nRelay: ${words}`;
  must(await db.from("calls").update({ transcript }).eq("call_id", call.call_id).eq("status", "calling"));
  return { transcript, finished };
});
