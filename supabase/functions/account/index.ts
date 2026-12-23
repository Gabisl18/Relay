// The user's own account: agreeing to how the AI is used, reporting a problem, and deleting everything.
import { forgetOwnVoice } from "../_shared/own-voice.ts";
import { payments } from "../_shared/payments.ts";
import { UserError } from "../_shared/rules.ts";
import { must, ownCall, serveUser } from "../_shared/server.ts";

const REPORTS_A_DAY = 20;

serveUser(async ({ user, db, body }) => {
  if (body.action === "agree") {
    must(await db.from("profiles").update({ agreed_at: new Date().toISOString() }).eq("user_id", user.id).is("agreed_at", null));
    return { agreed: true };
  }

  if (body.action === "report") {
    const words = typeof body.words === "string" ? body.words.trim() : "";
    if (!words || words.length > 1000) throw new UserError("Write what went wrong, in up to 1,000 characters.");
    const call = body.callId ? await ownCall(db, user, body.callId) : null;
    const chat = typeof body.chatId === "string" && /^[0-9a-f-]{36}$/i.test(body.chatId)
      ? must(await db.from("chats").select("chat_id").eq("chat_id", body.chatId).eq("user_id", user.id).maybeSingle()) : null;
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count, error } = await db.from("reports").select("*", { count: "exact", head: true }).eq("user_id", user.id).gt("created_at", since);
    if (error) throw new Error(error.message);
    if ((count ?? 0) >= REPORTS_A_DAY) throw new UserError("Thanks. We have many reports from you today, so please send more tomorrow.", 429);
    must(await db.from("reports").insert({ user_id: user.id, words, call_id: call?.call_id ?? null, chat_id: chat?.chat_id ?? null }));
    return { sent: true };
  }

  if (body.action === "delete") {
    const number = must(await db.from("relay_numbers").select("subscription_id").eq("user_id", user.id).neq("status", "ended").maybeSingle());
    const plan = must(await db.from("plans").select("subscription_id").eq("user_id", user.id).eq("ended", false).maybeSingle());
    const going = must(await db.from("calls").select("call_id").eq("user_id", user.id).eq("status", "calling")
      .gt("started_at", new Date(Date.now() - 15 * 60_000).toISOString()).limit(1)) ?? [];
    if (going.length) throw new UserError("A call is still going. Wait until it ends, then delete your account.", 409);
    await forgetOwnVoice(db, user.id); // If ElevenLabs can't delete the copy now, the account stays, so it can be tried again.
    must(await db.from("own_voices").delete().eq("user_id", user.id));
    // Stop the monthly payments first. If that fails, the account stays, so nobody pays for something they can't see.
    // Stripe then tells stripe-webhook, which gives the number back.
    for (const paid of [number, plan]) {
      if (!paid) continue;
      const { stripe } = payments();
      const subscription = await stripe.subscriptions.retrieve(paid.subscription_id);
      if (subscription.status !== "canceled") await stripe.subscriptions.cancel(paid.subscription_id);
    }
    const files = db.storage.from("call-reports");
    for (let round = 0; round < 50; round++) {
      const list = await files.list(user.id, { limit: 100 });
      if (list.error) throw new Error(list.error.message);
      if (!list.data.length) break;
      const removed = await files.remove(list.data.map(({ name }) => `${user.id}/${name}`));
      if (removed.error) throw new Error(removed.error.message);
    }
    const result = must(await db.rpc("delete_account", { p_user: user.id }));
    if (result === "calling") throw new UserError("A call is still going. Wait until it ends, then delete your account.", 409);
    return { deleted: true };
  }

  throw new UserError("Choose agree, report or delete.");
});
