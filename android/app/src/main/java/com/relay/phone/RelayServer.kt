package com.relay.phone

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.OffsetDateTime
import java.util.Base64
import org.json.JSONArray
import org.json.JSONObject

const val SITE = "https://relay-chi-roan.vercel.app"
private const val PHONE_CALL = "https://udzebhsqiopopidjughc.supabase.co/functions/v1/phone-call"

/** The website's plan for one call. */
class Plan(val callId: String, val key: String, val name: String, val number: String, val intro: String, val words: String, val accountId: String, val accountName: String, val voice: String?, /** For a scheduled call. */ val at: Long? = null)

/** Once they [agreed] to notes, the live voice can take over. Then the words are empty. */
class Reply(val words: String, val finished: Boolean, val agreed: Boolean = false)

/** Relay said no, so trying the same again won't help. */
class Refused(message: String) : IOException(message)

/** Talks to Relay online. The key works for this one call only. Never call it on the main thread. */
class RelayServer(val callId: String, val key: String) {
    /** A call that the user started on the website now. */
    fun open() = plan("open")
    /** What a scheduled call is, and its time. Nothing starts. */
    fun later() = plan("when")
    /** Starts a scheduled call. The website refuses when it was canceled, or when it isn't the time. */
    fun start() = plan("start")

    private fun plan(action: String): Plan {
        val plan = ask(action)
        val account = plan.getJSONObject("account")
        val number = usNumber(plan.getString("number")) ?: throw IOException("Relay can only call normal US numbers.")
        return Plan(callId, key, plan.getString("name"), number, plan.optString("intro").ifEmpty { plan.getString("words") }, plan.getString("words"), account.getString("id"), account.getString("name"), account.optString("voice").ifEmpty { null },
            plan.optString("at").takeIf { it.isNotEmpty() && it != "null" }?.let { OffsetDateTime.parse(it).toInstant().toEpochMilli() })
    }

    fun say(words: String, live: Boolean = false) = ask("say", words) { if (live) put("live", true) }
        .let { Reply(it.getString("words"), it.getBoolean("finished"), live && it.optBoolean("agreed")) }

    /** A key for one conversation with the live voice. */
    fun liveKey(speaker: String?): String = ask("live") { put("speaker", speaker) }.getString("token")

    /** One sentence of the opening, in the live voice's own voice. */
    fun voice(words: String, speaker: String?): ByteArray = wavToCallSound(Base64.getDecoder().decode(ask("voice", words, waitMs = 9_000) { put("speaker", speaker) }.getString("audio")))

    fun save(lines: List<Said>): Reply {
        val list = JSONArray()
        for (line in lines) list.put(JSONObject().put("speaker", if (line.byRelay) "Relay" else "Business").put("words", line.words))
        return ask("lines") { put("lines", list) }.let { Reply(it.getString("words"), it.getBoolean("finished")) }
    }

    /** The reason explains a call where nobody talked. */
    fun end(reason: String? = null) { ask("end") { put("reason", reason) } }

    private fun ask(action: String, words: String? = null, waitMs: Int = 30_000, more: JSONObject.() -> Unit = {}): JSONObject {
        val (status, text) = post(JSONObject().put("callId", callId).put("key", key).put("action", action).put("words", words).apply(more), waitMs)
        val reply = runCatching { JSONObject(text) }.getOrDefault(JSONObject())
        val problem = reply.optString("error").ifEmpty { "Relay didn't answer (code $status)." }
        if (status in 400..499) throw Refused(problem)
        if (status != 200) throw IOException(problem)
        return reply
    }

    companion object {
        /** A wrong key must be refused with 403. That proves the phone can reach Relay. */
        fun canReach() = post(JSONObject().put("callId", "none")).first == 403

        private fun post(body: JSONObject, waitMs: Int = 30_000): Pair<Int, String> {
            val connection = URL(PHONE_CALL).openConnection() as HttpURLConnection
            try {
                connection.requestMethod = "POST"
                connection.connectTimeout = 10_000
                connection.readTimeout = waitMs
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.setRequestProperty("x-region", "us-west-2") // Next to the database, so each answer is a little faster.
                connection.outputStream.use { it.write(body.toString().toByteArray()) }
                val status = connection.responseCode
                val stream = if (status < 400) connection.inputStream else connection.errorStream
                return status to (stream?.bufferedReader()?.use { it.readText() } ?: "")
            } finally {
                connection.disconnect()
            }
        }
    }
}
