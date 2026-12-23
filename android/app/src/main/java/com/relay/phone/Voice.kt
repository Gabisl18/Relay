package com.relay.phone

import java.io.ByteArrayOutputStream
import java.math.BigInteger
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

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

private fun changeRate(from: ShortArray, rate: Int) = Resampler(rate).let { it.add(from) + it.end() }

/** Changes the number of points per second to the call's, piece by piece, without clicks between the pieces. */
class Resampler(private val rate: Int) {
    // Sounds too high for the call must be left out first. Otherwise they come back as a metallic noise.
    private val keep = minOf(1.0, 0.94 * RATE / rate)
    private val reach = 24
    // Only a few places between two numbers are needed, so their weights are made once. It has to be fast on a call.
    private val same = BigInteger.valueOf(rate.toLong()).gcd(BigInteger.valueOf(RATE.toLong())).toInt()
    private val weights = Array(RATE / same) { place ->
        val list = DoubleArray(reach * 2) {
            val far = it - reach + 1 - place.toDouble() * same / RATE
            val wave = if (abs(far) < 1e-9) keep else sin(PI * far * keep) / (PI * far)
            wave * (0.5 + 0.5 * cos(PI * far / reach))
        }
        val all = list.sum()
        DoubleArray(list.size) { list[it] / all }
    }
    private var from = ShortArray(rate * 4)
    private var count = 0
    private var made = 0

    fun add(part: ByteArray): ByteArray = toBytes(add(ByteBuffer.wrap(part).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().let { data -> ShortArray(data.remaining()).also(data::get) }))

    fun add(part: ShortArray): ShortArray {
        if (rate == RATE) return part
        if (count + part.size > from.size) from = from.copyOf((count + part.size) * 2)
        part.copyInto(from, count)
        count += part.size
        return make(((count - reach).coerceAtLeast(0).toLong() * RATE / rate).toInt())
    }

    /** The last bit, which had to wait for more sound. */
    fun end(): ShortArray = make((count.toLong() * RATE / rate).toInt())

    private fun make(until: Int): ShortArray {
        val start = made
        made = maxOf(made, until)
        return ShortArray(made - start) {
            val place = (start + it).toLong() * rate
            val at = (place / RATE).toInt() - reach + 1
            val list = weights[(place % RATE / same).toInt()]
            var sum = 0.0
            for (i in list.indices) sum += from[(at + i).coerceIn(0, count - 1)] * list[i]
            Math.round(sum).coerceIn(-32768, 32767).toInt().toShort()
        }
    }
}

/**
 * The first sentence, and the rest. Relay starts to talk when the first one is ready, while the phone makes the rest.
 * A very short first sentence stays together with the next one.
 */
fun firstSentence(words: String): Pair<String, String> {
    val end = Regex("(?<!\\b(?:Dr|Mr|Mrs|Ms|St|[ap]\\.m))[.!?] (?=[A-Z])").findAll(words).firstOrNull { it.range.first >= 25 } ?: return words to ""
    return words.substring(0, end.range.first + 1) to words.substring(end.range.last + 1)
}

/** The loudness that counts as talking. */
const val TALKING = 500

/** Makes quiet talk louder. The phone understands it better. */
fun louder(sound: ByteArray): ByteArray {
    val times = minOf(20_000.0 / maxOf(1, loudness(sound)), 10.0)
    if (times <= 1) return sound
    val data = ByteBuffer.wrap(sound).order(ByteOrder.LITTLE_ENDIAN)
    return toBytes(ShortArray(sound.size / 2) { (data.getShort(it * 2) * times).toInt().toShort() })
}

/** Keeps only the first 200 milliseconds of each pause or quiet voice. After a longer one, the phone can stop listening too early. */
fun shorterPauses(sound: ByteArray): ByteArray {
    val out = ByteArrayOutputStream()
    val limit = loudness(sound) / 4 // Quieter talk is usually other people in the room.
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

fun toBytes(samples: ShortArray): ByteArray {
    val out = ByteBuffer.allocate(samples.size * 2).order(ByteOrder.LITTLE_ENDIAN)
    samples.forEach { out.putShort(it) }
    return out.array()
}
