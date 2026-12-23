package com.relay.phone

import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.Log
import java.io.ByteArrayOutputStream
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

private const val WAIT_MS = 9_000
private const val LONGEST_WORDS_MS = 30_000

/** A real phone call, through the helper. */
class PhoneLine(private val sound: ICallSound, voice: ParcelFileDescriptor, private val phone: PhoneVoice, first: List<String>, private val show: (String) -> Unit) : Line {
    private val frames = LinkedBlockingQueue<ByteArray>()
    private val ready = first.associateWith(phone::make) // Made before the phone rings, so nobody waits.
    @Volatile private var over = false

    init {
        thread(name = "relay-ear") {
            runCatching {
                ParcelFileDescriptor.AutoCloseInputStream(voice).use { input ->
                    while (true) {
                        val frame = ByteArray(FRAME)
                        var at = 0
                        while (at < FRAME) { val size = input.read(frame, at, FRAME - at); if (size < 0) return@runCatching; at += size }
                        frames.add(frame)
                    }
                }
            }
            over = true
        }
    }

    /** The next 20 milliseconds of their voice, or null when the call ended. */
    private fun next(): ByteArray? {
        while (true) {
            frames.poll(200, TimeUnit.MILLISECONDS)?.let { return it }
            if (over) return null
        }
    }

    override fun whoAnswered(): Answer? {
        val check = AnswerCheck()
        val greeting = ByteArrayOutputStream()
        while (true) {
            val frame = next() ?: return null
            greeting.write(frame)
            val answer = when (check.add(loudness(frame))) {
                null -> continue
                AnswerCheck.First.SHORT -> Answer.PERSON
                AnswerCheck.First.LONG -> longGreeting(greeting) ?: return null
            }
            Log.i(TAG, "answered by: $answer")
            return answer
        }
    }

    /** Listens to the rest of a long greeting, and decides by its words. They stay on the phone and aren't saved. */
    private fun longGreeting(greeting: ByteArrayOutputStream): Answer? {
        show("Relay is listening to the greeting.")
        var quiet = 0
        while (greeting.size() < LONGEST_WORDS_MS * 32) {
            val frame = next() ?: return null
            greeting.write(frame)
            quiet = if (loudness(frame) > TALKING) 0 else quiet + 20
            if (quiet == 800) {
                val words = phone.understand(greeting.toByteArray())
                kindOf(words)?.let { return it }
                if (words.isEmpty()) return Answer.VOICEMAIL // Music or tones, and no person.
            }
            if (quiet >= 2_000) return Answer.PERSON // Such as a business that says its name and waits.
        }
        return Answer.VOICEMAIL
    }

    override fun say(words: String) {
        show("Relay is talking.")
        val voice = ready[words] ?: phone.make(words)
        for (start in voice.indices step 64_000) sound.say(voice.copyOfRange(start, minOf(start + 64_000, voice.size)))
        while (!over && sound.left() > 0) SystemClock.sleep(50)
        SystemClock.sleep(200) // The last bit is still on its way.
        frames.clear()
    }

    override fun hear(): String? {
        show("Relay is listening.")
        val detector = TalkDetector()
        val before = ArrayDeque<ByteArray>() // A little sound from before they started, so the first word isn't cut.
        val words = ByteArrayOutputStream()
        var talking = false
        var time = 0
        while (true) {
            val frame = next() ?: return null
            time += 20
            val change = detector.add(loudness(frame))
            if (change == TalkDetector.Change.START) {
                talking = true
                before.forEach { words.write(it) }
            }
            if (talking) words.write(frame) else { before.add(frame); if (before.size > 20) before.removeFirst() }
            if (!talking && time >= WAIT_MS) return ""
            if (change == TalkDetector.Change.END || words.size() >= LONGEST_WORDS_MS * 32) break
        }
        show("Relay is thinking.")
        val start = SystemClock.elapsedRealtime()
        val text = phone.understand(words.toByteArray())
        Log.i(TAG, "understood ${words.size() / 32} ms of talk in ${SystemClock.elapsedRealtime() - start} ms, ${text.length} letters")
        return text
    }
}
