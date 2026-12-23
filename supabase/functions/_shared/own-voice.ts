// Whose voice may be copied, and when a call uses the copy.
import type { SupabaseClient, User } from "npm:@supabase/supabase-js@2";
import { deleteCopy } from "./elevenlabs.ts";
import { isOwner } from "./rules.ts";
import { env, googleEmail, must } from "./server.ts";
import { OWN_VOICE, withCopiedVoice } from "./voices.ts";

export const elevenKey = () => env("ELEVENLABS_API_KEY");

/** Being tested. Relay's owner pays ElevenLabs, so only the owner's accounts can use it, and only once the key is saved. */
export const mayCopyVoice = (user: User) => !!elevenKey() && isOwner(googleEmail(user), env("REAL_CALLER_EMAILS"));

/** ElevenLabs' ID of the user's voice, or null without one. */
export const copyOf = async (db: SupabaseClient, userId: string): Promise<string | null> =>
  must(await db.from("own_voices").select("voice_id").eq("user_id", userId).maybeSingle())?.voice_id ?? null;

/** Decides, before a call starts, whether it uses the copy. Then the first sentence says so. Any problem means the usual voice. */
export async function chooseOwnVoice(db: SupabaseClient, call: Record<string, any>): Promise<void> {
  let own = false;
  try {
    const profile = must(await db.from("profiles").select("voice").eq("user_id", call.user_id).single());
    if (profile?.voice === OWN_VOICE && withCopiedVoice(call.opening_line) !== call.opening_line) {
      const { data } = await db.auth.admin.getUserById(call.user_id);
      own = !!data.user && mayCopyVoice(data.user) && await copyOf(db, call.user_id) !== null;
    }
  } catch (error) {
    console.error("Own voice", error instanceof Error ? error.message : "");
  }
  if (own !== !!call.own_voice) must(await db.from("calls").update({ own_voice: own }).eq("call_id", call.call_id).eq("status", "planned"));
  call.own_voice = own;
}

/** Deletes the copy at ElevenLabs first. If that fails, its ID stays, so it can be tried again. */
export async function forgetOwnVoice(db: SupabaseClient, userId: string): Promise<void> {
  const voiceId = await copyOf(db, userId);
  if (voiceId) await deleteCopy(elevenKey(), voiceId);
  // The row stays, because it counts today's tries. It goes with the account.
  must(await db.from("own_voices").update({ voice_id: null, words: null, agreed_at: null }).eq("user_id", userId));
  must(await db.from("profiles").update({ voice: null }).eq("user_id", userId).eq("voice", OWN_VOICE));
}

// Clear words that speech recognition rarely gets wrong.
const WORDS = ("amber anchor apple bridge button candle castle copper cotton dragon eagle engine forest garden guitar hammer harbor island jacket kitchen " +
  "ladder lemon marble meadow mirror monkey orange paper pencil piano planet pocket rabbit river rocket saddle silver spider summer tiger tunnel velvet violin window winter yellow").split(" ");

/** Five words that are new each time, so an old recording of someone else can't have them. */
export function newWords(): string {
  const left = [...WORDS];
  return Array.from({ length: 5 }, () => left.splice(crypto.getRandomValues(new Uint32Array(1))[0] % left.length, 1)[0]).join(" ");
}

/** What the user reads aloud. It takes about a minute. */
export const readAloud = (words: string) => [
  `This is my own voice, and I let Relay make a copy of it for my calls. Today's words are ${words.split(" ").join(", ")}.`,
  "Hi, how are you? I'm calling because I'd like to book a table for Friday evening. There will be four of us, and one friend can't eat nuts. Would seven o'clock work? If not, eight is fine too, or we could come on Saturday instead.",
  "Oh, that's great, thank you so much! Could you put it under my name? And is there parking nearby, or should we take the train?",
  "One more thing. Last time we sat by the door and it was freezing, so a table further inside would be lovely. Perfect. Thanks again for your help, and have a wonderful day. Goodbye!",
];

const plain = (text: string) => text.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ");

/** Checks that the recording is this text, read now. Returns what is wrong, or null. */
export function wrongWith(heard: string, words: string): string | null {
  const said = plain(heard);
  const list = said.split(" ");
  if (words.split(" ").filter((word) => list.includes(word)).length < 4) return "Relay didn't hear today's five words. Read the whole text, from the start.";
  if (!/\bmy own voice\b/.test(said) || !/\bmake a copy\b/.test(said)) return "Relay didn't hear the first sentence, which says that you allow the copy. Read the whole text, from the start.";
  if (list.length < 90) return "The recording is too short. Read the whole text.";
  return null;
}
