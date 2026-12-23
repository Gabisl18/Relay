package com.relay.phone

enum class Answer { PERSON, VOICEMAIL, SCREENING }

private fun words(pattern: String) = Regex("\\b(?:$pattern)\\b", RegexOption.IGNORE_CASE)

// Only a machine says these, so they count during the whole call.
private val MACHINE = words("(?:after|at) the (?:tone|beep)|voice ?mail(?:box)?|mailbox|voice messaging")
// A person can say these too, so they count only before Relay has said anything.
private val GREETING = words("leave (?:me |us )?(?:a |your |the )?(?:brief |short |detailed )?(?:message|name)|record (?:a|your) message|get back to you|(?:not|isn't|unavailable|can't|cannot|unable) (?:be )?(?:available|to take|take|come|answer|reached)(?: your| the)?(?: call| phone)?|is unavailable")
// Phones that ask who is calling before they ring.
private val SCREEN = words("(?:say|state|record|give|tell me) (?:me )?your name|(?:reason|why) (?:for|you're|you are|you) call(?:ing|ed)?|who(?:'s| is) calling|screening")
private val WAIT = words("stay on the line|please (?:wait|hold|stay)|hold (?:on|the line)|one moment|see if (?:they|he|she|this person)|connecting")

fun surelyVoicemail(text: String) = MACHINE.containsMatchIn(text)

/** What a long greeting is, or null when it could be a person. Voicemail wins, because it may ask for a name too. */
fun kindOf(greeting: String): Answer? = when {
    surelyVoicemail(greeting) -> Answer.VOICEMAIL
    SCREEN.containsMatchIn(greeting) && !words("leave").containsMatchIn(greeting) -> Answer.SCREENING
    GREETING.containsMatchIn(greeting) -> Answer.VOICEMAIL
    else -> null
}

/** "You've reached Sam" can be a voicemail or a business, so listen a little longer. */
fun mayBeMachine(greeting: String) = words("reached|forwarded").containsMatchIn(greeting)

/** The phone asks Relay to wait while it rings. */
fun saysWait(text: String) = WAIT.containsMatchIn(text) || Regex("(?:ok(?:ay)?,? )?thank(?:s| you)\\W*", RegexOption.IGNORE_CASE).matches(text)
