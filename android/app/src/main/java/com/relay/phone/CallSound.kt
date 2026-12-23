package com.relay.phone

import android.annotation.SuppressLint
import android.content.AttributionSource
import android.content.Context
import android.content.ContextWrapper
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.os.Process
import android.os.SystemClock
import android.util.Log
import java.io.ByteArrayOutputStream
import java.lang.reflect.InvocationTargetException
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.system.exitProcess
import org.json.JSONObject

private const val FRAME = RATE / 50 * 2 // 20 milliseconds of sound.
private const val LISTEN_MS = 6_000L
private const val ANSWER_MS = 60_000L
private const val LONGEST_MS = 90_000L // After the answer. Then the helper always hangs up.

/**
 * Runs in its own process, which Shizuku starts with the phone's developer (shell) permissions.
 * Those permissions let it speak into a call and hear the other person. Nothing is saved to a file.
 */
class CallSound(context: Context) : ICallSound.Stub() {
    private val shell = ShellContext(context)
    private val audio = context.getSystemService(AudioManager::class.java)
    private val greeting = ByteArrayOutputStream()
    private val goodbye = ByteArrayOutputStream()

    @Volatile private var step = "ready"
    @Volatile private var method = ""
    @Volatile private var problem = ""
    @Volatile private var loudest = 0
    @Volatile private var userSaysAnswered = false
    @Volatile private var running = false
    @Volatile private var listening = false
    private var ended = false
    @Volatile private var check: AnswerCheck? = null
    @Volatile private var answer: Answer? = null
    @Volatile private var talkedOver = 0 // Milliseconds of sound from the other side while Relay talks.
    private var notes = ""
    private val heard = ByteArrayOutputStream()

    @Synchronized override fun reset() {
        check(!running) { "A test is already running." }
        greeting.reset(); goodbye.reset()
        synchronized(heard) { heard.reset() }
        step = "ready"; method = ""; problem = ""; loudest = 0; userSaysAnswered = false
        check = null; answer = null; talkedOver = 0; notes = ""
    }

    @Synchronized override fun addVoice(isGreeting: Boolean, part: ByteArray) =
        (if (isGreeting) greeting else goodbye).write(part, 0, part.size)

    @Synchronized override fun start(otherMethod: Boolean) {
        check(!running) { "A test is already running." }
        check(!inCall()) { "Finish the call you're on first." }
        check(greeting.size() > 0 && goodbye.size() > 0) { "The voice isn't ready." }
        running = true
        ended = false
        step = "waiting"
        thread(name = "relay-call") {
            try {
                if (waitForAnswer()) talk(otherMethod)
            } catch (e: Throwable) {
                fail(explain(e))
            } finally {
                running = false
                endCall()
                // No names, numbers or words: only what's needed to fix the sound.
                Log.i("RelayPhone", "step=$step method=$method answer=$answer loudest=$loudest talkedOver=$talkedOver problem=$problem notes=$notes")
            }
        }
    }

    override fun answered() { userSaysAnswered = true }

    override fun hangUp() {
        if (running) fail("You ended the test.")
        running = false
        endCall()
    }

    override fun status(): String = JSONObject()
        .put("step", step).put("method", method).put("problem", problem).put("loudest", loudest).toString()

    override fun destroy() {
        running = false
        exitProcess(0)
    }

    private fun waitForAnswer(): Boolean {
        val end = SystemClock.elapsedRealtime() + ANSWER_MS
        var started = false
        while (running && SystemClock.elapsedRealtime() < end) {
            val inCall = inCall()
            if (started && !inCall) return fail("The call ended before anyone answered.")
            started = started || inCall
            if (inCall && (userSaysAnswered || callIsActive())) return true
            SystemClock.sleep(300)
        }
        return if (running) fail("Nobody answered.") else false
    }

    private fun talk(otherMethod: Boolean) {
        SystemClock.sleep(400) // The sound path needs a moment after the answer.
        val end = SystemClock.elapsedRealtime() + LONGEST_MS
        val sound = open(otherMethod)
        try {
            sound.record.startRecording()
            sound.track.play()
            val ear = thread(name = "relay-ear") { listenTo(sound.record) }
            next("checking")
            check = AnswerCheck()
            while (running && answer == null) say(sound.track, silence(20), end)
            if (answer == Answer.VOICEMAIL) fail("Voicemail answered, so Relay hung up without leaving a message.")
            next("talking")
            say(sound.track, silence(300) + greeting.toByteArray() + silence(200) + beep(), end)
            listening = true
            next("listening")
            // Sending silence keeps the line open while Relay listens.
            say(sound.track, silence(LISTEN_MS.toInt()), end)
            listening = false
            next("repeating")
            say(sound.track, synchronized(heard) { heard.toByteArray() } + silence(300) + goodbye.toByteArray() + silence(700), end)
            next("done")
            running = false
            ear.join(1000)
        } finally {
            running = false
            listening = false
            runCatching { sound.record.stop() }
            runCatching { sound.track.stop() }
            sound.record.release()
            sound.track.release()
            synchronized(heard) { heard.reset() }
        }
    }

    private fun listenTo(record: AudioRecord) {
        val frame = ByteArray(FRAME)
        while (running) {
            val size = record.read(frame, 0, frame.size)
            if (size <= 0) {
                if (running) fail("The phone stopped sending the other person's voice (code $size).")
                return
            }
            val loud = loudness(frame, size)
            check?.let { now -> now.add(loud)?.let { answer = it; check = null } }
            if (step == "talking" && loud > TALKING) talkedOver += 20
            if (!listening) continue
            loudest = maxOf(loudest, loud)
            synchronized(heard) { heard.write(frame, 0, size) }
        }
    }

