package com.relay.phone

import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import kotlin.concurrent.thread

/** What a conversation needs from the phone line. */
interface Line {
    /** Null when the call ended first. */
    fun whoAnswered(): Answer?
    /**
     * Says the words, and waits until they were said. True if they [canInterrupt] and the other person talked over them.
     * With [finish], Relay says all of it anyway, and then listens to what they said.
     */
    fun say(words: String, canInterrupt: Boolean = false, finish: Boolean = false): Boolean
    /** What the other person said, "" when they said nothing, or null when the call ended. */
    fun hear(): String?
    /** After they agreed to notes with these words, the live voice talks until the call ends. Null when there is none. */
    fun live(agreed: String): LiveEnd? = null
    /** Changes how the sound reaches the call. False when the phone refuses, or the call ended. */
    fun use(way: Way): Boolean = false
}

/** How a call ended: what the app shows, and the reason for the website if nobody talked. */
data class End(val message: String, val reason: String? = null)

val OVER = End("The call is over.")
val VOICEMAIL = End("Voicemail answered, so Relay hung up without leaving a message.", "voicemail")
val STOPPED = End("They asked Relay to stop, so it apologized and hung up.", "stopped")
val NO_NOTES = End("They didn't want notes, so Relay kept none and hung up.")
val SCREENED = End("Their phone asked who was calling. Relay told it, but nobody picked up.", "screening")

/**
 * One whole call. The intro says it's an AI and why it calls. The opening is the intro plus the question about notes.
 */
fun converse(line: Line, intro: String, opening: String, ask: (String) -> Reply): End {
    waitForPerson(line, intro)?.let { return it }
    sayOpening(line, Opening(intro, opening))?.let { return it }
    var silences = 0
    var talked = false
    var liveTried = false
    var unanswered = "" // The live voice stopped before it answered these words.
    while (true) {
        val heard = unanswered.ifEmpty { line.hear() ?: return OVER }
        unanswered = ""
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
            answer(line, heard, ask)
        } catch (e: java.io.IOException) {
            line.say("Sorry, something went wrong on my side. Goodbye.")
            return End("Relay lost its connection: ${e.message}")
        }
        if (reply.words.isNotEmpty()) line.say(reply.words, canInterrupt = !reply.finished)
        if (reply.finished) return OVER
        if (reply.agreed && !liveTried) {
            liveTried = true
            when (val result = line.live(heard)) {
                is LiveEnd.Over -> return result.end
                is LiveEnd.Failed -> unanswered = result.unanswered
                null -> if (reply.words.isEmpty()) unanswered = heard
            }
        }
    }
}

/** Null when the person heard the opening, or how the call ended. What they say over it isn't sent or saved. */
private fun sayOpening(line: Line, opening: Opening): End? {
    var next = opening.ai
    var cuts = 0
    // After two interruptions it says the reason to the end, so the call can't go in circles.
    while (next.isNotEmpty()) {
        if (!line.say(next, canInterrupt = cuts < 2, finish = next == opening.ai)) {
            if (next != opening.ai) break
            next = opening.reason
            continue
        }
        cuts++
        val heard = line.hear() ?: return OVER
        if (surelyVoicemail(heard)) return VOICEMAIL
        if (Opening.asksToStop(heard)) {
            line.say(SORRY)
            return STOPPED
        }
        next = opening.after(heard)
    }
    if (opening.notes.isNotEmpty()) line.say(opening.notes)
    return null
}

/** The AI is sometimes slow. "One moment" is better than silence. */
private fun answer(line: Line, heard: String, ask: (String) -> Reply): Reply {
    val reply = FutureTask { ask(heard) }
    thread(name = "relay-ask", block = reply::run)
    try {
        return try { reply.get(PATIENCE_MS, TimeUnit.MILLISECONDS) } catch (e: TimeoutException) {
            line.say(MOMENT)
            reply.get()
        }
    } catch (e: ExecutionException) {
        throw e.cause ?: e
    }
}

private const val PATIENCE_MS = 2_000L
const val MOMENT = "One moment, please."
const val SORRY = "Okay, I'm sorry to bother you. Goodbye."
val CHECK_OVER = End("The sound check is over.")
const val CHECKED = "That was the whole sound check. Thank you, and goodbye."

/** Says a number in every way the phone allows. Only the other person knows which ones they heard. */
fun checkSound(line: Line, intro: String): End {
    waitForPerson(line, intro)?.let { return it }
    val said = Way.entries.filter { way -> line.use(way).also { if (it) line.say(way.words) } }
    if (said.isEmpty()) return OVER
    line.say(CHECKED)
    return CHECK_OVER
}

/** Null when a person answered, or how the call ended. */
private fun waitForPerson(line: Line, intro: String): End? {
    var answer = line.whoAnswered() ?: return OVER
    if (answer == Answer.SCREENING) answer = answerScreening(line, intro) ?: return SCREENED
    return when (answer) {
        Answer.VOICEMAIL -> VOICEMAIL
        Answer.SCREENING -> SCREENED
        Answer.PERSON -> null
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
