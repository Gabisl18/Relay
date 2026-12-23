package com.relay.phone

import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ConversationTest {
    private class PretendLine(val answer: Answer?, vararg heard: String?, val refused: Set<Way> = emptySet(), var cuts: Int = 0, val early: Boolean = false, val liveEnd: LiveEnd? = null) : Line {
        val live = mutableListOf<String>()
        override fun live(agreed: String) = liveEnd.also { live += agreed }
        val said = mutableListOf<String>()
        val interruptible = mutableListOf<String>()
        private val heard = heard.toMutableList()
        override fun whoAnswered() = answer
        override fun say(words: String, canInterrupt: Boolean, finish: Boolean): Boolean {
            said += words
            if (canInterrupt && !finish) interruptible += words
            return canInterrupt && (!finish || early) && cuts-- > 0
        }
        val used = mutableListOf<Way>()
        override fun use(way: Way) = (way !in refused).also { if (it) used += way }
        override fun hear(): String? = if (heard.isEmpty()) null else heard.removeAt(0)
    }
    private val intro = "Hi, I'm an AI assistant."
    private val notes = "Is it OK if I take notes?"
    private val opening = "$intro $notes"
    private val ai = "Hi, I'm an AI assistant calling on behalf of Dana."
    private val reason = "I'd like a table for four."

    private fun converse(line: Line, opening: String, ask: (String) -> Reply) = converse(line, intro, opening, ask)

    @Test fun `it opens as an AI, answers, and stops after goodbye`() {
        val line = PretendLine(Answer.PERSON, "Yes, that's fine", "Seven works", "never heard")
        val replies = ArrayDeque(listOf(Reply("Is seven free?", false), Reply("Thank you. Goodbye.", true)))
        val asked = mutableListOf<String>()
        assertEquals(OVER, converse(line, opening) { asked += it; replies.removeFirst() })
        assertEquals(listOf(intro, notes, "Is seven free?", "Thank you. Goodbye."), line.said)
        assertEquals(listOf("Yes, that's fine", "Seven works"), asked)
        assertEquals("nobody can cut off that it's an AI, or the question about notes", listOf("Is seven free?"), line.interruptible)
    }

    @Test fun `the live voice starts only after a yes, and the usual way goes on when it fails`() {
        val good = PretendLine(Answer.PERSON, "Who is this?", "Yes", liveEnd = LiveEnd.Over(NO_NOTES))
        val replies = ArrayDeque(listOf(Reply("I'm an AI. Is that OK?", false), Reply("", false, agreed = true)))
        assertEquals(NO_NOTES, converse(good, opening) { replies.removeFirst() })
        assertEquals(listOf("Yes"), good.live)
        assertEquals(listOf(intro, notes, "I'm an AI. Is that OK?"), good.said)
        for ((line, expected) in listOf(
            PretendLine(Answer.PERSON, "Yes", liveEnd = LiveEnd.Failed("Seven works", "offline")) to listOf("Yes", "Seven works"),
            PretendLine(Answer.PERSON, "Yes", "Eight works", liveEnd = LiveEnd.Failed("", "offline")) to listOf("Yes", "Eight works"),
            PretendLine(Answer.PERSON, "Yes") to listOf("Yes", "Yes"),
        )) {
            val asked = mutableListOf<String>()
            assertEquals(OVER, converse(line, opening) { asked += it; if (asked.size == 1) Reply("", false, agreed = true) else Reply("Goodbye.", true, agreed = true) })
            assertEquals(expected, asked)
            assertEquals("it doesn't try again", 1, line.live.size)
        }
    }

    private fun open(line: PretendLine) = converse(line, "$ai $reason", "$ai $reason $notes") { Reply("Goodbye.", true) }

    @Test fun `people can talk over the opening, and still hear that it's an AI and the question about notes`() {
        val hello = PretendLine(Answer.PERSON, "Hello?", "Yes", cuts = 1)
        assertEquals(OVER, open(hello))
        assertEquals(listOf(ai, reason, "Hi! $reason", notes, "Goodbye."), hello.said)
        assertEquals(listOf(reason, "Hi! $reason"), hello.interruptible)
        val early = PretendLine(Answer.PERSON, "Hello?", "Yes", cuts = 1, early = true)
        open(early)
        assertEquals("a hello during the first sentence is answered after it", listOf(ai, "Hi! $reason", notes, "Goodbye."), early.said)
        val often = PretendLine(Answer.PERSON, "Who is this?", "We are open", "Yes", cuts = 9)
        open(often)
        assertEquals("after two interruptions it finishes", listOf(ai, reason, "$ai $reason", "Okay. $reason", notes, "Goodbye."), often.said)
        assertEquals("nothing they said over the opening is sent", listOf("Yes"), mutableListOf<String>().also { asked ->
            converse(PretendLine(Answer.PERSON, "Hello?", "Yes", cuts = 1), "$ai $reason", "$ai $reason $notes") { asked += it; Reply("Goodbye.", true) }
        })
        assertEquals(OVER, open(PretendLine(Answer.PERSON, null, cuts = 1)))
    }

    @Test fun `someone who says stop during the opening gets an apology and nothing else`() {
        for (words in listOf("No, stop calling me", "Sorry, I'm not interested", "You have the wrong number", "Bye")) {
            val line = PretendLine(Answer.PERSON, words, cuts = 1)
            assertEquals(STOPPED, open(line))
            assertEquals(listOf(ai, reason, SORRY), line.said)
        }
        assertEquals(VOICEMAIL, open(PretendLine(Answer.PERSON, "Leave a message after the tone", cuts = 1)))
    }

    @Test fun `the opening is split without losing a word`() {
        val split = Opening("$ai $reason", "$ai $reason $notes")
        assertEquals(listOf(ai, reason, notes), listOf(split.ai, split.reason, split.notes))
        assertEquals("the part that can't be cut always says AI", "Hi. I'm an AI. Hello.", Opening("Hi. I'm an AI. Hello.", "").ai)
    }

    @Test fun `a sound check says a number in every way the phone allows, each time as an AI`() {
        val line = PretendLine(Answer.PERSON, refused = setOf(Way.THREE))
        assertEquals(CHECK_OVER, checkSound(line, intro))
        assertEquals(listOf(Way.ONE, Way.TWO, Way.FOUR), line.used)
        assertEquals(line.used.map { it.words } + CHECKED, line.said)
        assertTrue(Way.entries.all { "an AI assistant" in it.words && "number ${it.name.lowercase()}" in it.words })
        assertEquals("the call ended first", OVER, checkSound(PretendLine(Answer.PERSON, refused = Way.entries.toSet()), intro))
        assertEquals(VOICEMAIL, checkSound(PretendLine(Answer.VOICEMAIL), intro))
        assertEquals("an unknown saved choice uses the first way", Way.ONE, Way.of(9))
    }

    @Test fun `voicemail gets no message`() {
        val line = PretendLine(Answer.VOICEMAIL)
        assertEquals(VOICEMAIL, converse(line, opening) { error("not asked") })
        assertTrue(line.said.isEmpty())
    }

    @Test fun `a phone that asks who is calling gets an honest answer, then the person hears the whole opening`() {
        val line = PretendLine(Answer.SCREENING, "Thanks, stay on the line", "", "Hello?", "Yes")
        assertEquals(OVER, converse(line, opening) { Reply("Goodbye.", true) })
        assertEquals(listOf(intro, intro, notes, "Goodbye."), line.said)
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
        assertEquals(4, line.said.size)
        assertTrue(line.said.last().endsWith("Goodbye."))
    }

    @Test fun `it says one moment when the AI is slow, once`() {
        val line = PretendLine(Answer.PERSON, "Yes")
        converse(line, opening) { Thread.sleep(2_300); Reply("Goodbye.", true) }
        assertEquals(listOf(intro, notes, MOMENT, "Goodbye."), line.said)
    }

    @Test fun `it stops when they hang up, and says so when the internet is gone`() {
        assertEquals(OVER, converse(PretendLine(Answer.PERSON, null), opening) { error("not asked") })
        assertEquals(OVER, converse(PretendLine(null), opening) { error("not asked") })
        val line = PretendLine(Answer.PERSON, "Hello")
        assertTrue(converse(line, opening) { throw IOException("offline") }.message.contains("offline"))
        assertTrue(line.said.last().endsWith("Goodbye."))
    }
}
