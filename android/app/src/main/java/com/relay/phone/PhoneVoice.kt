package com.relay.phone

import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.util.Log
import java.io.File
import java.io.IOException
import java.util.Locale
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * Relay's voice and hearing on this phone. Both are free. Use them from a background thread: each call waits for its result.
 * The human voice speaks if the user chose one. The phone's own voice is there when it can't.
 */
class PhoneVoice(private val context: Context, speakerName: String? = null) {
    @Volatile private var human: HumanVoice? = null
    private val main = Handler(Looper.getMainLooper())
    private val speaker: TextToSpeech
    private var recognizer: SpeechRecognizer? = null
    private val usual: Voice?
    /** True when the words are understood on the phone, without sending the sound anywhere. */
    val onDevice = SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

    init {
        val ready = CompletableFuture<Int>()
        speaker = TextToSpeech(context) { ready.complete(it) }
        if (ready.get(10, TimeUnit.SECONDS) != TextToSpeech.SUCCESS) throw IOException("This phone's voice didn't start.")
        speaker.setLanguage(Locale.US)
        usual = speaker.voice
        val chosen = context.getSharedPreferences("relay", Context.MODE_PRIVATE).getString("voice", null)
        choices().firstOrNull { it.name == chosen }?.let { speaker.voice = it }
        SPEAKERS.firstOrNull { it.name == speakerName && VoiceFiles(context).has(it) }?.let {
            try { human = HumanVoice(context, it) } catch (e: IOException) { Log.w(TAG, "${e.message} The phone's own voice speaks instead.") }
        }
    }

    /** The American voices on this phone, the usual one first. Online ones often sound more natural. */
    fun choices(): List<Voice> = listOfNotNull(usual) + speaker.voices.orEmpty()
        .filter { it.locale.toLanguageTag() == "en-US" && it.name != usual?.name && TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features }
        .sortedBy { it.name }

    val chosen: String? get() = speaker.voice?.name

    /** Plays a short example on the phone's speaker, not on a call. */
    fun tryOut(voice: Voice) {
        speaker.voice = voice
        speaker.speak("Hi, I'm an AI assistant calling on behalf of Dana. Do you have a table for four on Friday, around seven?", TextToSpeech.QUEUE_FLUSH, null, "example")
    }

    /** Turns Relay's words into sound for the call. The first piece comes as early as possible. */
    fun speak(words: String, onSound: (ByteArray) -> Unit) {
        val voice = human
        if (voice != null) {
            var began = false
            try { return voice.speak(words) { began = true; onSound(it) } } catch (e: IOException) {
                Log.w(TAG, "${e.message}, so the phone's own voice goes on")
                human = null // For the rest of the call, so the voice doesn't change back and forth.
                voice.close()
                if (began) return
            }
        }
        val (first, rest) = firstSentence(words)
        onSound(makeOnPhone(first))
        if (rest.isNotEmpty()) onSound(makeOnPhone(rest))
    }

    /** All of the words' sound at once. */
    fun make(words: String): ByteArray = java.io.ByteArrayOutputStream().also { out -> speak(words, out::write) }.toByteArray()

    /** The other person is talking, so the rest isn't needed. */
    fun stopSpeaking() { human?.stop() }

    @Synchronized private fun makeOnPhone(words: String): ByteArray {
        if (speaker.voice?.isNetworkConnectionRequired == true) {
            try { return make(words, 2_500) } catch (e: Exception) { Log.w(TAG, "the online voice was too slow or failed, so the phone's own voice goes on: $e") }
            speaker.stop()
            speaker.voice = usual // For the rest of the call, so the voice doesn't change back and forth.
        }
        return make(words, 20_000)
    }

    private fun make(words: String, longestMs: Long): ByteArray {
        val file = File.createTempFile("words", ".wav", context.cacheDir)
        try {
            val done = CompletableFuture<Boolean>()
            speaker.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(id: String) = Unit
                override fun onDone(id: String) { if (id == file.name) done.complete(true) }
                @Deprecated("Android still requires it") override fun onError(id: String) { done.complete(false) }
            })
            speaker.synthesizeToFile(words, Bundle(), file, file.name)
            if (!done.get(longestMs, TimeUnit.MILLISECONDS)) throw IOException("The phone couldn't make Relay's voice.")
            return wavToCallSound(file.readBytes())
        } finally {
            file.delete()
        }
    }

    /**
     * Turns the other person's sound into words. Returns "" when there were none. The phone's recognizer can stop working
     * in the middle of a call, so it gets a second try with a new one before Relay says it didn't hear them.
     */
    fun understand(sound: ByteArray): String {
        repeat(2) {
            try { return tryToUnderstand(sound) } catch (e: IOException) { Log.w(TAG, "hearing: ${e.message}") }
            main.post { recognizer?.destroy(); recognizer = null }
        }
        return ""
    }

    private fun tryToUnderstand(sound: ByteArray): String {
        val heard = CompletableFuture<String>()
        val words = HeardWords()
        fun wordsIn(results: Bundle?) = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
        val (read, write) = ParcelFileDescriptor.createPipe()
        thread(name = "relay-hearing") {
            // The phone may stop reading early, and that's fine.
            runCatching { ParcelFileDescriptor.AutoCloseOutputStream(write).use { it.write(shorterPauses(louder(sound))); it.write(silence(600)) } }
        }
        val ask = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE) // Listen until the sound ends, even after a pause.
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, read)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, RATE)
        main.post {
            try {
                val ears = recognizer ?: (if (onDevice) SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
                    else SpeechRecognizer.createSpeechRecognizer(context)).also { recognizer = it }
                ears.setRecognitionListener(object : RecognitionListener {
                    override fun onResults(results: Bundle?) {
                        words.finished(wordsIn(results))
                        heard.complete(words.text)
                    }
                    override fun onSegmentResults(results: Bundle) = words.finished(wordsIn(results))
                    override fun onEndOfSegmentedSession() { heard.complete(words.text) }
                    override fun onPartialResults(results: Bundle?) = words.soFar(wordsIn(results))
                    override fun onError(error: Int) {
                        if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) heard.complete(words.text)
                        else heard.completeExceptionally(IOException("The phone couldn't turn speech into words (code $error)."))
                    }
                    override fun onReadyForSpeech(params: Bundle?) = Unit
                    override fun onBeginningOfSpeech() = Unit
                    override fun onRmsChanged(rmsdB: Float) = Unit
                    override fun onBufferReceived(buffer: ByteArray?) = Unit
                    override fun onEndOfSpeech() = Unit
                    override fun onEvent(eventType: Int, params: Bundle?) = Unit
                })
                ears.startListening(ask)
            } catch (e: RuntimeException) {
                heard.completeExceptionally(e)
            }
        }
        try {
            return heard.get(15, TimeUnit.SECONDS).trim()
        } catch (e: java.util.concurrent.ExecutionException) {
            throw IOException(e.cause?.message ?: "The phone couldn't turn speech into words.")
        } catch (e: java.util.concurrent.TimeoutException) {
            throw IOException("The phone took too long to turn speech into words.")
        } finally {
            read.close()
        }
    }

    fun close() {
        human?.close()
        speaker.shutdown()
        main.post { recognizer?.destroy(); recognizer = null }
    }
}
