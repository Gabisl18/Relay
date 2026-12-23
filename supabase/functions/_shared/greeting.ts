// Recognizes who picked up a call through Twilio. The phone app has the same words in Greeting.kt.
// Relay speaks first on these calls, so only words that people don't say count. "She's not available" could be a person.

const MACHINE = /\b(?:(?:after|at) the (?:tone|beep)|voice ?mail(?:box)?|mailbox|voice messaging)\b/i;
export const isVoicemail = (heard: string) => MACHINE.test(heard);

const SCREEN = /\b(?:(?:say|state|record|give) your name|reason (?:for|you're|you are) call(?:ing|ed)|screening)\b/i;
/** Some phones ask who is calling before they ring. */
export const isScreening = (heard: string) => SCREEN.test(heard) && !/\bleave\b/i.test(heard);

export const VOICEMAIL_ANSWERED = "Voicemail answered, so Relay hung up. The start of Relay's opening may be on it. Your credit was returned.";
