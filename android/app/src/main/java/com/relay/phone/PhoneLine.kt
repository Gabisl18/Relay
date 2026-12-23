package com.relay.phone

import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.Log
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/** A real phone call, through the helper. */
class PhoneLine(private val sound: ICallSound, voice: ParcelFileDescriptor, private val phone: PhoneVoice, first: List<String>, private val google: OpeningVoice? = null, private val liveVoice: LiveVoice? = null, private val notes: Notes? = null, private val show: (String) -> Unit) : Line {
    private val frames = LinkedBlockingQueue<ByteArray>()
    private val ready = ConcurrentHashMap(mapOf(first[0] to make(first[0]))) // Made before the phone rings, so nobody waits.
    private val stops = AtomicInteger()
    @Volatile private var hurry = false // Relay needs to say something else now.
    @Volatile private var over = false
    private val ears = Executors.newSingleThreadExecutor()
    private val understand = { sound: ByteArray -> ears.submit<String> { phone.understand(sound) } }
    private val early = ArrayDeque<ByteArray>() // What they started to say while Relay was talking.
    private val level = Level()
    private val mouth = Executors.newSingleThreadExecutor()
    private var understood = 0L // When their last words were clear.
    private val turns = Turns(::next, level, understand)

    init {
        // The other sentences are made while the phone rings.
        for (words in first.drop(1)) mouth.submit {
            if (over || hurry || ready.containsKey(words)) return@submit
            val before = stops.get()
            val sound = make(words)
            if (stops.get() == before) ready[words] = sound // Otherwise it was cut short.
        }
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
            mouth.shutdown()
        }
    }

    private fun make(words: String) = google?.make(words) ?: phone.make(words)

    /** The next 20 milliseconds of their voice, or null when the call ended. */
    private fun next(): ByteArray? {
        early.removeFirstOrNull()?.let { return it }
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
        fun greeting() = turns.listen(1_800, 8_000) { kindOf(it) == Answer.VOICEMAIL }.also { Log.i(TAG, "greeting ${turns.note}") }
        var words = greeting() ?: return null
        if (kindOf(words) == null && mayBeMachine(words)) words += " " + (greeting() ?: return null)
        early.clear()
        val answer = kindOf(words) ?: Answer.PERSON
        Log.i(TAG, "answered by: $answer")
        return answer
    }

    override fun say(words: String, canInterrupt: Boolean, finish: Boolean): Boolean {
        if (over) return false
        show("Relay is talking.")
        hurry = !ready.containsKey(words)
        val stopped = AtomicBoolean()
        fun talk(voice: ByteArray) { for (start in voice.indices step 64_000) if (!stopped.get()) sound.say(voice.copyOfRange(start, minOf(start + 64_000, voice.size))) }
        val started = CompletableFuture<Unit>() // The rest is still being made while the beginning is said.
        val work = Runnable {
            try {
                ready[words]?.let { started.complete(Unit); talk(it); return@Runnable } // It was being made until now.
                google?.make(words)?.let { started.complete(Unit); talk(it); return@Runnable }
                phone.speak(words) { if (it.isNotEmpty()) { started.complete(Unit); talk(it) } }
            } finally {
                started.complete(Unit)
            }
        }
        val made = ready[words]
        val more = if (made != null) { started.complete(Unit); talk(made); CompletableFuture.completedFuture(Unit) }
        else try { mouth.submit(work) } catch (e: RejectedExecutionException) { return false } // They just hung up.
        started.get()
        val before = early.toList() // They started during the sentence before this one.
        early.clear()
        if (!canInterrupt || before.isEmpty()) frames.clear()
        val other = TalkOver(words, canInterrupt, level, understand)
        if (canInterrupt) before.forEach(other::interrupts)
        val began = SystemClock.elapsedRealtime()
        if (understood > 0) Log.i(TAG, "Relay talks ${began - understood} ms after their words were clear")
        understood = 0
        var last = began
        var talkedOver = false
        // The last bit is still on its way for 200 milliseconds.
        while (!over && SystemClock.elapsedRealtime() - last < 200) {
            if (sound.left() > 0 || !more.isDone) last = SystemClock.elapsedRealtime()
            val frame = frames.poll(50, TimeUnit.MILLISECONDS) ?: continue
            if (talkedOver) { other.sound.add(frame); continue }
            if (other.interrupts(frame)) {
                if (finish) { talkedOver = true; continue }
                stopped.set(true)
                stops.incrementAndGet()
                phone.stopSpeaking()
                sound.stopTalking()
                early.addAll(other.sound)
                Log.i(TAG, "they talked over Relay, so it stopped after ${SystemClock.elapsedRealtime() - began} ms")
                return true
            }
        }
        // An answer often starts just before Relay finishes. What they said earlier can't be an answer to the question.
        early.addAll(if (talkedOver) other.sound else other.unfinished(2_000))
        return talkedOver
    }

    override fun live(agreed: String): LiveEnd? {
        val link = liveVoice ?: return null
        val notes = notes ?: return null
        show("Relay is on the call.")
        val began = SystemClock.elapsedRealtime()
        while (!link.ready && link.problem == null && !over && SystemClock.elapsedRealtime() - began < 2_500) SystemClock.sleep(20)
        if (!link.ready) return LiveEnd.Failed(agreed, link.problem ?: "Google wasn't ready in time").also { Log.w(TAG, "no live voice: ${it.why}") }
        // Google never gets sound from before they agreed.
        frames.clear()
        early.clear()
        var first = 0L
        val speaking = object : Speaking {
            override fun say(sound: ByteArray) {
                if (sound.isEmpty()) return
                if (first == 0L) { first = SystemClock.elapsedRealtime(); Log.i(TAG, "the live voice talks ${first - began} ms after they agreed") }
                for (at in sound.indices step 64_000) this@PhoneLine.sound.say(sound.copyOfRange(at, minOf(at + 64_000, sound.size)))
            }
            override fun left() = sound.left()
            override fun stop() { Log.i(TAG, "they talked over the live voice"); sound.stopTalking() }
        }
        val talk = LiveTalk(link, speaking, began, agreed, notes::add)
        var result: LiveEnd? = null
        while (result == null) {
            val frame = frames.poll(20, TimeUnit.MILLISECONDS)
            result = when {
                over && frame == null -> LiveEnd.Over(OVER)
                notes.objection != null -> LiveEnd.Over(NO_NOTES)
                else -> talk.tick(frame, SystemClock.elapsedRealtime())
            }
        }
        link.close()
        talk.finish()
        notes.finish()
        if (result is LiveEnd.Failed) Log.w(TAG, "the live voice stopped: ${result.why}")
        notes.objection?.let { sound.stopTalking(); say(it); return LiveEnd.Over(NO_NOTES) }
        frames.clear()
        return result
    }

    override fun use(way: Way): Boolean {
        SystemClock.sleep(300) // The end of the last sentence is still on its way.
        return !over && sound.use(way.ordinal)
    }

    override fun hear(): String? {
        show("Relay is listening.")
        val words = turns.listen(9_000, 20_000, ::quietNeeded)
        understood = SystemClock.elapsedRealtime()
        early.clear() // Never hear the same words again.
        Log.i(TAG, if (words == null) "they hung up" else turns.note)
        show("Relay is thinking.")
        return words
    }
}
