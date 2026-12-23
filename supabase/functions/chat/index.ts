// One turn of the chat: saves the user's message, gets Relay's reply, and makes
// a call plan when Relay knows enough. Nothing is dialed here.
import { chat, type ChatTurn, planCall } from "../_shared/ai.ts";
import { phoneFromChat } from "../_shared/calling-rules.ts";
import { choicesFor } from "../_shared/places.ts";
import { DAILY_MESSAGE_LIMIT, readMessage, UserError } from "../_shared/rules.ts";
import { aiKeys, env, must, serveUser } from "../_shared/server.ts";

const HISTORY = 30;

serveUser(async ({ user, db, body }) => {
  const message = readMessage(body.message);
  let chatId = body.chatId;
  if (chatId !== undefined) {
    if (typeof chatId !== "string" || !/^[0-9a-f-]{36}$/i.test(chatId)) throw new UserError("That chat doesn't exist.", 404);
    const own = must(await db.from("chats").select("chat_id").eq("chat_id", chatId).eq("user_id", user.id).maybeSingle());
    if (!own) throw new UserError("That chat doesn't exist.", 404);
  }

  const allowed = must(await db.rpc("claim_plan", { p_user: user.id, p_limit: DAILY_MESSAGE_LIMIT }));
  if (!allowed) throw new UserError(`You've reached today's limit of ${DAILY_MESSAGE_LIMIT} messages. Try again tomorrow.`, 429);
  const profile = must(await db.from("profiles").select("full_name").eq("user_id", user.id).single());

  // What was said before, with the result of any call, so Relay can talk about it.
  const turns: ChatTurn[] = [];
  if (chatId) {
    const earlier = must(await db.from("messages")
      .select("sender, body, calls (business_name, status, mode, outcome, summary)")
      .eq("chat_id", chatId).order("message_id", { ascending: false }).limit(HISTORY)) ?? [];
    for (const item of earlier.reverse() as Record<string, any>[]) {
      const call = item.calls;
      const record = call
        ? `\n[Call record: ${call.business_name}, ${call.mode === "practice" ? "practice call, nobody was really called, " : ""}${call.status}${call.outcome ? `, ${call.outcome}: ${call.summary}` : ""}]`
        : "";
      turns.push({ sender: item.sender, body: item.body + record });
    }
  }
  turns.push({ sender: "user", body: message });

  // Ask the AI before saving, so a failed reply doesn't leave half a conversation.
  const placesKey = env("GOOGLE_PLACES_API_KEY");
  const answer = await chat(aiKeys(), profile!.full_name, turns, undefined, !!placesKey);
  let callId: string | null = null;
  if (answer.ready) {
    const userMessages = turns.filter((turn) => turn.sender === "user").map((turn) => turn.body);
    const plan = await planCall(aiKeys(), profile!.full_name, { task: answer.task, businessName: answer.businessName, brief: answer.brief });
    const typed = phoneFromChat(answer.phoneNumber, userMessages);
    const choices = plan.purpose === "personal" ? null : await choicesFor(placesKey, answer.search || answer.businessName, typed, !!answer.search);
    const call = must(await db.from("calls").insert({
      user_id: user.id,
      task: answer.task,
      business_name: answer.businessName,
      phone_number: typed,
      number_source: typed ? "typed" : null,
      number_choices: choices,
      opening_line: plan.openingLine,
      instructions: plan.instructions,
      purpose: plan.purpose,
      stated_state: answer.brief.state || null,
    }).select("call_id").single());
    callId = call!.call_id;
  }

  if (chatId) {
    must(await db.from("chats").update({ brief: answer.brief }).eq("chat_id", chatId).eq("user_id", user.id));
  } else {
    const title = message.length > 60 ? `${message.slice(0, 57)}...` : message;
    chatId = must(await db.from("chats").insert({ user_id: user.id, title, brief: answer.brief }).select("chat_id").single())!.chat_id;
  }
  must(await db.from("messages").insert([
    { chat_id: chatId, user_id: user.id, sender: "user", body: message, call_id: null },
    { chat_id: chatId, user_id: user.id, sender: "relay", body: answer.reply, call_id: callId },
  ]));
  return { chatId };
});
