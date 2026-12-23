package com.relay.phone

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

const val SITE = "https://relay-chi-roan.vercel.app"
private const val PHONE_CALL = "https://udzebhsqiopopidjughc.supabase.co/functions/v1/phone-call"

/** The website's plan for one call. */
class Plan(val callId: String, val key: String, val name: String, val number: String, val intro: String, val words: String, val accountId: String, val accountName: String, val voice: String?)

class Reply(val words: String, val finished: Boolean)

/** Talks to Relay online. The key works for this one call only. Never call it on the main thread. */
class RelayServer(private val callId: String, private val key: String) {
    fun open(): Plan {
        val plan = ask("open")
        val account = plan.getJSONObject("account")
        val number = usNumber(plan.getString("number")) ?: throw IOException("Relay can only call normal US numbers.")
        return Plan(callId, key, plan.getString("name"), number, plan.optString("intro").ifEmpty { plan.getString("words") }, plan.getString("words"), account.getString("id"), account.getString("name"), account.optString("voice").ifEmpty { null })
    }

    fun say(words: String) = ask("say", words).let { Reply(it.getString("words"), it.getBoolean("finished")) }

    /** The reason explains a call where nobody talked. */
    fun end(reason: String? = null) { ask("end", reason = reason) }

    private fun ask(action: String, words: String? = null, reason: String? = null): JSONObject {
        val (status, text) = post(JSONObject().put("callId", callId).put("key", key).put("action", action).put("words", words).put("reason", reason))
        val reply = runCatching { JSONObject(text) }.getOrDefault(JSONObject())
        if (status != 200) throw IOException(reply.optString("error").ifEmpty { "Relay didn't answer (code $status)." })
        return reply
    }

    companion object {
        /** A wrong key must be refused with 403. That proves the phone can reach Relay. */
        fun canReach() = post(JSONObject().put("callId", "none")).first == 403

        private fun post(body: JSONObject): Pair<Int, String> {
            val connection = URL(PHONE_CALL).openConnection() as HttpURLConnection
            try {
                connection.requestMethod = "POST"
                connection.connectTimeout = 10_000
                connection.readTimeout = 30_000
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
