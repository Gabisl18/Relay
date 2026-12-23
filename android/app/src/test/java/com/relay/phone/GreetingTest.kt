package com.relay.phone

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GreetingTest {
    private fun all(kind: Answer?, vararg texts: String) = texts.forEach { assertEquals(it, kind, kindOf(it)) }

    @Test fun `voicemail greetings`() = all(Answer.VOICEMAIL,
        "Hi you've reached Sam please leave a message after the tone",
        "Your call has been forwarded to an automatic voice messaging system 212 is not available at the tone please record your message",
        "Hey it's Sam I can't come to the phone right now",
        "Sorry I can't take your call leave your name and number and I'll get back to you",
        "Please leave your name and reason for calling after the beep",
        "The mailbox is full")

    @Test fun `phones that ask who is calling`() = all(Answer.SCREENING,
        "Hi if you record your name and reason for calling I'll see if this person is available",
        "Hi the person you're calling is using a screening service from Google go ahead and say your name and why you're calling",
        "Please state your name after which your call will be connected")

    @Test fun `people and businesses`() = all(null,
        "Thank you for calling Luna Trattoria this is Maya how can I help you",
        "Good evening Luna Trattoria we are open until ten",
        "Hello hello is anyone there I can't hear you", "")

    @Test fun `only some greetings need a second listen`() {
        assertTrue(mayBeMachine("You've reached Sam"))
        assertFalse(mayBeMachine("Hello this is Sam"))
    }

    @Test fun `a person who offers to take a message isn't voicemail`() {
        assertFalse(surelyVoicemail("She's not available, do you want to leave a message?"))
        assertTrue(surelyVoicemail("leave a message after the tone"))
    }

    @Test fun `it knows when a phone asks it to wait`() {
        for (text in listOf("Thanks please stay on the line", "Thank you.", "One moment please")) assertTrue(text, saysWait(text))
        for (text in listOf("Hello?", "Thank you for calling Luna", "Yes this is Sam")) assertFalse(text, saysWait(text))
    }
}
