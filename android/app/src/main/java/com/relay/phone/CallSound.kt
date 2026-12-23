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
import android.os.ParcelFileDescriptor
import android.os.Process
import android.os.SystemClock
import android.util.Log
import java.io.IOException
import java.io.OutputStream
import java.lang.reflect.InvocationTargetException
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.system.exitProcess

private const val ANSWER_MS = 60_000L
private const val LONGEST_MS = 10 * 60_000L // Then the helper always hangs up.

/**
 * Runs in its own process, which Shizuku starts with the phone's developer (shell) permissions.
 * Those permissions let it speak into a call and hear the other person. It saves nothing.
 */
class CallSound(context: Context) : ICallSound.Stub() {
    private val shell = ShellContext(context)
    private val audio = context.getSystemService(AudioManager::class.java)
    private val words = ArrayDeque<ByteArray>()
    private var used = 0 // How much of the first part is said already.

    @Volatile private var step = "ready"
    @Volatile private var problem = ""
    @Volatile private var userSaysAnswered = false
    @Volatile private var running = false
    private var ended = false

    @Synchronized override fun start(otherMethod: Boolean): ParcelFileDescriptor {
        check(!running) { "Relay is already on a call." }
        check(!inCall()) { "Finish the call you're on first." }
        val (theirs, mine) = ParcelFileDescriptor.createPipe()
        synchronized(words) { words.clear(); used = 0 }
        problem = ""; userSaysAnswered = false; ended = false; running = true; step = "waiting"
        thread(name = "relay-call") {
            ParcelFileDescriptor.AutoCloseOutputStream(mine).use { out ->
                try {
                    if (waitForAnswer()) connect(open(otherMethod), out)
                } catch (e: Throwable) {
                    fail(explain(e))
                } finally {
                    running = false
                    endCall()
                    step = "ended"
                    // No names, numbers or words: only what's needed to fix the sound.
                    Log.i(TAG, "call ended. problem=$problem")
                }
            }
        }
        return theirs
    }

    override fun answered() { userSaysAnswered = true }

    override fun say(part: ByteArray) { synchronized(words) { words.add(part) } }

    override fun left(): Int = synchronized(words) { (words.sumOf { it.size } - used) / (FRAME / 20) }

    override fun hangUp() {
        if (!running) return // Never hang up a call that Relay didn't make.
        running = false
        endCall()
    }

    override fun status() = arrayOf(step, problem)

    /** Shizuku also calls this when the app stops, so a call never stays open with nobody on it. */
    override fun destroy() {
        hangUp()
        exitProcess(0)
    }

    private fun waitForAnswer(): Boolean {
        val end = SystemClock.elapsedRealtime() + ANSWER_MS
        var started = false
        while (running && SystemClock.elapsedRealtime() < end) {
            val inCall = inCall()
            if (started && !inCall) return false // They declined, or the line was busy.
            started = started || inCall
            if (inCall && (userSaysAnswered || callIsActive())) return true
            SystemClock.sleep(200)
        }
        if (running && !started) fail("The phone didn't start the call.")
        return false
    }

    private fun connect(sound: Sound, out: OutputStream) {
        val end = SystemClock.elapsedRealtime() + LONGEST_MS
        try {
            sound.record.startRecording()
            sound.track.play()
            mute(true)
            step = "live"
            thread(name = "relay-ear") { passOn(sound.record, out) }
            while (running && inCall() && SystemClock.elapsedRealtime() < end) {
                val frame = nextFrame() // Silence between sentences keeps the line open.
                var at = 0
                while (running && at < FRAME) {
                    val wrote = sound.track.write(frame, at, FRAME - at)
                    if (wrote <= 0) { fail("The phone refused Relay's voice (code $wrote)."); return }
                    at += wrote
                }
            }
        } finally {
            running = false
            mute(false)
            runCatching { sound.record.stop() }
            runCatching { sound.track.stop() }
            sound.record.release()
            sound.track.release()
        }
    }

    /** Turns off the phone's own microphone, so they hear only Relay and not the room. */
    private fun mute(on: Boolean) {
        runCatching { audio.isMicrophoneMute = on }.onFailure { Log.i(TAG, "the microphone stayed on: ${explain(it)}") }
    }

    private fun nextFrame(): ByteArray {
        val frame = ByteArray(FRAME)
        synchronized(words) {
            var at = 0
            while (at < FRAME) {
                val part = words.firstOrNull() ?: break
                val size = minOf(FRAME - at, part.size - used)
                part.copyInto(frame, at, used, used + size)
                at += size
                used += size
                if (used == part.size) { words.removeFirst(); used = 0 }
            }
        }
        return frame
    }

    /** Sends the other person's voice to the app. If the app is gone, the call ends. */
    private fun passOn(record: AudioRecord, out: OutputStream) {
        val frame = ByteArray(FRAME)
        try {
            while (running) {
                val size = record.read(frame, 0, FRAME)
                if (size <= 0) { if (running) fail("The phone stopped sending their voice (code $size)."); return }
                out.write(frame, 0, size)
            }
        } catch (e: IOException) {
            running = false
        }
    }

    private class Sound(val record: AudioRecord, val track: AudioTrack)

    private fun open(otherMethod: Boolean): Sound {
        val ways = listOf("direct" to ::openDirect, "redirect" to ::openRedirect).let { if (otherMethod) it.reversed() else it }
        val problems = ways.map { (name, make) ->
            try {
                return make().also { Log.i(TAG, "sound method: $name") }
            } catch (e: Throwable) {
                "$name: ${explain(e)}".also { Log.i(TAG, it) }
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
        synchronized(shell) {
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

    /** Remembers the first problem and stops the call. */
    private fun fail(why: String) {
        if (problem.isEmpty()) problem = why
        running = false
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
