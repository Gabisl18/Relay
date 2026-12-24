// Recognizes who picked up a call through Twilio. The phone app has the same words in Greeting.kt.
// Relay speaks first on these calls, so only words that people don't say count. "She's not available" could be a person.

const MACHINE = /\b(?:(?:after|at) the (?:tone|beep)|voice ?mail(?:box)?|mailbox|voice messaging)\b/i;
export const isVoicemail = (heard: string) => MACHINE.test(heard);

const SCREEN = /\b(?:(?:say|state|record|give) your name|reason (?:for|you're|you are) call(?:ing|ed)|if (?:this|the) person(?: is|'s) available|screening)\b/i;
/** Some phones ask who is calling before they ring. Relay talks at the same time, so it may hear only the end of the question. */
export const isScreening = (heard: string) => SCREEN.test(heard) && !/\bleave\b/i.test(heard);

const WAIT = /\b(?:stay on the line|please (?:wait|hold|stay)|hold (?:on|please|the line)|hang on|(?:one|just a) (?:moment|second|sec|minute)|see if (?:they|he|she)(?:'s|'re| is| are)|connecting (?:you|your call))\b/i;
const NOT_WAIT = /\?|\b(?:who|what|why|how|yes|yeah|yep|yup|sure|press|not interested|no thanks?)\b/i;
/** "Please stay on the line." A question or a yes needs an answer instead. */
export const asksToWait = (heard: string) => WAIT.test(heard.replace(/[’‘]/g, "'")) && !NOT_WAIT.test(heard);
/** A phone that passed on Relay's words may only say thanks. */
export const onlyThanks = (heard: string) => /^(?:ok(?:ay)?\W+)?thank(?:s| you)\W*$/i.test(heard);
/** After a phone asked who is calling, these words mean that nobody will pick up. */
export const offersMessage = (heard: string) => /\b(?:leave|record) (?:a|your) message\b/i.test(heard) && !heard.includes("?");
/** Someone who already knows that they don't want to talk shouldn't hear the opening again. */
export const refuses = (heard: string) => asksNotToCall(heard) || /^(?:no|stop)\W*$|\b(?:not interested|no thanks?|wrong number)\b/i.test(heard);

const HELLO = /^\W*(?:(?:oh|um|uh|yes|yeah)\W+)?(?:(?:hi|hello|hey|hiya|good (?:morning|afternoon|evening)|(?:is )?any(?:one|body) there|are you there)(?: there)?\W*)+$/i;
/** "Hello? Hello?" Nothing else, so it says nothing about notes. */
export const onlySaysHello = (heard: string) => HELLO.test(heard);

/** What Relay says while it waits. */
export const HOLDING = ["Thank you, I'll hold.", "I'm still here."];
export const NOBODY_CAME = "Relay was asked to wait, and nobody came to the phone. Many phones ask unknown callers who they are. If you know this person, ask them to save the number.";

/** The call ended in a company's phone menu, or while Relay was on hold after it. */
export const NO_PERSON = "Relay reached a phone menu, but not a person.";

export const VOICEMAIL_ANSWERED = "Voicemail answered, so Relay hung up. The start of Relay's opening may be on it. No minutes were used.";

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
