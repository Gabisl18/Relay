package com.relay.phone

import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.Log
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** A real phone call, through the helper. */
class PhoneLine(private val sound: ICallSound, voice: ParcelFileDescriptor, private val phone: PhoneVoice, first: List<String>, private val show: (String) -> Unit) : Line {
    private val frames = LinkedBlockingQueue<ByteArray>()
    private val ready = first.associateWith(phone::make) // Made before the phone rings, so nobody waits.
    @Volatile private var over = false
    private val ears = Executors.newSingleThreadExecutor()
    private val turns = Turns(::next) { sound -> ears.submit<String> { phone.understand(sound) } }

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
            ears.shutdown()
        }
    }

    /** The next 20 milliseconds of their voice, or null when the call ended. */
    private fun next(): ByteArray? {
        while (true) {
            frames.poll(200, TimeUnit.MILLISECONDS)?.let { return it }
            if (over) return null
        }
    }

    /**
     * A person is the normal answer: only words can make it voicemail or call screening. So Relay never hangs up on
     * someone because of noise. The words stay on the phone and aren't saved.
     */
    override fun whoAnswered(): Answer? {
        fun greeting() = turns.listen(2_500, 8_000) { kindOf(it) == Answer.VOICEMAIL }.also { Log.i(TAG, "greeting ${turns.note}") }
        var words = greeting() ?: return null
        if (kindOf(words) == null && mayBeMachine(words)) words += " " + (greeting() ?: return null)
        val answer = kindOf(words) ?: Answer.PERSON
        Log.i(TAG, "answered by: $answer")
        return answer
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
        val words = turns.listen(9_000, 20_000)
        Log.i(TAG, if (words == null) "they hung up" else turns.note)
        show("Relay is thinking.")
        return words
    }
}