    private fun say(track: AudioTrack, words: ByteArray, end: Long) {
        var at = 0
        while (running && at < words.size) {
            if (!inCall()) { fail("The call ended before the test was done."); return }
            if (SystemClock.elapsedRealtime() > end) { fail("The test took too long."); return }
            val wrote = track.write(words, at, minOf(FRAME, words.size - at))
            if (wrote <= 0) { fail("The phone refused Relay's voice (code $wrote)."); return }
            at += wrote
        }
    }

    private class Sound(val record: AudioRecord, val track: AudioTrack)

    private fun open(otherMethod: Boolean): Sound {
        val ways = listOf("redirect" to ::openRedirect, "direct" to ::openDirect).let { if (otherMethod) it.reversed() else it }
        val problems = ways.map { (name, make) ->
            try {
                return make().also { method = name; Log.i("RelayPhone", "sound method: $name") }
            } catch (e: Throwable) {
                "$name: ${explain(e)}".also { notes += "$it; " }
            }
        }
        error("This phone refused both ways to use the call's sound. ${problems.joinToString(" | ")}")
    }

    /** Android's own way to redirect a call's sound. The functions are hidden, so they're called by name. */
    @SuppressLint("MissingPermission")
    private fun openRedirect(): Sound {
        val hear = AudioAttributes.Builder().hidden("setInternalCapturePreset", MediaRecorder.AudioSource.VOICE_DOWNLINK)
        val record = AudioRecord.Builder().setContext(shell).setAudioFormat(format(AudioFormat.CHANNEL_IN_MONO))
        AudioRecord.Builder::class.java.getMethod("setAudioAttributes", AudioAttributes::class.java).invoke(record, hear.build())
        return pair(record.hidden("setCallRedirectionMode", 1)) { // 1 = a normal phone call.
            val speak = AudioAttributes.Builder().setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .hidden("setSystemUsage", 17) // 17 = an assistant speaking on a call.
            AudioTrack.Builder().setContext(shell).setAudioAttributes(speak.build())
                .setAudioFormat(format(AudioFormat.CHANNEL_OUT_MONO)).hidden("setCallRedirectionMode", 1).build()
        }
    }

    /** The second way: play straight to the phone line, and record straight from it. */
    @SuppressLint("MissingPermission")
    private fun openDirect(): Sound {
        val record = AudioRecord.Builder().setContext(shell).setAudioSource(MediaRecorder.AudioSource.VOICE_DOWNLINK)
            .setAudioFormat(format(AudioFormat.CHANNEL_IN_MONO)).setBufferSizeInBytes(FRAME * 10)
        return pair(record) {
            val line = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).firstOrNull { it.type == AudioDeviceInfo.TYPE_TELEPHONY }
                ?: error("the phone line isn't offered as a place to play sound")
            val speak = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
            val track = AudioTrack.Builder().setContext(shell).setAudioAttributes(speak)
                .setAudioFormat(format(AudioFormat.CHANNEL_OUT_MONO)).setBufferSizeInBytes(FRAME * 10).build()
            if (!track.setPreferredDevice(line)) { track.release(); error("the phone line was refused") }
            track
        }
    }

    @SuppressLint("MissingPermission")
    private fun pair(builder: AudioRecord.Builder, makeTrack: () -> AudioTrack): Sound {
        val record = builder.build()
        try {
            check(record.state == AudioRecord.STATE_INITIALIZED) { "listening didn't start" }
            val track = makeTrack()
            if (track.state != AudioTrack.STATE_INITIALIZED) { track.release(); error("speaking didn't start") }
            return Sound(record, track)
        } catch (e: Throwable) {
            record.release()
            throw e
        }
    }

    private fun format(channel: Int) = AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .setSampleRate(RATE).setChannelMask(channel).build()

    private fun inCall() = audio.mode == AudioManager.MODE_IN_CALL || audio.mode == AudioManager.MODE_CALL_REDIRECT

    /** Android's own report says 1 (active) once the other person answers. */
    private fun callIsActive() = Regex("mForegroundCallState=1\\b").containsMatchIn(run("dumpsys", "telephony.registry"))

    /** Presses "end call" once. Outside a call that button turns the screen off, so check first. */
    private fun endCall() {
        synchronized(greeting) {
            if (ended || !inCall()) return
            ended = true
        }
        run("input", "keyevent", "KEYCODE_ENDCALL")
    }

    private fun run(vararg command: String): String {
        val process = ProcessBuilder(*command).redirectErrorStream(true).start()
        val text = process.inputStream.bufferedReader().readText()
        if (!process.waitFor(5, TimeUnit.SECONDS)) process.destroyForcibly()
        return text
    }

    /** Moves on, unless the test already stopped. Then the reason stays on the screen. */
    @Synchronized private fun next(name: String) { if (running) step = name }

    /** Remembers the first problem and stops the test. Always returns false. */
    @Synchronized private fun fail(why: String): Boolean {
        if (problem.isEmpty()) problem = why
        step = "failed"
        running = false
        return false
    }

    private fun explain(e: Throwable): String {
        val cause = (e as? InvocationTargetException)?.cause ?: e
        return "${cause.javaClass.simpleName}: ${cause.message}"
    }

    private fun <T : Any> T.hidden(name: String, value: Int): T {
        javaClass.getMethod(name, Int::class.javaPrimitiveType).invoke(this, value)
        return this
    }
}

/** Android checks who is asking for sound. The helper really runs as the shell, so it says so. */
private class ShellContext(base: Context) : ContextWrapper(base) {
    override fun getPackageName() = "com.android.shell"
    override fun getOpPackageName() = packageName
    override fun getAttributionSource() = AttributionSource.Builder(Process.myUid()).setPackageName(packageName).build()
    override fun getDeviceId() = 0
    override fun getApplicationContext(): Context = this
}
