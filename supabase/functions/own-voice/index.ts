// The user's own voice: agree and get a text to read, make the copy from the recording, hear it, and delete it.
import { deleteCopy, makeCopy, ownVoiceSound, wordsIn } from "../_shared/elevenlabs.ts";
import { copyOf, elevenKey, forgetOwnVoice, mayCopyVoice, newWords, readAloud, wrongWith } from "../_shared/own-voice.ts";
import { DAILY_VOICE_LIMIT, isOwner, openingLine, UserError } from "../_shared/rules.ts";
import { env, googleEmail, must, serveUser } from "../_shared/server.ts";
import { toBase64 } from "../_shared/voice.ts";
import { withCopiedVoice } from "../_shared/voices.ts";

const TRIES_A_DAY = 5;
const MINUTES_TO_READ = 15;
const MOST_LETTERS = 8_000_000; // About 6 MB of sound.

serveUser(async ({ user, db, body }) => {
  const made = await copyOf(db, user.id);
  if (body.action === "status") {
    const owner = isOwner(googleEmail(user), env("REAL_CALLER_EMAILS"));
    return { open: mayCopyVoice(user), made: made !== null, needsKey: owner && !elevenKey() };
  }
  // Deleting always works, also for an account that may not use it anymore.
  if (body.action === "delete") {
    await forgetOwnVoice(db, user.id);
    return { made: false };
  }
  if (!mayCopyVoice(user)) throw new UserError("Your account can't use your own voice yet.", 403);

  if (body.action === "start") {
    if (body.agreed !== true) throw new UserError("Check the box first.");
    const words = newWords();
    if (!must(await db.rpc("claim_own_voice", { p_user: user.id, p_words: words, p_limit: TRIES_A_DAY }))) throw new UserError("You've tried enough times today. Try again tomorrow.", 429);
    return { text: readAloud(words) };
  }

  if (body.action === "make") {
    const { audio, type } = body;
    if (typeof audio !== "string" || !audio || audio.length > MOST_LETTERS || typeof type !== "string" || !/^audio\/[\w.+-]+/.test(type)) throw new UserError("Send a recording of up to 2 minutes.");
    // The words work once, so two requests can't both make a copy.
    const row = must(await db.from("own_voices").select("words, words_at").eq("user_id", user.id).maybeSingle());
    const fresh = row?.words && Date.now() - Date.parse(row.words_at) < MINUTES_TO_READ * 60_000;
    const claimed = fresh && must(await db.from("own_voices").update({ words: null }).eq("user_id", user.id).eq("words", row.words).select("user_id"))?.length;
    if (!claimed) throw new UserError("That text is too old. Start again to get a new one.", 409);
    const recording = new Blob([Uint8Array.from(atob(audio), (letter) => letter.charCodeAt(0))], { type: type.split(";")[0] });
    const wrong = wrongWith(await wordsIn(elevenKey(), recording), row.words);
    if (wrong) throw new UserError(wrong);

    // The new copy replaces the old one, so ElevenLabs never keeps two.
    if (made) {
      await deleteCopy(elevenKey(), made);
      must(await db.from("own_voices").update({ voice_id: null }).eq("user_id", user.id));
    }
    const voiceId = await makeCopy(elevenKey(), `Relay ${user.id}`, recording);
    const saved = await db.from("own_voices").update({ voice_id: voiceId }).eq("user_id", user.id).select("user_id").maybeSingle();
    if (saved.error || !saved.data) { // The account may be gone. Then nobody could delete this copy later.
      await deleteCopy(elevenKey(), voiceId);
      throw new Error(saved.error?.message ?? "No row for the voice.");
    }
    return { made: true };
  }

  if (body.action === "hear") {
    if (!made) throw new UserError("Record your voice first.", 404);
    if (!must(await db.rpc("claim_voice", { p_user: user.id, p_limit: DAILY_VOICE_LIMIT }))) throw new UserError("You've used today's natural voices.", 429);
    const { full_name } = must(await db.from("profiles").select("full_name").eq("user_id", user.id).single())!;
    const words = withCopiedVoice(openingLine(full_name, "I'd like to book a table for four this Friday at seven."));
    return { audio: toBase64(await (await ownVoiceSound(elevenKey(), made, words, "mp3_44100_64")).arrayBuffer()) };
  }
  throw new UserError("Choose status, start, make, hear or delete.");
});
