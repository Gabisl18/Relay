package com.relay.phone

import java.io.ByteArrayOutputStream
import java.util.concurrent.Future

private const val CHECK_MS = 700
private const val PREPARE_MS = 300 // Then the phone already turns their words into text, so no time is lost.
private const val QUIET_MS = 900
private const val SHORT_QUIET_MS = 800

private val GOES_ON = Regex("(?:\\b(?:and|or|but|so|because|the|a|an|to|of|for|with|at|on|in|is|my|your|our|if|um|uh|like|then|let me)|\\d)$", RegexOption.IGNORE_CASE)

/** How long it must be quiet before Relay talks. Someone who stops after "and" or a number usually goes on. */
fun quietNeeded(words: String) = if (GOES_ON.containsMatchIn(words)) 1_200 else SHORT_QUIET_MS

/**
 * Tells talk from the usual noise on the line. The quietest recent sound is the noise, so one call uses one of these.
 * In very loud noise everything counts as talk, and then the words decide.
 */
class Level {
    private var noise = 100.0

    fun isTalk(loudness: Int): Boolean {
        noise = if (loudness < noise) maxOf(loudness.toDouble(), 20.0) else minOf(noise * 1.005, 1_500.0)
        return loudness > maxOf(TALKING.toDouble(), noise * 2)
    }
}

/** After two checks without words it's probably noise. The phone's recognizer fails if it gets too much of that, so look less often. */
fun nextCheck(usual: Int, empty: Int) = usual shl (empty - 1).coerceIn(0, 2)

/**
 * Listens to one turn of the other person. The turn ends when it's quiet, or when no new words come. So it also works
 * in a noisy room, where it's never quiet.
 */
class Turns(private val next: () -> ByteArray?, private val level: Level = Level(), private val understand: (ByteArray) -> Future<String>) {
    /** How the last turn went, without its words. */
    var note = ""
        private set

    /**
     * Returns the words, "" when nobody said anything for [waitMs], or null when the call ended.
     * It stops early at [longestMs], or as soon as the words are [enough].
     */
    fun listen(waitMs: Int, longestMs: Int, needed: (String) -> Int = { QUIET_MS }, enough: (String) -> Boolean = { false }): String? {
        val before = ArrayDeque<ByteArray>() // A little sound from before they started, so the first word isn't cut.
        var sound = ByteArrayOutputStream()
        var check: Future<String>? = null
        var all: Future<String>? = null // The words of everything they said, prepared during a pause.
        var time = 0; var start = -1; var loud = 0; var quiet = 0; var checked = 0; var last = ""; var same = 0; var noWords = 0; var loudest = 0

        fun done(text: String, why: String) = text.also { note = "turn: $why after $time ms, loudest $loudest, ${text.length} letters" }
        fun waitAgain() { start = -1; loud = 0; check = null; all = null; before.clear() }

        while (true) {
            val frame = next() ?: return null
            time += 20
            val loudness = loudness(frame)
            loudest = maxOf(loudest, loudness)
            val talk = level.isTalk(loudness)
            if (start < 0) {
                before.add(frame)
                if (before.size > 20) before.removeFirst()
                loud = if (talk) loud + 1 else maxOf(0, loud - 1)
                if (loud >= 5) {
                    start = time; checked = time; quiet = 0; last = ""; same = 0; noWords = 0
                    sound = ByteArrayOutputStream()
                    before.forEach(sound::write)
                } else if (time >= waitMs) return done("", "nobody talked")
                continue
            }
            sound.write(frame)
            quiet = if (talk) 0 else quiet + 20
            if (talk) all = null // They went on.
            else if (all == null && quiet >= PREPARE_MS) all = understand(sound.toByteArray())
            check?.takeIf { it.isDone }?.let {
                val text = it.get()
                check = null
                if (enough(text)) return done(text, "enough words")
                same = if (text == last) same + 1 else 0
                last = text
                if (text.isEmpty()) noWords++ else noWords = 0
                if (same >= 2 && text.isNotEmpty()) return done(text, "no new words")
            }
            val text = all?.takeIf { it.isDone && quiet >= SHORT_QUIET_MS }?.get()
            if (text != null) {
                if (text.isNotEmpty() && quiet >= needed(text)) return done(text, "quiet")
                if (text.isEmpty() && quiet >= QUIET_MS) waitAgain() // A cough or a door.
            } else if (noWords >= 2 && time >= waitMs) return done("", "only noise")
            else if (time - start >= longestMs) return done(understand(sound.toByteArray()).get(), "long talk")
            else if (all == null && check == null && time - checked >= nextCheck(CHECK_MS, noWords)) {
                checked = time
                check = understand(sound.toByteArray())
            }
        }
    }
}
