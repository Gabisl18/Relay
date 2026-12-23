package com.relay.phone

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.CompletableFuture
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/** A voice the user can choose. The same list is in supabase/functions/_shared/voices.ts, and a test compares them. */
class Speaker(val name: String, val woman: Boolean, place: Int, val file: String) {
    val sample = "samples/31m/en/en-us/${if (woman) "female" else "male"}/${place}_${name.lowercase()}_$file/question_01.ogg"
}

val SPEAKERS = listOf(
    Speaker("Zoey", true, 1, "NbpkqMVS3CJeq2j8"), Speaker("Juniper", true, 2, "NIWIOv5vTi5eRMj8"),
    Speaker("Everly", true, 3, "vjFyp2BcCyTlUmYb"), Speaker("Harper", true, 4, "4SZHfMpw-p46Ywgs"),
    Speaker("Hadley", true, 5, "bXwrkHhURL1VFJdG"), Speaker("Delia", true, 6, "nGzMHMPAWGaJFHOo"),
    Speaker("Easton", false, 1, "LMDIYE0Oa377Qh6Z"), Speaker("Micah", false, 2, "40QrMVgAxFiUnP9f"),
    Speaker("Trevor", false, 3, "0zLApsZfVLLNaEGl"), Speaker("Russell", false, 4, "_6Aslh2DxfmnRLmP"),
    Speaker("Preston", false, 5, "qIxlZ7Ei8KvWlyQH"), Speaker("Miles", false, 6, "d9XCyhjo4JhkHF1d"),
)

const val MODEL = "https://huggingface.co/gradium/phonon-31m-en/resolve/a924866d9e6e2ad91fc3c797d3ef28587f021026"
const val VOICE_FILES = "https://huggingface.co/gradium/phonon-voices/resolve/6eb682034a8b7ddf8b0cc14664975b93f1bcb403"

/** How much sound to have ready before Relay starts a sentence. It grows when the phone is too busy to keep up. */
class Pace {
    /** In milliseconds. */
    var buffer = 160
        private set
    private var latest = 0L

    /** The next piece came this many milliseconds after the sound before it had ended. */
    fun late(milliseconds: Long) { latest = maxOf(latest, milliseconds) }

    /** After each sentence. */
    fun next() {
        buffer = if (latest > 0) (buffer + latest.toInt() + 80).coerceAtMost(LIMIT) else maxOf(160, buffer - 80)
        slow = if (latest > 400) slow + 1 else 0
        latest = 0
    }

    private var slow = 0
    /** Two sentences in a row had a gap that anyone would notice. */
    val tooSlow get() = slow >= 2

    private companion object { const val LIMIT = 700 }
}

/** The voice's files. They are downloaded once, and stay in the app's private folder. */
class VoiceFiles(context: Context) {
    val folder = File(context.filesDir, "voice")
    private class Part(val name: String, val from: String, val sha256: String?)
    private val model = Part("model.q8.gguf", "$MODEL/model.q8.gguf", "a7d9aad2cd6dc66473f24a08bc6d2939030ef4d751ef82349361fbef3272dbae")
    private fun parts(speaker: Speaker) = listOf(model, Part("config.json", "$MODEL/config.json", null), Part("tokenizer.json", "$MODEL/tokenizer.json", null),
        Part("${speaker.name}.safetensors", "$VOICE_FILES/voices/${speaker.file}.safetensors", null))

    fun has(speaker: Speaker) = parts(speaker).all { File(folder, it.name).exists() }
    val hasModel get() = File(folder, model.name).exists()

    /** Downloads what is missing. A broken download is never used. Call it from a background thread. */
    fun download(speaker: Speaker, progress: (Int) -> Unit) {
        folder.mkdirs()
        for (part in parts(speaker)) {
            val file = File(folder, part.name)
            if (file.exists()) continue
            val unfinished = File(folder, "${part.name}.part")
            val connection = URL(part.from).openConnection() as HttpURLConnection
            try {
                connection.connectTimeout = 15_000
                connection.readTimeout = 30_000
                if (connection.responseCode != 200) throw IOException("The voice couldn't be downloaded (code ${connection.responseCode}).")
                val size = connection.contentLengthLong
                val check = MessageDigest.getInstance("SHA-256")
                var done = 0L
                connection.inputStream.use { from ->
                    unfinished.outputStream().use { to ->
                        val piece = ByteArray(64 * 1024)
                        while (true) {
                            val count = from.read(piece)
                            if (count < 0) break
                            to.write(piece, 0, count)
                            check.update(piece, 0, count)
                            done += count
                            if (part === model && size > 0) progress((done * 100 / size).toInt())
                        }
                    }
                }
                val sum = check.digest().joinToString("") { "%02x".format(it) }
                if (size > 0 && done != size || part.sha256 != null && sum != part.sha256) throw IOException("The voice's download was damaged. Try again.")
                if (!unfinished.renameTo(file)) throw IOException("The voice couldn't be saved.")
            } finally {
                connection.disconnect()
                unfinished.delete()
            }
        }
    }
}

