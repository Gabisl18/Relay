// Recognizes who picked up a call through Twilio. The phone app has the same words in Greeting.kt.
// Relay speaks first on these calls, so only words that people don't say count. "She's not available" could be a person.

const MACHINE = /\b(?:(?:after|at) the (?:tone|beep)|voice ?mail(?:box)?|mailbox|voice messaging)\b/i;
export const isVoicemail = (heard: string) => MACHINE.test(heard);

const SCREEN = /\b(?:(?:say|state|record|give) your name|reason (?:for|you're|you are) call(?:ing|ed)|screening)\b/i;
/** Some phones ask who is calling before they ring. */
export const isScreening = (heard: string) => SCREEN.test(heard) && !/\bleave\b/i.test(heard);

export const VOICEMAIL_ANSWERED = "Voicemail answered, so Relay hung up. The start of Relay's opening may be on it. Your credit was returned.";

/** A clear request never to be called again. "Don't call before nine" and "I'm not interested" aren't one. */
const NO_MORE_CALLS = new RegExp([
  "stop calling",
  "(?:don't|do not|never|not to) (?:ever )?call (?:me |us |here |this (?:number|phone) |my (?:number|phone) )?(?:again|any ?more|ever)",
  "(?:(?:don't|do not) ever|never) call (?:me|us|here|this number)",
  "(?:take|remove) (?:me|us|my number|our number|this number) (?:off|from) (?:your|the|this|that|any)(?: \\w+)? list",
  "(?:remove|delete|lose|forget) (?:my|our|this) (?:phone )?number",
  "do[- ]not[- ]call list",
].map((words) => `\\b${words}\\b`).join("|"), "i");
export const asksNotToCall = (heard: string) => NO_MORE_CALLS.test(heard.replace(/[’‘]/g, "'"));
