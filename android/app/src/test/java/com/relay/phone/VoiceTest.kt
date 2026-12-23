package com.relay.phone

import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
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
        assertTrue(loudness(beep()) > 5000)
    }

    /** Plays pairs of loudness and milliseconds until the check decides. */
    private fun answer(vararg parts: Pair<Int, Int>): Answer? {
        val check = AnswerCheck()
        for ((loudness, time) in parts) repeat(time / 20) { check.add(loudness)?.let { return it } }
        return null
    }

    @Test fun `a short hello, or silence, is a person`() {
        assertEquals(Answer.PERSON, answer(50 to 400, 4000 to 600, 50 to 1500))
        assertEquals(Answer.PERSON, answer(4000 to 500, 50 to 400, 4000 to 900, 50 to 1500))
        assertEquals(Answer.PERSON, answer(50 to 5000))
    }

    @Test fun `a long greeting is voicemail, even with short breaks`() {
        assertEquals(Answer.VOICEMAIL, answer(50 to 500, 8000 to 6000))
        assertEquals(Answer.VOICEMAIL, answer(8000 to 1500, 50 to 600, 8000 to 3000))
    }

    @Test fun `it waits while someone is still talking`() = assertNull(answer(4000 to 2000, 50 to 500))

    private fun wav(rate: Int, samples: ShortArray): ByteArray {
        val out = ByteBuffer.allocate(44 + samples.size * 2).order(ByteOrder.LITTLE_ENDIAN)
        out.put("RIFF".toByteArray()).putInt(36 + samples.size * 2).put("WAVEfmt ".toByteArray()).putInt(16)
        out.putShort(1).putShort(1).putInt(rate).putInt(rate * 2).putShort(2).putShort(16)
        out.put("data".toByteArray()).putInt(samples.size * 2)
        samples.forEach { out.putShort(it) }
        return out.array()
    }
}
