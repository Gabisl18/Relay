package com.relay.phone

/** What a conversation needs from the phone line. */
interface Line {
    /** Null when the call ended first. */
    fun whoAnswered(): Answer?
    /** Says the words, and waits until they were said. */
    fun say(words: String)
    /** What the other person said, "" when they said nothing, or null when the call ended. */
    fun hear(): String?
}

const val OVER = "The call is over."
const val VOICEMAIL = "Voicemail answered, so Relay hung up without leaving a message."

/** One whole call. The opening says it's an AI, and always comes first. Returns what to show the user. */
fun converse(line: Line, opening: String, ask: (String) -> Reply): String {
    when (line.whoAnswered()) {
        null -> return OVER
        Answer.VOICEMAIL -> return VOICEMAIL
        Answer.PERSON -> line.say(opening)
    }
    var silences = 0
    while (true) {
        val heard = line.hear() ?: return OVER
        if (heard.isEmpty()) {
            if (++silences > 1) {
                line.say("I can't hear anyone, so I'll hang up now. Goodbye.")
                return "The other person stopped answering, so Relay hung up."
            }
            line.say("Sorry, I didn't hear you. Are you still there?")
            continue
        }
        silences = 0
        val reply = try {
            ask(heard)
        } catch (e: java.io.IOException) {
            line.say("Sorry, something went wrong on my side. Goodbye.")
            return "Relay lost its connection: ${e.message}"
        }
        line.say(reply.words)
        if (reply.finished) return OVER
    }
}