/**
 * A human-sounding voice, made on this phone by Phonon (https://github.com/gradium-ai/xn-ptts). It runs in a web view that nobody
 * sees and that can't open the internet. Use it from a background thread.
 */
@SuppressLint("SetJavaScriptEnabled")
class HumanVoice(private val context: Context, private val speaker: Speaker) {
    private val main = Handler(Looper.getMainLooper())
    private val files = VoiceFiles(context)
    private val ready = CompletableFuture<Int>()
    private val sounds = LinkedBlockingQueue<Pair<Int, ByteArray?>>() // The number of the sentence, then its sound. Null at its end.
    @Volatile private var web: WebView? = null
    @Volatile private var number = 0
    @Volatile private var closed = false
    private val pace = Pace()

    init {
        main.post {
            try { web = open() } catch (e: Exception) { ready.completeExceptionally(e) }
        }
        try { ready.get(15, TimeUnit.SECONDS) } catch (e: Exception) { close(); throw IOException("The voice didn't start: ${e.cause?.message ?: e}") }
    }

    private fun open() = WebView(context.applicationContext).apply {
        settings.javaScriptEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false) // It isn't on the screen, but it's needed now.
        addJavascriptInterface(Ears(), "app")
        webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = answer(request.url.host, request.url.path.orEmpty().trimStart('/'))
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                Log.w(TAG, "the voice stopped working")
                ready.completeExceptionally(IOException("it stopped"))
                this@HumanVoice.close()
                return true
            }
        }
        loadUrl("https://$HOST/voice.html?speaker=${speaker.name}")
    }

    /** Only the app's own files. Everything else is refused, so the page can't reach the internet. */
    private fun answer(host: String?, path: String): WebResourceResponse {
        val stream = if (host != HOST || ".." in path) null else runCatching {
            if (path.startsWith("files/")) File(files.folder, path.removePrefix("files/")).inputStream() else context.assets.open("voice/$path")
        }.getOrNull()
        val kind = when (path.substringAfterLast('.')) { "html" -> "text/html"; "js" -> "text/javascript"; "wasm" -> "application/wasm"; "json" -> "application/json"; else -> "application/octet-stream" }
        return if (stream == null) WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), "".byteInputStream())
        else WebResourceResponse(kind, if (kind.startsWith("text")) "utf-8" else null, stream)
    }

    /** What the page may call. */
    private inner class Ears {
        @JavascriptInterface fun ready(rate: Int) { ready.complete(rate) }
        @JavascriptInterface fun failed(problem: String) { Log.w(TAG, "voice: $problem"); ready.completeExceptionally(IOException(problem)); sounds.add(number to null) }
        @JavascriptInterface fun sound(id: Int, part: String) { sounds.add(id to Base64.decode(part, Base64.DEFAULT)) }
        @JavascriptInterface fun done(id: Int) { sounds.add(id to null) }
    }

    /** Makes the words into sound for the call, piece by piece. Throws when the first piece is late, so another voice can say it. */
    @Synchronized fun speak(words: String, onSound: (ByteArray) -> Unit) {
        val mine = ++number
        sounds.clear()
        val change = Resampler(ready.get())
        main.post { web?.evaluateJavascript("speak($mine, ${JSONObject.quote(words)})", null) }
        val pace = pace
        val waiting = ArrayList<ByteArray>() // Said together once there is enough, so a busy phone doesn't leave gaps.
        var began = 0L
        var said = 0
        var first = true
        fun say(sound: ByteArray, all: Boolean) {
            waiting.add(sound)
            if (began == 0L && !all && waiting.sumOf { it.size } / 32 < pace.buffer) return
            val now = SystemClock.elapsedRealtime()
            if (began == 0L) began = now else pace.late(now - began - said)
            for (piece in waiting) { said += piece.size / 32; onSound(piece) }
            waiting.clear()
        }
        while (true) {
            if (closed) throw IOException("the voice is closed")
            val (id, part) = sounds.poll(if (first) FIRST_MS else NEXT_MS, TimeUnit.MILLISECONDS) ?: throw IOException("the voice was too slow")
            if (number != mine) return // Someone stopped it.
            if (id != mine) continue
            if (part == null) { if (first) throw IOException("the voice made no sound"); break }
            first = false
            say(change.add(part), all = false)
        }
        say(toBytes(change.end()), all = true)
        pace.next()
        if (pace.tooSlow) throw IOException("this phone is too busy for the human voice")
    }

    /** Forgets the rest of the sentence, because the other person is talking. */
    fun stop() {
        val old = number++
        sounds.add(old to null)
        main.post { web?.evaluateJavascript("stop()", null) }
    }

    fun close() {
        closed = true
        main.post { web?.destroy(); web = null }
    }

    private companion object {
        const val HOST = "voice.relay.invalid" // It doesn't exist. The app answers every request itself.
        const val FIRST_MS = 1_200L
        const val NEXT_MS = 2_500L
    }
}
