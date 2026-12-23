package com.relay.phone

import android.app.Activity
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.Log
import android.view.WindowManager
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Random
import java.util.concurrent.LinkedBlockingQueue
import kotlin.concurrent.thread

/**
 * Developers only: a whole conversation without a call. A pretend person talks in the phone's voice, made quiet and
 * dull like a real phone line. Start it with: adb shell am start -n com.relay.phone/.PretendCall
 */
class PretendCall : Activity() {
    private fun note(text: String) = Log.i("RelayPretend", text)

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        thread {
            try { talk() } catch (e: Exception) { note("PROBLEM $e") }
            note("done")
            finish()
        }
    }

    private fun talk() {
        val phone = PhoneVoice(this)
        val person = listOf("Hello?", "Yes, that's fine.", "We are full at seven, but I have seven thirty.", "Yes, the name is on the list. See you Friday.")
        val sounds = person.map { onPhoneLine(phone.make(it)) }
        note("the person's loudest sound: ${sounds.map { loudness(it) }}")
        val turns = LinkedBlockingQueue<ByteArray>().apply { add(sounds[0]) }
        val (theirs, mine) = ParcelFileDescriptor.createPipe()
        var over = false
        var stopped = 0L
        var count = 1

        val line = object : ICallSound.Stub() {
            private var end = 0L
            override fun start(otherMethod: Boolean) = theirs
            override fun say(part: ByteArray) {
                val now = SystemClock.elapsedRealtime()
                if (now > end) { note("  pause before Relay talks: ${now - stopped} ms"); end = now; if (count < sounds.size) turns.add(sounds[count++]) }
                end += part.size / 32
            }
            override fun left() = (end - SystemClock.elapsedRealtime()).toInt().coerceAtLeast(0)
            override fun status() = arrayOf("live", "")
            override fun answered() = Unit
            override fun hangUp() = Unit
            override fun destroy() = Unit
        }
        thread {
            runCatching {
                ParcelFileDescriptor.AutoCloseOutputStream(mine).use { out ->
                    while (!over) {
                        val sound = turns.poll()
                        while (line.left() > 0) send(out, onPhoneLine(silence(20)))
                        send(out, onPhoneLine(silence(700)))
                        if (sound != null) { send(out, sound); stopped = SystemClock.elapsedRealtime() }
                    }
                }
            }
        }
        val replies = ArrayDeque(listOf("I would like a table for four on Friday at seven.", "Seven thirty works. Can you put it under Dana?", "Thank you. Goodbye."))
        val result = converse(PhoneLine(line, theirs, phone, "Hi, I'm an AI assistant. This is a test.") {}, "Hi, I'm an AI assistant. This is a test.") { heard ->
            note("understood: $heard")
            Reply(replies.removeFirst(), replies.isEmpty())
        }
        over = true
        phone.close()
        note("result: $result")
    }

    private fun send(out: OutputStream, sound: ByteArray) {
        for (at in sound.indices step FRAME) {
            out.write(sound, at, minOf(FRAME, sound.size - at))
            SystemClock.sleep(19)
        }
    }

    /** Leaves out high sounds, as a phone line does, makes it 4 times quieter and adds a little hiss. */
    private fun onPhoneLine(sound: ByteArray): ByteArray {
        val from = ByteBuffer.wrap(sound).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        val to = ByteBuffer.allocate(sound.size).order(ByteOrder.LITTLE_ENDIAN)
        val random = Random(1)
        repeat(from.limit()) { i ->
            val near = (maxOf(0, i - 1)..minOf(from.limit() - 1, i + 2)).map { from[it].toInt() }.average()
            to.putShort((near / 4 + random.nextGaussian() * 40).toInt().toShort())
        }
        return to.array()
    }
}
