package com.relay.phone

import java.io.ByteArrayOutputStream
import java.util.concurrent.Future

private const val CHECK_MS = 500
private const val QUIET_MS = 900
private const val BEFORE = 20 // Frames from before they started, so the first word isn't cut.

private val LISTENING = setOf("uh", "huh", "um", "mm", "hm", "hmm", "mhm", "mmhmm", "ah", "oh", "yes", "yeah", "yep", "ok", "okay", "right", "sure", "i", "see")

private fun wordsOf(text: String) = Regex("[a-z0-9']+").findAll(text.lowercase()).map { it.value }.toList()

/** True for real words. "Uh-huh" only means they're listening, and Relay's own words are an echo. */
fun isInterruption(heard: String, said: String): Boolean {
    val own = wordsOf(said).toSet()
    return wordsOf(heard).any { it !in LISTENING && it !in own }
}

/** Notices when the other person talks while Relay is talking. Only words count, so noise never stops Relay. */
class TalkOver(private val said: String, private val canInterrupt: Boolean = true, private val level: Level = Level(), private val understand: (ByteArray) -> Future<String>) {
    /** What they're saying right now, so Relay hears it from the start. */
    val sound = ArrayDeque<ByteArray>()
    private var check: Future<String>? = null
    private var time = 0; private var loud = 0; private var talking = false; private var lastTalk = 0; private var checked = 0; private var empty = 0

    /** Takes the next 20 milliseconds of their voice. Returns true when Relay should stop talking. */
    fun interrupts(frame: ByteArray): Boolean {
        time += 20
        val talk = level.isTalk(loudness(frame))
        sound.add(frame)
        if (!talking) {
            if (sound.size > BEFORE) sound.removeFirst()
            loud = if (talk) loud + 1 else maxOf(0, loud - 1)
            if (loud < 5) return false
            talking = true; lastTalk = time; checked = time; empty = 0
            return false
        }
        if (talk) lastTalk = time
        check?.takeIf { it.isDone }?.let {
            check = null
            val words = runCatching { it.get() }.getOrDefault("") // A problem with one check isn't a reason to lose the call.
            if (isInterruption(words, said)) return true
            empty = if (words.isEmpty()) empty + 1 else 0
        }
        if (check == null) {
            if (time - lastTalk >= QUIET_MS && (checked > lastTalk || !canInterrupt)) { talking = false; loud = 0; while (sound.size > BEFORE) sound.removeFirst() }
            else if (canInterrupt && time - checked >= nextCheck(CHECK_MS, empty)) { checked = time; check = understand(all()) }
        }
        return false
    }

    /** What they were still saying when Relay finished, or nothing. It keeps only the last [longestMs]. */
    fun unfinished(longestMs: Int): List<ByteArray> = if (talking) sound.takeLast(longestMs / 20) else emptyList()

    private fun all() = ByteArrayOutputStream().also { sound.forEach(it::write) }.toByteArray()
}
