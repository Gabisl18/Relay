package com.relay.phone

import java.util.concurrent.CompletableFuture
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TalkOverTest {
    private val said = "I would like a table for four on Friday at seven."
    private fun frame(level: Int) = ByteArray(FRAME) { if (it % 2 == 0) level.toByte() else (level shr 8).toByte() }
    private fun frames(vararg parts: Pair<Int, Int>) = parts.flatMap { (level, time) -> List(time / 20) { frame(level) } }

    /** When Relay stopped, in milliseconds, or null when it didn't. */
    private fun stops(over: TalkOver, sound: List<ByteArray>) = sound.indexOfFirst(over::interrupts).takeIf { it >= 0 }?.let { (it + 1) * 20 }
    private fun hears(words: String) = TalkOver(said) { CompletableFuture.completedFuture(words) }

    @Test fun `real words interrupt, but listening sounds and an echo don't`() {
        for (words in listOf("wait", "No, sorry", "yeah but we are closed", "who is this")) assertTrue(words, isInterruption(words, said))
        for (words in listOf("", "Uh-huh.", "Yeah, okay", "mm-hmm", "a table for four on Friday")) assertFalse(words, isInterruption(words, said))
    }

    @Test fun `Relay stops soon after they start, and hears them from the start`() {
        val over = hears("wait a second")
        val time = stops(over, frames(50 to 1000, 4000 to 3000))!!
        assertTrue("$time", time in 1_500..1_900)
        assertTrue(over.sound.size * 20 > time - 1_000)
    }

    @Test fun `one short word is enough`() = assertTrue(stops(hears("wait"), frames(50 to 1000, 4000 to 200, 50 to 2000))!! < 2_000)

    @Test fun `noise, a listening sound and silence don't stop Relay`() {
        assertNull(stops(hears(""), frames(3000 to 10_000)))
        assertNull(stops(hears("uh-huh"), frames(50 to 1000, 4000 to 400, 50 to 3000)))
        assertNull(stops(TalkOver(said) { error("not asked") }, frames(50 to 10_000)))
    }

    @Test fun `the opening is never interrupted, and nothing is checked`() {
        val over = TalkOver(said, canInterrupt = false) { error("not asked") }
        assertNull(stops(over, frames(50 to 1000, 4000 to 3000, 50 to 3000, 4000 to 400)))
        assertTrue(over.unfinished(2_000).size * 20 in 400..2_000)
    }

    @Test fun `a check that fails doesn't end the call`() =
        assertNull(stops(TalkOver(said) { CompletableFuture<String>().apply { completeExceptionally(java.io.IOException("busy")) } }, frames(4000 to 3000)))

    @Test fun `an answer that starts just before Relay finishes isn't lost`() {
        val over = hears("yes")
        assertNull(stops(over, frames(50 to 3000, 4000 to 400)))
        assertTrue(over.unfinished(2_000).size * 20 in 400..2_000)
        val early = hears("yes")
        assertNull(stops(early, frames(50 to 1000, 4000 to 400, 50 to 5000)))
        assertEquals(0, early.unfinished(2_000).size)
    }
}
