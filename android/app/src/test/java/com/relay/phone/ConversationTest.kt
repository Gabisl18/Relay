package com.relay.phone

import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ConversationTest {
    private class PretendLine(val answer: Answer?, vararg heard: String?) : Line {
        val said = mutableListOf<String>()
        val interruptible = mutableListOf<String>()
        private val heard = heard.toMutableList()
        override fun whoAnswered() = answer
        override fun say(words: String, canInterrupt: Boolean) { said += words; if (canInterrupt) interruptible += words }
        override fun hear(): String? = if (heard.isEmpty()) null else heard.removeAt(0)
    }
    private val intro = "Hi, I'm an AI assistant."
    private val opening = "$intro Is it OK if I take notes?"

    private fun converse(line: Line, opening: String, ask: (String) -> Reply) = converse(line, intro, opening, ask)

    @Test fun `it opens as an AI, answers, and stops after goodbye`() {
        val line = PretendLine(Answer.PERSON, "Yes, that's fine", "Seven works", "never heard")
        val replies = ArrayDeque(listOf(Reply("Is seven free?", false), Reply("Thank you. Goodbye.", true)))
        val asked = mutableListOf<String>()
        assertEquals(OVER, converse(line, opening) { asked += it; replies.removeFirst() })
        assertEquals(listOf(opening, "Is seven free?", "Thank you. Goodbye."), line.said)
        assertEquals(listOf("Yes, that's fine", "Seven works"), asked)
        assertEquals("nobody can cut off the opening", listOf("Is seven free?"), line.interruptible)
    }

    @Test fun `voicemail gets no message`() {
        val line = PretendLine(Answer.VOICEMAIL)
        assertEquals(VOICEMAIL, converse(line, opening) { error("not asked") })
        assertTrue(line.said.isEmpty())
    }

    @Test fun `a phone that asks who is calling gets an honest answer, then the person hears the whole opening`() {
        val line = PretendLine(Answer.SCREENING, "Thanks, stay on the line", "", "Hello?", "Yes")
        assertEquals(OVER, converse(line, opening) { Reply("Goodbye.", true) })
        assertEquals(listOf(intro, opening, "Goodbye."), line.said)
    }

    @Test fun `after screening, voicemail or nobody ends the call without a message`() {
        val voicemail = PretendLine(Answer.SCREENING, "Sam is not available, please leave a message")
        assertEquals(VOICEMAIL, converse(voicemail, opening) { error("not asked") })
        assertEquals(listOf(intro), voicemail.said)
        assertEquals(SCREENED, converse(PretendLine(Answer.SCREENING, "", "", "", "", "", ""), opening) { error("not asked") })
        assertEquals(SCREENED, converse(PretendLine(Answer.SCREENING, null), opening) { error("not asked") })
        val again = PretendLine(Answer.SCREENING, "Say your name", "Say your name", "Say your name")
        assertEquals(SCREENED, converse(again, opening) { error("not asked") })
        assertEquals(listOf(intro, intro, intro), again.said)
    }

    @Test fun `a voicemail greeting that starts slowly is noticed later`() =
        assertEquals(VOICEMAIL, converse(PretendLine(Answer.PERSON, "Leave a message after the tone"), opening) { error("not asked") })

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
        assertTrue(converse(line, opening) { throw IOException("offline") }.message.contains("offline"))
        assertTrue(line.said.last().endsWith("Goodbye."))
    }
}
