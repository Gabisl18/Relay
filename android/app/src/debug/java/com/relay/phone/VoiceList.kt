package com.relay.phone

import android.app.Activity
import android.os.Bundle
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import java.io.File
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * Developers only: how fast each American voice on this phone makes one sentence. Any installed voice app counts.
 * Start it with: adb shell am start -n com.relay.phone/.VoiceList
 */
class VoiceList : Activity() {
    private fun note(text: String) = Log.i("RelayPretend", text)

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        thread {
            try { measure() } catch (e: Exception) { note("PROBLEM $e") }
            note("done")
            finish()
        }
    }

    private fun measure() {
        val ready = CompletableFuture<Int>()
        val speaker = TextToSpeech(this) { ready.complete(it) }
        ready.get(10, TimeUnit.SECONDS)
        note("voice apps: ${speaker.engines.map { it.name }}, used: ${speaker.defaultEngine}, voice: ${speaker.voice?.name}")
        for (voice in speaker.voices.filter { it.locale.toLanguageTag() == "en-US" }.sortedBy { it.name }) {
            speaker.voice = voice
            val times = (1..2).map { make(speaker) } // The first one includes loading the voice.
            note("${voice.name} quality ${voice.quality} online ${voice.isNetworkConnectionRequired} ${if ("notInstalled" in voice.features) "not installed" else ""} first ${times[0]}, then ${times[1]}")
        }
        speaker.shutdown()
    }

    private fun make(speaker: TextToSpeech): String {
        val file = File.createTempFile("voice", ".wav", cacheDir)
        try {
            val done = CompletableFuture<Boolean>()
            speaker.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(id: String) = Unit
                override fun onDone(id: String) { if (id == file.name) done.complete(true) }
                @Deprecated("Android still requires it") override fun onError(id: String) { done.complete(false) }
            })
            val start = SystemClock.elapsedRealtime()
            speaker.synthesizeToFile("Seven thirty works for us. Can you put the table under Dana, please?", Bundle(), file, file.name)
            if (!done.get(8, TimeUnit.SECONDS)) return "failed"
            return "${SystemClock.elapsedRealtime() - start} ms for ${wavToCallSound(file.readBytes()).size / 32} ms of speech"
        } catch (e: java.util.concurrent.TimeoutException) {
            return "too slow"
        } finally {
            file.delete()
        }
    }
}
