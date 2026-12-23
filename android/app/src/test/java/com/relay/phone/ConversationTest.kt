package com.relay.phone

import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ConversationTest {
    private class PretendLine(val answer: Answer?, vararg heard: String?) : Line {
        val said = mutableListOf<String>()
        private val heard = heard.toMutableList()
        override fun whoAnswered() = answer
        override fun say(words: String) { said += words }
        override fun hear(): String? = if (heard.isEmpty()) null else heard.removeAt(0)
    }
    private val opening = "Hi, I'm an AI assistant."

    @Test fun `it opens as an AI, answers, and stops after goodbye`() {
        val line = PretendLine(Answer.PERSON, "Yes, that's fine", "Seven works", "never heard")
        val replies = ArrayDeque(listOf(Reply("Is seven free?", false), Reply("Thank you. Goodbye.", true)))
        val asked = mutableListOf<String>()
        assertEquals(OVER, converse(line, opening) { asked += it; replies.removeFirst() })
        assertEquals(listOf(opening, "Is seven free?", "Thank you. Goodbye."), line.said)
        assertEquals(listOf("Yes, that's fine", "Seven works"), asked)
    }

    @Test fun `voicemail gets no message`() {
        val line = PretendLine(Answer.VOICEMAIL)
        assertEquals(VOICEMAIL, converse(line, opening) { error("not asked") })
        assertTrue(line.said.isEmpty())
    }

    @Test fun `it asks once when nobody talks, then says goodbye`() {
        val line = PretendLine(Answer.PERSON, "", "")
        converse(line, opening) { error("not asked") }
        assertEquals(3, line.said.size)
        assertTrue(line.said.last().endsWith("Goodbye."))
    }

    @Test fun `it stops when they hang up, and says so when the internet is gone`() {
        assertEquals(OVER, converse(PretendLine(Answer.PERSON, null), opening) { error("not asked") })
        assertEquals(OVER, converse(PretendLine(null), opening) { error("not asked") })
        val line = PretendLine(Answer.PERSON, "Hello")
        assertTrue(converse(line, opening) { throw IOException("offline") }.contains("offline"))
        assertTrue(line.said.last().endsWith("Goodbye."))
    }
}
