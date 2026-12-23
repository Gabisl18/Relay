package com.relay.phone

import java.util.Base64
import org.json.JSONArray
import org.json.JSONObject

/** The connection to Google's live voice. */
interface Link {
    /** True when Google is ready to listen. */
    val ready: Boolean
    /** Why it stopped working, or null. */
    val problem: String?
    /** The next message from Google, or null when there's none now. */
    fun next(): JSONObject?
    fun send(message: JSONObject)
    fun close()
}

/** Where the live voice talks: the call's sound. */
interface Speaking {
    fun say(sound: ByteArray)
    fun left(): Int
    fun stop()
}

class Said(val byRelay: Boolean, val words: String)

sealed interface LiveEnd {
    class Over(val end: End) : LiveEnd
    /** The live voice stopped working. These words of the other person don't have an answer yet. */
    class Failed(val unanswered: String, val why: String) : LiveEnd
}

/**
 * A conversation where Google's live model listens and talks by itself. Code still decides when the call ends, and keeps
 * the words. Call [tick] with every 20 milliseconds of the other person's sound.
 */
class LiveTalk(private val link: Link, private val speaking: Speaking, private val start: Long, agreed: String, private val save: (Said) -> Unit) {
    private var changer = Resampler(24_000)
    private var waitingSound = ByteArray(0) // Google wants pieces of 40 milliseconds.
    private var theirs = agreed
    private var saved = true // The server already has the words that agreed to notes.
    private var after = "" // They started to talk before Relay finished.
    private var ours = ""
    private var oursSince = 0L
    private var cut = false
    private var askedAt: Long? = start // When Google should have started to answer. Null when nobody waits for it.
    private var active = start // The last time someone talked.
    private var talks = false
    private var asked = false // Relay already asked if they are still there.
    private var lastWords = false // The call ends after the next thing Relay says.
    private var endBy = start + LONGEST_MS
    private var ending = false
    private var nearlyOver = false
    private var failed = false

    init { tell("[They answered: \"$agreed\". They agreed to notes. Now go on with the call.]") }

    private fun tell(words: String) = link.send(JSONObject().put("clientContent", JSONObject()
        .put("turns", JSONArray().put(JSONObject().put("role", "user").put("parts", JSONArray().put(JSONObject().put("text", words)))))
        .put("turnComplete", true)))

    private fun lastWords(now: Long, why: String? = null) {
        lastWords = true
        endBy = minOf(endBy, now + 12_000)
        why?.let(::tell)
    }

    /** Null while the conversation goes on. */
    fun tick(frame: ByteArray?, now: Long): LiveEnd? {
        while (true) read(link.next() ?: break, now)
        link.problem?.let { return failed(it) }
        frame?.let { listen(it) }
        if (speaking.left() > 0) active = now
        if (now >= endBy) return over(if (now - start >= LONGEST_MS) "The call took 10 minutes, so Relay ended it." else OVER.message)
        if (ending && speaking.left() == 0 && now - active >= 700) return over(OVER.message)
        if (now - (askedAt ?: now) > PATIENCE_MS) return failed("no answer from Google")
        if (!nearlyOver && now - start > LONGEST_MS - 30_000) { nearlyOver = true; tell("[Time is almost up. Finish the call politely in one or two sentences.]") }
        if (!ending && !lastWords && now - active > QUIET_MS) {
            active = now
            askedAt = now
            if (asked) lastWords(now, "[Still nobody answers. Say that you can't hear anyone and hang up now.]") else tell("[They have been quiet for a while. Ask once if they are still there.]")
            asked = true
        }
        return null
    }

    private fun listen(frame: ByteArray) {
        waitingSound += frame
        if (waitingSound.size < FRAME * 2) return
        link.send(JSONObject().put("realtimeInput", JSONObject().put("audio", JSONObject().put("mimeType", "audio/pcm;rate=$RATE").put("data", Base64.getEncoder().encodeToString(waitingSound)))))
        waitingSound = ByteArray(0)
    }

