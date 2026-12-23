// Checks that Google accepts Relay's live voice settings, without a phone: npm run test:live
// It makes one key for one conversation, says a line in text, and waits for Relay's voice. It uses made-up people.
import { liveKey } from "../supabase/functions/_shared/live.ts";

const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.error("This test needs a Gemini key. Copy supabase/functions/.env.example to supabase/functions/.env and fill in GEMINI_API_KEY. Git ignores that file.");
  process.exit(1);
}
const intro = "Hi, I'm an AI assistant calling on behalf of Dana. I'd like to book a table.";
const call = {
  opening_line: intro, instructions: "Book a table for 4 on Friday at 7pm. 7:30pm also works. Done means a confirmed time.",
  transcript: `Relay: ${intro} Is it OK if I take written notes on this call?`, phone_number: "+13105550123", purpose: "appointment",
};
const token = await liveKey(key, call, "Zoey").catch((problem) => { console.error(`Google refused the key: ${problem.message}`); process.exit(1); });
console.log("Google made a key for one conversation.");

const socket = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(token)}`);
socket.binaryType = "arraybuffer";
let asked = 0; let sound = 0; let words = "";
const stop = (good, message) => { console.log(message); process.exit(good ? 0 : 1); };
setTimeout(() => stop(false, "Google didn't answer in 25 seconds."), 25_000);
socket.onopen = () => socket.send(JSON.stringify({ setup: { model: "models/gemini-live-1" } }));
socket.onclose = ({ code, reason }) => stop(false, `Google closed the connection: ${code} ${reason}`);
socket.onmessage = ({ data }) => {
  const message = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data));
  if (message.setupComplete) {
    asked = Date.now();
    socket.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: '[They answered: "Yes, sure". They agreed to notes. Now go on with the call.]' }] }], turnComplete: true } }));
  }
  const content = message.serverContent ?? {};
  for (const part of content.modelTurn?.parts ?? []) {
    if (part.inlineData && !sound) console.log(`The first sound came after ${Date.now() - asked} ms (${part.inlineData.mimeType}).`);
    sound += Buffer.from(part.inlineData?.data ?? "", "base64").length;
  }
  words += content.outputTranscription?.text ?? "";
  if (content.turnComplete) stop(sound > 0 && words !== "", `Relay said, in ${(sound / 48_000).toFixed(1)} seconds: ${words}`);
};
