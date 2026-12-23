package com.relay.phone

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

/** Sound on the call: 16,000 numbers a second, one channel, 2 bytes each. */
const val RATE = 16_000
const val FRAME = RATE / 50 * 2 // 20 milliseconds of sound.
const val TAG = "RelayPhone"

/** Returns +1 and 10 digits for a normal US number, or null. This also refuses 911 and other short numbers. */
fun usNumber(text: String): String? {
    if (text.any { it.isLetter() }) return null
    var digits = text.filter { it in '0'..'9' }
    if (digits.length == 11 && digits.startsWith("1")) digits = digits.drop(1)
    if (!Regex("[2-9]\\d{2}[2-9]\\d{6}").matches(digits)) return null
    val area = digits.take(3)
    if (area.endsWith("11") || area == "900" || digits.substring(3, 6) == "976") return null
    return "+1$digits"
}

/** Reads a WAV file and changes it to the sound format used on the call. */
fun wavToCallSound(file: ByteArray): ByteArray {
    val data = ByteBuffer.wrap(file).order(ByteOrder.LITTLE_ENDIAN)
    fun name(at: Int) = String(file, at, 4, Charsets.US_ASCII)
    require(file.size > 44 && name(0) == "RIFF" && name(8) == "WAVE") { "The voice file isn't a WAV file." }
    var at = 12
    var channels = 0
    var rate = 0
    while (at + 8 <= file.size) {
        val kind = name(at)
        val start = at + 8
        val size = data.getInt(at + 4).let { if (it < 0 || it > file.size - start) file.size - start else it }
        if (kind == "fmt ") {
            channels = data.getShort(start + 2).toInt()
            rate = data.getInt(start + 4)
            require(data.getShort(start + 14).toInt() == 16) { "The voice file isn't 16-bit." }
        }
        if (kind == "data") {
            require(channels > 0 && rate > 0) { "The voice file has no format." }
            val step = channels * 2
            val samples = ShortArray(size / step) { data.getShort(start + it * step) }
            return toBytes(changeRate(samples, rate))
        }
        at = start + size + size % 2
    }
    error("The voice file has no sound.")
}

private fun changeRate(from: ShortArray, rate: Int): ShortArray {
    if (rate == RATE || from.isEmpty()) return from
    return ShortArray((from.size.toLong() * RATE / rate).toInt()) {
        val place = it.toDouble() * rate / RATE
        val left = place.toInt().coerceAtMost(from.size - 1)
        val right = (left + 1).coerceAtMost(from.size - 1)
        (from[left] + (from[right] - from[left]) * (place - left)).toInt().toShort()
    }
}

enum class Answer { PERSON, VOICEMAIL }

/** The loudness that counts as talking. */
const val TALKING = 500

/**
 * Tells a person from voicemail by how long they talk first. A person says "Hello?" and waits.
 * A voicemail greeting keeps going. It can be wrong when a greeting is very short.
 */
class AnswerCheck {
    private var total = 0
    private var firstWord = -1
    private var lastWord = 0

    /** Add 20 milliseconds of sound at a time. Returns null until it knows. */
    fun add(loudness: Int): Answer? {
        total += 20
        if (loudness > TALKING) {
            if (firstWord < 0) firstWord = total
            lastWord = total
        }
        return when {
            firstWord < 0 -> if (total >= 4_000) Answer.PERSON else null // Silence: maybe they wait for the caller.
            lastWord - firstWord > 3_000 -> Answer.VOICEMAIL
            total - lastWord >= 1_000 -> Answer.PERSON
            else -> null
        }
    }
}

/**
 * Finds where the other person starts and stops talking, 20 milliseconds at a time.
 * It learns how loud the line is when nobody talks, so a noisy street doesn't count as words.
 */
class TalkDetector {
    enum class Change { START, END }

    private var noise = 100.0
    private var loud = 0
    private var quiet = 0
    private var talking = false

    fun add(loudness: Int): Change? {
        val talk = loudness > maxOf(TALKING.toDouble(), noise * 3)
        // Noise is learned slowly while it's quiet, and even slower during talk, in case the talk is really noise.
        noise += (loudness - noise) * (if (talk) 0.002 else 0.05)
        loud = if (talk) loud + 1 else maxOf(0, loud - 1)
        quiet = if (talk) 0 else quiet + 1
        if (!talking && loud >= 5) { talking = true; return Change.START }
        if (talking && quiet >= 45) { talking = false; loud = 0; return Change.END } // 900 milliseconds.
        return null
    }
}

/** Makes quiet talk louder. The phone understands it better. */
fun louder(sound: ByteArray): ByteArray {
    val times = minOf(20_000.0 / maxOf(1, loudness(sound)), 10.0)
    if (times <= 1) return sound
    val data = ByteBuffer.wrap(sound).order(ByteOrder.LITTLE_ENDIAN)
    return toBytes(ShortArray(sound.size / 2) { (data.getShort(it * 2) * times).toInt().toShort() })
}

/** Keeps only the first 200 milliseconds of each pause. After a longer one, the phone can stop listening too early. */
fun shorterPauses(sound: ByteArray): ByteArray {
    val out = ByteArrayOutputStream()
    val limit = loudness(sound) / 10
    var quiet = 0
    for (at in sound.indices step FRAME) {
        val frame = sound.copyOfRange(at, minOf(at + FRAME, sound.size))
        quiet = if (loudness(frame) < limit) quiet + 1 else 0
        if (quiet <= 10) out.write(frame)
    }
    return out.toByteArray()
}

/** Collects what the phone understood. It sends a sentence in pieces, and the final answer can be empty. */
class HeardWords {
    private var done = ""
    private var current = ""

    fun soFar(words: String?) { if (!words.isNullOrBlank()) current = words.trim() }

    fun finished(words: String?) {
        soFar(words)
        done = text
        current = ""
    }

    val text get() = "$done $current".trim()
}

fun silence(milliseconds: Int) = ByteArray(RATE * 2 * milliseconds / 1000 / 2 * 2)

/** The loudest point, from 0 (silent) to 32768. */
fun loudness(sound: ByteArray, size: Int = sound.size): Int {
    val data = ByteBuffer.wrap(sound).order(ByteOrder.LITTLE_ENDIAN)
    return (0 until size / 2).maxOfOrNull { abs(data.getShort(it * 2).toInt()) } ?: 0
}

private fun toBytes(samples: ShortArray): ByteArray {
    val out = ByteBuffer.allocate(samples.size * 2).order(ByteOrder.LITTLE_ENDIAN)
    samples.forEach { out.putShort(it) }
    return out.array()
}
