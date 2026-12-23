// Saves which voice Relay uses for this user, on the website and in the phone app.
import { copyOf, mayCopyVoice } from "../_shared/own-voice.ts";
import { UserError } from "../_shared/rules.ts";
import { must, serveUser } from "../_shared/server.ts";
import { findVoice, OWN_VOICE } from "../_shared/voices.ts";

serveUser(async ({ user, db, body }) => {
  let voice = body.voice === null ? null : findVoice(body.voice)?.name;
  if (body.voice === OWN_VOICE) {
    if (!mayCopyVoice(user) || !await copyOf(db, user.id)) throw new UserError("Record your voice first.", 403);
    voice = OWN_VOICE;
  }
  if (voice === undefined) throw new UserError("Choose one of the voices on the list.");
  must(await db.from("profiles").update({ voice }).eq("user_id", user.id).select("user_id").single());
  return { voice };
});
