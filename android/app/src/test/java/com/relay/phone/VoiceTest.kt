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

    @Test fun `sound that comes in pieces is the same as in one piece`() {
        val sound = ShortArray(24_000) { (10_000 * Math.sin(2 * Math.PI * 440 * it / 24_000)).toInt().toShort() }
        val whole = Resampler(24_000).let { it.add(sound) + it.end() }
        val pieces = Resampler(24_000).let { change -> sound.toList().chunked(1_920).map { change.add(it.toShortArray()).toList() }.flatten() + change.end().toList() }
        assertEquals(RATE, whole.size)
        assertEquals(whole.toList(), pieces)
    }

    @Test fun `a busy phone gets more time before each sentence, and then the phone's own voice`() {
        val pace = Pace()
        pace.next()
        assertEquals(160, pace.buffer)
        pace.late(-300); pace.late(200); pace.next()
        assertEquals(440, pace.buffer)
        pace.next()
        assertEquals(360, pace.buffer) // It keeps up again.
        pace.late(900); pace.next()
        assertTrue(pace.buffer == 700 && !pace.tooSlow)
        pace.late(500); pace.next()
        assertTrue(pace.tooSlow)
    }

    @Test fun `the app and the website have the same voices`() {
        val list = java.io.File("../../supabase/functions/_shared/voices.ts").readText()
        assertTrue(list.contains("\"$MODEL\"") && list.contains("\"$VOICE_FILES\""))
        val theirs = Regex("""voice\("(\w+)", (true|false), (\d), "([^"]+)"""").findAll(list).map { it.groupValues.drop(1) }.toList()
        assertEquals(theirs.map { (name, woman, _, file) -> listOf(name, woman, file) }, SPEAKERS.map { listOf(it.name, "${it.woman}", it.file) })
        assertEquals(theirs.map { it[2] }, SPEAKERS.map { it.sample.substringBeforeLast('/').substringAfterLast('/').substringBefore('_') })
    }

    @Test fun `sounds too high for a call are left out, and the others stay`() {
        fun tone(pitch: Int) = wavToCallSound(wav(24_000, ShortArray(24_000) { (10_000 * Math.sin(2 * Math.PI * pitch * it / 24_000)).toInt().toShort() }))
            .copyOfRange(4_000, 28_000)
        assertEquals(10_000.0, loudness(tone(1_000)).toDouble(), 200.0)
        assertTrue("${loudness(tone(10_000))}", loudness(tone(10_000)) < 100)
    }

    @Test fun `Relay starts with the first sentence, if it isn't too short or cut in the middle`() {
        assertEquals("Great, seven thirty works for us." to "Can you put it under Dana?", firstSentence("Great, seven thirty works for us. Can you put it under Dana?"))
        for (whole in listOf("Thank you. Goodbye.", "I'm calling about an appointment with Dr. Lee on Friday.", "Is there a table at seven?"))
            assertEquals(whole to "", firstSentence(whole))
    }

    @Test fun `loudness tells silence from sound`() {
        assertEquals(0, loudness(silence(100)))
        assertEquals(1000, loudness(byteArrayOf(0, 0, 0x18, 0xFC.toByte())))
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
