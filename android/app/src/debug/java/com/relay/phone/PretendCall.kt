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
 * Developers only: whole conversations without a call. A pretend person or machine talks in the phone's voice, made quiet and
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

    private val LONG = "I would like to book a table for four people on Friday evening at seven, and if that time is full then half past six or half past seven would be good as well."

    private class Story(val name: String, val lines: List<String>, vararg val replies: String, val hiss: Int = 0, val chatter: Boolean = false, val over: Int = -1)
    private val stories = listOf(
        Story("person", listOf("Hello?", "Yes, that's fine.", "We are full at seven, but I have seven thirty.", "Yes, the name is on the list. See you Friday."),
            "I would like a table for four on Friday at seven.", "Seven thirty works. Can you put it under Dana?", "Thank you. Goodbye."),
        Story("business", listOf("Thank you for calling Luna Trattoria. This is Maya speaking. How can I help you?", "Sure, go ahead."), "Thank you. Goodbye."),
        Story("voicemail", listOf("Hi, you have reached Sam. I can't come to the phone right now. Please leave a message after the tone.")),
        Story("screening", listOf("Hi. If you record your name and reason for calling, I'll see if this person is available.", "Thanks. Please stay on the line.", "Hello?", "Yes, that's OK."), "Thank you. Goodbye."),
        Story("noise", listOf("Hello?", "Yes, that's fine.", "Thursday works. No, wait, Friday is better."), "Which night works for dinner?", "Friday it is. Goodbye.", hiss = 400),
        Story("chatter", listOf("Hello?", "Yes, that's fine.", "Thursday works. No, wait, Friday is better."), "Which night works for dinner?", "Friday it is. Goodbye.", chatter = true),
        // The third line is said while Relay is still talking.
        Story("interrupt", listOf("Hello?", "Yes, that's fine.", "Wait, sorry, we are closed on Friday.", "Saturday works."), LONG, "Is Saturday at seven free?", "Thank you. Goodbye.", over = 2),
        Story("listening", listOf("Hello?", "Yes, that's fine.", "Uh-huh.", "Yes, we have a table."), LONG, "Thank you. Goodbye.", over = 2),
    )

    private fun talk() {
        val phone = PhoneVoice(this)
        val wanted = intent.getStringExtra("stories")?.split(",")
        for (story in stories.filter { wanted == null || it.name in wanted }) { note("=== ${story.name}"); tell(phone, story) }
        phone.close()
    }

    private fun tell(phone: PhoneVoice, story: Story) {
        val sounds = story.lines.map { onPhoneLine(phone.make(it)) }
        note("the person's loudest sound: ${sounds.map { loudness(it) }}")
        val room = if (story.chatter) phone.make("So then I told her that we should go to the beach this summer, and she said the weather is always bad in June. Did you see the game last night? It was amazing, they won in the last minute.") else null
        val random = Random(2)
        var place = 0
        fun noisy(sound: ByteArray): ByteArray {
            if (room == null && story.hiss == 0) return sound
            val data = ByteBuffer.wrap(sound).order(ByteOrder.LITTLE_ENDIAN)
            val other = room?.let { ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN) }
            return ByteBuffer.allocate(sound.size).order(ByteOrder.LITTLE_ENDIAN).also { out ->
                repeat(sound.size / 2) { i -> out.putShort((data.getShort(i * 2) + (other?.getShort(place++ % (room.size / 2) * 2) ?: 0) / 16 + random.nextGaussian() * story.hiss).toInt().toShort()) }
            }.array()
        }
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
            override fun stopTalking() { note("  Relay stopped with ${left()} ms left"); end = SystemClock.elapsedRealtime() }
            override fun left() = (end - SystemClock.elapsedRealtime()).toInt().coerceAtLeast(0)
            override fun status() = arrayOf("live", "")
            override fun hangUp() = Unit
            override fun destroy() = Unit
        }
        thread {
            runCatching {
                ParcelFileDescriptor.AutoCloseOutputStream(mine).use { out ->
                    while (!over) {
                        val sound = turns.poll()
                        val talksOver = sound != null && story.over >= 0 && sound === sounds[story.over]
                        if (talksOver) send(out, noisy(onPhoneLine(silence(1500))))
                        else while (line.left() > 0) send(out, noisy(onPhoneLine(silence(20))))
                        if (!talksOver) send(out, noisy(onPhoneLine(silence(700))))
                        if (sound != null) { send(out, noisy(sound)); stopped = SystemClock.elapsedRealtime() }
                        // The person picks up some seconds after the phone said to wait.
                        if (sound != null && story.name == "screening" && count == 2) { send(out, noisy(onPhoneLine(silence(4000)))); turns.add(sounds[count++]) }
                    }
                }
            }
        }
        val replies = ArrayDeque(story.replies.toList())
        val intro = "Hi, I'm an AI assistant. This is a test."
        val opening = "$intro Is it OK if I take notes?"
        val result = converse(PhoneLine(line, theirs, phone, listOf(intro, opening)) {}, intro, opening) { heard ->
            note("understood: $heard")
            Reply(replies.removeFirst(), replies.isEmpty())
        }
        over = true
        note("result: ${result.message}")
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
