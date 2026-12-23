package com.relay.phone

import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import org.json.JSONObject

private const val GOOGLE = "https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained"

/** Connects to Gemini Live with a key for one conversation. Relay's instructions are locked into the key by the server. */
class LiveVoice(private val address: String = GOOGLE, private val key: () -> String) : Link {
    private val messages = ConcurrentLinkedQueue<JSONObject>()
    private val client = OkHttpClient.Builder().connectTimeout(5, TimeUnit.SECONDS).readTimeout(0, TimeUnit.SECONDS).build()
    @Volatile private var socket: WebSocket? = null
    @Volatile private var closed = false
    @Volatile override var ready = false
        private set
    @Volatile override var problem: String? = null
        private set

    /** Starts in the background. No sound is sent until [LiveTalk] starts. */
    fun connect() {
        thread(name = "relay-live") {
            try {
                val request = Request.Builder().url(address).header("Authorization", "Token ${key()}").build()
                if (!closed) socket = client.newWebSocket(request, listener)
                if (closed) socket?.cancel()
            } catch (e: Exception) {
                problem = e.message ?: "$e"
            }
        }
    }

    private val listener = object : WebSocketListener() {
        // Google takes all settings from the key, and ignores the ones here.
        override fun onOpen(webSocket: WebSocket, response: Response) { webSocket.send("""{"setup":{"model":"models/gemini-live-1"}}""") }
        override fun onMessage(webSocket: WebSocket, text: String) {
            val message = runCatching { JSONObject(text) }.getOrNull() ?: return
            if (message.has("setupComplete")) ready = true else messages.add(message)
        }
        override fun onMessage(webSocket: WebSocket, bytes: ByteString) = onMessage(webSocket, bytes.utf8())
        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { stopped("Google ended it ($code $reason)") }
        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { stopped("the connection failed (${response?.code ?: t})") }
    }

    private fun stopped(why: String) { if (problem == null) problem = why }

    override fun next(): JSONObject? = messages.poll()

    override fun send(message: JSONObject) {
        val socket = socket ?: return
        // More than about 3 seconds of sound is waiting, so the internet is too slow for a conversation.
        if (!socket.send(message.toString()) || socket.queueSize() > 130_000) stopped("the internet is too slow")
    }

    override fun close() {
        closed = true
        socket?.close(1000, null)
        client.dispatcher.executorService.shutdown()
    }
}

/** Sends what both sides said to the server, in order. */
class Notes(private val send: (List<Said>) -> Reply) {
    private val waiting = ArrayList<Said>()
    private val work = java.util.concurrent.Executors.newSingleThreadExecutor()
    /** They don't want notes. The server forgot what they said, and these are Relay's last words. */
    @Volatile var objection: String? = null
        private set

    fun add(line: Said) {
        synchronized(waiting) { waiting.add(line) }
        work.execute(::sendAll)
    }

    private fun sendAll() {
        if (objection != null) return
        val lines = synchronized(waiting) { waiting.take(20) }
        if (lines.isEmpty()) return
        // What wasn't sent goes with the next line.
        val reply = try { send(lines) } catch (e: java.io.IOException) { return }
        synchronized(waiting) { repeat(lines.size) { waiting.removeAt(0) } }
        if (reply.finished) objection = reply.words
    }

    /** Waits until everything is saved, or a few seconds. */
    fun finish() {
        work.execute(::sendAll)
        work.shutdown()
        work.awaitTermination(6, TimeUnit.SECONDS)
    }
}

/** Google's voice for the opening, so the voice stays the same when the live voice takes over. */
class OpeningVoice(private val opening: Opening, private val get: (String) -> ByteArray) {
    private val made = java.util.concurrent.ConcurrentHashMap<String, ByteArray>()
    @Volatile var works = true
        private set

    /** Null when Google can't make it. Then the phone's voice says it. */
    fun make(words: String): ByteArray? {
        if (!works) return null
        return try {
            opening.parts(words).map { part -> made.getOrPut(part) { get(part) } }.reduce { all, part -> all + silence(120) + part }
        } catch (e: java.io.IOException) {
            works = false // For the rest of the opening, so the voice doesn't change back and forth.
            null
        }
    }
}
