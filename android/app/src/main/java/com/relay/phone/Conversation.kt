package com.relay.phone

/** What a conversation needs from the phone line. */
interface Line {
    /** Null when the call ended first. */
    fun whoAnswered(): Answer?
    /** Says the words, and waits until they were said or, if they [canInterrupt], until the other person talks over them. */
    fun say(words: String, canInterrupt: Boolean = false)
    /** What the other person said, "" when they said nothing, or null when the call ended. */
    fun hear(): String?
}

/** How a call ended: what the app shows, and the reason for the website if nobody talked. */
data class End(val message: String, val reason: String? = null)

val OVER = End("The call is over.")
val VOICEMAIL = End("Voicemail answered, so Relay hung up without leaving a message.", "voicemail")
val SCREENED = End("Their phone asked who was calling. Relay told it, but nobody picked up.", "screening")

/**
 * One whole call. The intro says it's an AI and why it calls. The opening is the intro plus the question about notes,
 * and a person always hears all of it first, even if they talk over it.
 */
fun converse(line: Line, intro: String, opening: String, ask: (String) -> Reply): End {
    var answer = line.whoAnswered() ?: return OVER
    if (answer == Answer.SCREENING) answer = answerScreening(line, intro) ?: return SCREENED
    if (answer == Answer.VOICEMAIL) return VOICEMAIL
    if (answer == Answer.SCREENING) return SCREENED
    line.say(opening)
    var silences = 0
    var talked = false
    while (true) {
        val heard = line.hear() ?: return OVER
        if (heard.isEmpty()) {
            if (++silences > 1) {
                line.say("I can't hear anyone, so I'll hang up now. Goodbye.")
                return End("The other person stopped answering, so Relay hung up.")
            }
            line.say("Sorry, I didn't hear you. Are you still there?", canInterrupt = true)
            continue
        }
        silences = 0
        if (!talked && surelyVoicemail(heard)) return VOICEMAIL // A greeting that started slowly.
        talked = true
        val reply = try {
            ask(heard)
        } catch (e: java.io.IOException) {
            line.say("Sorry, something went wrong on my side. Goodbye.")
            return End("Relay lost its connection: ${e.message}")
        }
        line.say(reply.words, canInterrupt = !reply.finished)
        if (reply.finished) return OVER
    }
}

/** Tells the phone who is calling and why, then waits for a person. Null when the call ended first. */
private fun answerScreening(line: Line, intro: String): Answer? {
    line.say(intro)
    var asked = 1
    var silences = 0
    while (true) {
        val heard = line.hear() ?: return null
        val kind = kindOf(heard)
        when {
            heard.isEmpty() -> if (++silences >= 6) return Answer.SCREENING
            kind == Answer.VOICEMAIL -> return kind
            kind == Answer.SCREENING -> if (++asked > 3) return kind else line.say(intro)
            !saysWait(heard) -> return Answer.PERSON
        }
    }
}
