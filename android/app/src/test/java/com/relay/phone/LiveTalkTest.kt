package com.relay.phone

import java.util.Base64
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString.Companion.encodeUtf8
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveTalkTest {
    /** Google, the call's sound and the clock, all pretended. */
    private class Scene : Link, Speaking {
        override var ready = true
        override var problem: String? = null
        val fromGoogle = ArrayDeque<JSONObject>()
        val sent = mutableListOf<JSONObject>()
        override fun next() = fromGoogle.removeFirstOrNull()
        override fun send(message: JSONObject) { sent += message }
        override fun close() = Unit
        var now = 0L
        var playing = 0L // When the last sound is over.
        var stops = 0
        override fun say(sound: ByteArray) { playing = maxOf(playing, now) + sound.size / 32 }
        override fun left() = maxOf(0L, playing - now).toInt()
        override fun stop() { stops++; playing = now }
        val saved = mutableListOf<String>()
        val talk = LiveTalk(this, this, 0, "Yes, sure") { saved += (if (it.byRelay) "Relay: " else "Business: ") + it.words }

        fun content(json: String) { fromGoogle += JSONObject("""{"serverContent":$json}""") }
        fun relaySays(words: String, ms: Int = 1000) {
            content("""{"modelTurn":{"parts":[{"inlineData":{"mimeType":"audio/pcm;rate=24000","data":"${Base64.getEncoder().encodeToString(ByteArray(48 * ms) { 1 })}"}}]}}""")
            content("""{"outputTranscription":{"text":"$words"}}""")
        }
        fun theySay(words: String) = content("""{"inputTranscription":{"text":"$words"}}""")
        fun done() = content("""{"turnComplete":true}""")
        /** Lets time pass, in steps of 20 milliseconds. */
        fun pass(ms: Int): LiveEnd? {
            repeat(ms / 20) { talk.tick(ByteArray(FRAME), now)?.let { return it }; now += 20 }
            return null
        }
        fun texts() = sent.mapNotNull { it.optJSONObject("clientContent")?.getJSONArray("turns")?.getJSONObject(0)?.getJSONArray("parts")?.getJSONObject(0)?.getString("text") }
    }

    @Test fun `both sides are saved in order, and the call ends after goodbye was heard`() = with(Scene()) {
        assertTrue(texts().single().contains("Yes, sure"))
        relaySays("Great! Is seven free?"); done()
        assertNull(pass(2000))
        theySay("Seven "); theySay("works.")
        assertNull(pass(500))
        relaySays("Perfect. "); relaySays("Thanks, goodbye!"); done()
        assertNull("the goodbye is still playing", pass(1900))
        assertTrue(pass(2000) is LiveEnd.Over)
        talk.finish()
        assertEquals(listOf("Relay: Great! Is seven free?", "Business: Seven works.", "Relay: Perfect. Thanks, goodbye!"), saved)
    }

    @Test fun `their sound goes to Google in pieces of 40 milliseconds`() = with(Scene()) {
        relaySays("Hi"); done()
        pass(200)
        val sounds = sent.mapNotNull { it.optJSONObject("realtimeInput")?.getJSONObject("audio") }
        assertEquals(5, sounds.size)
        assertEquals("audio/pcm;rate=16000", sounds[0].getString("mimeType"))
        assertEquals(FRAME * 2, Base64.getDecoder().decode(sounds[0].getString("data")).size)
    }

    @Test fun `Relay stops at once when they talk over it, also when Google already finished its sentence`() = with(Scene()) {
        relaySays("I would like to book a table", 5000)
        pass(1500)
        content("""{"interrupted":true}""")
        theySay("Wait, we are closed.")
        pass(20)
        assertEquals(1, stops); assertEquals(0, left())
        done(); pass(100)
        relaySays("Oh! What about Saturday?", 4000); done()
        pass(1000)
        theySay("Saturday is good.")
        pass(20)
        assertEquals(2, stops)
        relaySays("Great."); done(); pass(100)
        assertEquals(listOf("Relay: I would like to book a table", "Business: Wait, we are closed.", "Relay: Oh! What about Saturday?", "Business: Saturday is good.", "Relay: Great."), saved)
    }

    @Test fun `a goodbye that was cut off, or answered with a question, doesn't end the call`() = with(Scene()) {
        relaySays("Thanks. Goodbye.", 2000); content("""{"interrupted":true}"""); done()
        assertNull(pass(3000))
        relaySays("Thanks. Goodbye.", 2000); done()
        pass(1500)
        theySay("Wait, one more thing")
        assertNull(pass(4000))
        relaySays("Sure. Goodbye."); done(); pass(600)
        theySay("Thanks, bye")
        assertTrue(pass(3000) is LiveEnd.Over)
    }

    @Test fun `it hangs up after someone asks to stop, even if the AI doesn't say goodbye`() = with(Scene()) {
        relaySays("Hi."); done(); pass(1500)
        theySay("Please stop calling me.")
        pass(500)
        relaySays("I'm sorry about that."); done()
        assertTrue(pass(3000) is LiveEnd.Over)
        val other = Scene()
        other.relaySays("Hi."); other.done(); other.pass(1500)
        other.theySay("I don't want onions.")
        other.pass(100); other.relaySays("No onions."); other.done()
        assertNull(other.pass(3000))
    }

    @Test fun `silence gets one question, then the call ends`() = with(Scene()) {
        relaySays("Is seven free?"); done()
        assertNull(pass(14_000))
        assertTrue(texts().last().contains("still there"))
        relaySays("Are you still there?"); done()
        assertNull(pass(14_000))
        assertTrue(texts().last().contains("hang up"))
        relaySays("I can't hear anyone."); done()
        assertTrue(pass(3000) is LiveEnd.Over)
    }

    @Test fun `no call takes more than 10 minutes`() = with(Scene()) {
        var end: LiveEnd? = null
        while (end == null && now < 700_000) { theySay("And another thing."); relaySays("Okay."); done(); end = pass(5000) }
        assertTrue(end is LiveEnd.Over)
        assertTrue(now in 599_000..600_100)
        assertEquals(1, texts().count { it.contains("Time is almost up") })
    }

    @Test fun `when Google stops, their last words still get an answer`() {
        val broken = Scene()
        broken.relaySays("Is seven free?"); broken.done(); broken.pass(1500)
        broken.theySay("Yes, it is."); broken.pass(100)
        broken.problem = "gone"
        assertEquals("Yes, it is.", (broken.pass(20) as LiveEnd.Failed).unanswered)
        broken.talk.finish()
        assertEquals("the server saves them with the answer", listOf("Relay: Is seven free?"), broken.saved)
        assertEquals("Yes, sure", (Scene().pass(7000) as LiveEnd.Failed).unanswered)
        val talking = Scene()
        talking.relaySays("Let me see"); talking.pass(100); talking.problem = "gone"
        assertEquals("", (talking.pass(20) as LiveEnd.Failed).unanswered)
        assertEquals(listOf("Relay: Let me see"), talking.saved)
    }

    @Test fun `notes are sent in order, again after a problem, and never after an objection`() {
        val sent = mutableListOf<String>()
        var problem = true
        val notes = Notes { lines ->
            if (problem) { problem = false; throw java.io.IOException("offline") }
            sent += lines.map { it.words }
            Reply("Goodbye.", lines.any { it.words == "No notes" })
        }
        for (words in listOf("One", "Two", "No notes")) { notes.add(Said(false, words)); Thread.sleep(30) }
        notes.add(Said(false, "Secret"))
        notes.finish()
        assertEquals(listOf("One", "Two", "No notes"), sent)
        assertEquals("Goodbye.", notes.objection)
    }

    @Test fun `the opening keeps one voice, and every sentence is made once`() {
        val opening = Opening("Hi, I'm an AI assistant. I'd like a table.", "Hi, I'm an AI assistant. I'd like a table. Is it OK if I take notes?")
        val asked = mutableListOf<String>()
        val voice = OpeningVoice(opening) { asked += it; ByteArray(2) }
        opening.words.forEach { assertTrue(voice.make(it)!!.isNotEmpty()) }
        assertEquals(asked.toSet().size, asked.size)
        assertEquals(setOf(opening.ai, opening.reason, opening.notes, "Hi!", "Okay."), asked.toSet())
        val broken = OpeningVoice(opening) { throw java.io.IOException("no") }
        assertNull(broken.make("Hi!")); assertFalse(broken.works)
    }

    /** A real connection to a pretend Google on this computer. */
    @Test fun `it connects with the one-call key and nothing else, and hears that Google ended it`() {
        val received = LinkedBlockingQueue<String>()
        var google: WebSocket? = null
        MockWebServer().use { server ->
            server.enqueue(MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
                override fun onMessage(webSocket: WebSocket, text: String) {
                    google = webSocket
                    received += text
                    if ("setup" in text) webSocket.send("""{"setupComplete":{}}""".encodeUtf8()) // Google sends JSON as bytes.
                    else webSocket.send("""{"serverContent":{"turnComplete":true}}""")
                }
                override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { webSocket.close(code, reason) }
            }).build())
            server.start()
            val voice = LiveVoice(server.url("/live").toString()) { "auth_tokens/one" }
            fun wait(until: () -> Boolean) { val end = System.nanoTime() + 5_000_000_000; while (!until() && System.nanoTime() < end) Thread.sleep(5); assertTrue(until()) }
            voice.connect()
            wait { voice.ready }
            val request = server.takeRequest()
            assertEquals("Token auth_tokens/one", request.headers["Authorization"])
            assertFalse("the key isn't in the address", "one" in request.url.toString())
            assertEquals("""{"setup":{"model":"models/gemini-live-1"}}""", received.poll(1, TimeUnit.SECONDS))
            voice.send(JSONObject().put("hello", 1))
            var message: JSONObject? = null
            wait { message = message ?: voice.next(); message != null }
            assertTrue(message!!.getJSONObject("serverContent").getBoolean("turnComplete"))
            assertNull(voice.problem)
            google!!.close(1008, "inactive")
            wait { voice.problem != null }
            assertTrue("inactive" in voice.problem!!)
            voice.close()
        }
        val refused = LiveVoice("http://127.0.0.1:1/") { throw java.io.IOException("Your account can't use the live voice yet.") }
        refused.connect()
        val end = System.nanoTime() + 5_000_000_000
        while (refused.problem == null && System.nanoTime() < end) Thread.sleep(5)
        assertEquals("Your account can't use the live voice yet.", refused.problem)
    }
}
