package com.relay.phone

import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VoiceTest {
    @Test fun `normal US numbers are accepted`() {
        for (text in listOf("2125550123", "(212) 555-0123", "+1 212 555 0123", "1-212-555-0123"))
            assertEquals("+12125550123", usNumber(text))
    }

    @Test fun `emergency, short, wrong and premium numbers are refused`() {
        for (text in listOf("", "911", "988", "212555012", "+1212555012", "+442079460958", "1125550123", "9115550123", "9005550123", "2129760123", "212555CALL"))
            assertNull(text, usNumber(text))
    }

    @Test fun `a voice file is changed to the sound used on a call`() {
        val sound = wavToCallSound(wav(24_000, ShortArray(24_000) { 1000 }))
        assertEquals(RATE * 2, sound.size)
        assertEquals(1000, loudness(sound))
    }

    @Test fun `loudness tells silence from sound`() {
        assertEquals(0, loudness(silence(100)))
        assertEquals(1000, loudness(byteArrayOf(0, 0, 0x18, 0xFC.toByte())))
    }

    /** Plays pairs of loudness and milliseconds until the check decides. */
    private fun answer(vararg parts: Pair<Int, Int>): AnswerCheck.First? {
        val check = AnswerCheck()
        for ((loudness, time) in parts) repeat(time / 20) { check.add(loudness)?.let { return it } }
        return null
    }

    @Test fun `a hello, or silence, is short`() {
        assertEquals(AnswerCheck.First.SHORT, answer(50 to 400, 4000 to 600, 50 to 1500))
        assertEquals(AnswerCheck.First.SHORT, answer(4000 to 500, 50 to 400, 4000 to 900, 50 to 1500))
        assertEquals(AnswerCheck.First.SHORT, answer(50 to 5000))
    }

    @Test fun `a greeting is long, even with short breaks`() {
        assertEquals(AnswerCheck.First.LONG, answer(50 to 500, 8000 to 6000))
        assertEquals(AnswerCheck.First.LONG, answer(8000 to 1500, 50 to 600, 8000 to 3000))
    }

    @Test fun `it waits while someone is still talking`() = assertNull(answer(4000 to 2000, 50 to 500))

    @Test fun `talk starts and ends, and noise isn't talk`() {
        val detector = TalkDetector()
        fun hear(loudness: Int, time: Int) = (0 until time / 20).mapNotNull { detector.add(loudness) }
        assertEquals(emptyList<Any>(), hear(150, 1000))
        assertEquals(listOf(TalkDetector.Change.START), hear(5000, 1000))
        assertEquals(emptyList<Any>(), hear(150, 600)) // A short break isn't the end.
        assertEquals(emptyList<Any>(), hear(5000, 1000))
        assertEquals(listOf(TalkDetector.Change.END), hear(150, 1200))
        assertEquals(emptyList<Any>(), hear(5000, 60)) // A click isn't talk.
    }

    @Test fun `words count even when the final answer is empty`() {
        val words = HeardWords()
        words.soFar("a table"); words.soFar("a table for four"); words.finished(null)
        assertEquals("a table for four", words.text)
        words.soFar("at"); words.finished(" at seven ")
        assertEquals("a table for four at seven", words.text)
        assertEquals("", HeardWords().apply { finished(" ") }.text)
    }

    @Test fun `quiet talk gets louder, and long pauses get shorter`() {
        fun tone(level: Int, frames: Int) = ByteArray(FRAME * frames) { if (it % 2 == 0) level.toByte() else (level shr 8).toByte() }
        assertEquals(20_000, loudness(louder(tone(4_000, 5))))
        assertEquals(30_000, loudness(louder(tone(30_000, 5))))
        assertEquals(1_000, loudness(louder(tone(100, 5)))) // At most 10 times, so silence stays quiet.
        val talk = tone(4_000, 20)
        assertEquals(FRAME * 50, shorterPauses(talk + silence(800) + talk).size)
        assertEquals(FRAME * 45, shorterPauses(talk + silence(100) + talk).size)
    }

    private fun wav(rate: Int, samples: ShortArray): ByteArray {
        val out = ByteBuffer.allocate(44 + samples.size * 2).order(ByteOrder.LITTLE_ENDIAN)
        out.put("RIFF".toByteArray()).putInt(36 + samples.size * 2).put("WAVEfmt ".toByteArray()).putInt(16)
        out.putShort(1).putShort(1).putInt(rate).putInt(rate * 2).putShort(2).putShort(16)
        out.put("data".toByteArray()).putInt(samples.size * 2)
        samples.forEach { out.putShort(it) }
        return out.array()
    }
}
