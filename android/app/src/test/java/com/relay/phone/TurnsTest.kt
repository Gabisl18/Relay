package com.relay.phone

import java.util.concurrent.CompletableFuture
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TurnsTest {
    /** A line that plays pairs of loudness and milliseconds. The words depend on how much of it was heard. */
    private class Pretend(vararg parts: Pair<Int, Int>, words: (Int) -> String) {
        private val frames = parts.flatMap { (level, time) -> List(time / 20) { frame(level) } }
        var time = 0
        val turns = Turns({ frames.getOrNull(time / 20)?.also { time += 20 } }) { CompletableFuture.completedFuture(words(time)) }
        private fun frame(level: Int) = ByteArray(FRAME) { if (it % 2 == 0) level.toByte() else (level shr 8).toByte() }
    }

    @Test fun `a hello ends when it's quiet`() {
        val line = Pretend(50 to 300, 4000 to 600, 50 to 5000) { "hello" }
        assertEquals("hello", line.turns.listen(2_500, 8_000))
        assertTrue("${line.time}", line.time < 2_000)
    }

    @Test fun `in a noisy room, the turn ends when no new words come`() {
        val line = Pretend(3000 to 30_000) { time -> if (time < 1_500) "hello" else "hello who is this" }
        assertEquals("hello who is this", line.turns.listen(2_500, 8_000))
        assertTrue("${line.time}", line.time < 4_500)
    }

    @Test fun `noise without words isn't talk, and Relay's turn comes soon`() {
        val line = Pretend(3000 to 30_000) { "" }
        assertEquals("", line.turns.listen(2_500, 8_000))
        assertTrue("${line.time}", line.time < 4_000)
    }

    @Test fun `nobody talks`() = assertEquals("", Pretend(50 to 30_000) { error("not asked") }.turns.listen(2_500, 8_000))

    @Test fun `a short pause doesn't end the turn`() {
        val line = Pretend(4000 to 600, 50 to 600, 4000 to 600, 50 to 3000) { time -> "words until $time" }
        assertEquals("words until 2100", line.turns.listen(2_500, 8_000))
    }

    @Test fun `Relay answers soon after a whole sentence, and waits longer after an unfinished one`() {
        fun time(words: String) = Pretend(4000 to 1_000, 50 to 5_000) { words }.also { assertEquals(words, it.turns.listen(9_000, 20_000, ::quietNeeded)) }.time - 1_000
        assertTrue("${time("yes that's fine")}", time("yes that's fine") in 800..840)
        for (words in listOf("we have seven and", "the number is 212")) assertTrue(words, time(words) in 1_200..1_240)
        val went = Pretend(4000 to 600, 50 to 1_000, 4000 to 600, 50 to 3000) { heard -> if (heard < 1_600) "we have seven and" else "we have seven and eight" }
        assertEquals("we have seven and eight", went.turns.listen(9_000, 20_000, ::quietNeeded))
    }

    @Test fun `it stops early at voicemail words, at the longest time, and when the call ends`() {
        val voicemail = Pretend(4000 to 20_000) { time -> if (time < 2_000) "hi" else "leave a message" }
        assertEquals("leave a message", voicemail.turns.listen(2_500, 8_000) { kindOf(it) == Answer.VOICEMAIL })
        assertTrue(voicemail.time < 3_500)
        val chatter = Pretend(4000 to 20_000) { time -> "word $time" }
        assertEquals("word 8100", chatter.turns.listen(2_500, 8_000))
        assertNull(Pretend(4000 to 300) { "" }.turns.listen(2_500, 8_000))
    }
}