    private fun read(message: JSONObject, now: Long) {
        val content = message.optJSONObject("serverContent") ?: return
        content.optJSONObject("inputTranscription")?.optString("text")?.takeIf { it.isNotEmpty() }?.let { heard(it, now) }
        if (content.optBoolean("interrupted")) {
            cut = true
            silence()
        }
        content.optJSONObject("modelTurn")?.optJSONArray("parts")?.let { parts ->
            for (i in 0 until parts.length()) {
                val data = parts.getJSONObject(i).optJSONObject("inlineData")?.optString("data").orEmpty()
                val sound = Base64.getDecoder().decode(data)
                if (sound.size <= 4) continue // Sometimes Google starts with a tiny empty piece.
                talks = true
                askedAt = null
                active = now
                speaking.say(changer.add(sound))
            }
        }
        content.optJSONObject("outputTranscription")?.optString("text")?.takeIf { it.isNotEmpty() }?.let {
            if (ours.isEmpty()) oursSince = now
            ours += it
            askedAt = null
        }
        if (content.optBoolean("waitingForInput")) askedAt = null
        if (content.optBoolean("turnComplete")) finishTurn(now)
    }

    private fun heard(words: String, now: Long) {
        active = now
        asked = false
        if (ending && !lastWords && NOT_YET.containsMatchIn(words)) { ending = false; silence() }
        if (!talks && speaking.left() > 0 && !ending) silence() // Google thinks Relay is done, but they can't have heard all of it.
        // The words of one turn can come a little after Relay started to answer them.
        if (ours.isNotEmpty() && now - oursSince > 1_000) after += words
        else { if (saved) { theirs = ""; saved = false }; theirs += words; if (ours.isEmpty()) askedAt = now }
        if (STOP.containsMatchIn(theirs) || STOP.containsMatchIn(after)) lastWords(now)
    }

    private fun silence() {
        speaking.stop()
        changer = Resampler(24_000)
    }

    private fun finishTurn(now: Long) {
        val words = ours.trim()
        if (!cut) speaking.say(toBytes(changer.end()))
        changer = Resampler(24_000)
        keep()
        if (words.isNotEmpty() && !cut && (lastWords || GOODBYE.containsMatchIn(words))) ending = true
        cut = false
        talks = false
        askedAt = if (theirs.isNotBlank() && !saved) now else null
    }

    /** Gives the words of this turn to the server, theirs first. */
    private fun keep() {
        if (!saved && theirs.isNotBlank()) save(Said(false, theirs.trim()))
        if (ours.isNotBlank()) save(Said(true, ours.trim()))
        theirs = after
        saved = false
        after = ""
        ours = ""
    }

    private fun over(message: String) = LiveEnd.Over(End(message))

    /** Keeps the last words, also when they hung up in the middle of a sentence. */
    fun finish() {
        if (failed) return
        keep()
        keep()
    }

    private fun failed(why: String): LiveEnd {
        failed = true
        if (ours.isNotBlank()) keep()
        return LiveEnd.Failed(theirs.trim(), why)
    }

    companion object {
        const val LONGEST_MS = 10 * 60_000L
        const val PATIENCE_MS = 6_000L
        const val QUIET_MS = 12_000L
        private val GOODBYE = Regex("goodbye\\W*$", RegexOption.IGNORE_CASE)
        /** After Relay said goodbye. A "thanks, bye" doesn't keep the call going. */
        private val NOT_YET = Regex("\\b(?:wait|hold on|one more|actually|before you go)\\b|\\?", RegexOption.IGNORE_CASE)
        /** Clear requests only. "I don't want onions" isn't one. */
        private val STOP = Regex("\\b(?:stop calling|hang up|(?:don't|do not) (?:ever )?call|leave me alone|remove me|take me off|wrong number|not interested)\\b", RegexOption.IGNORE_CASE)
    }
}
