// Saves which voice Relay uses for this user, on the website and in the phone app.
import { UserError } from "../_shared/rules.ts";
import { must, serveUser } from "../_shared/server.ts";
import { findVoice } from "../_shared/voices.ts";

serveUser(async ({ user, db, body }) => {
  const voice = body.voice === null ? null : findVoice(body.voice)?.name;
  if (voice === undefined) throw new UserError("Choose one of the voices on the list.");
  must(await db.from("profiles").update({ voice }).eq("user_id", user.id).select("user_id").single());
  return { voice };
});
