package com.relay.phone

/**
 * The first thing a person hears. They can talk over it, except two short sentences: that it's an AI, and the question
 * about notes. Otherwise somebody could talk to Relay without knowing it's an AI, or agree to notes they never heard about.
 */
class Opening(intro: String, all: String) {
    /** "Hi, I'm an AI assistant calling on behalf of …" */
    val ai = intro.substringBefore(". ", "").takeIf { "AI" in it }?.plus(".") ?: intro
    val reason = intro.removePrefix(ai).trim()
    val notes = all.removePrefix(intro).trim()
    private val greeting = "Hi! $reason"
    private val okay = "Okay. $reason"
    private val again = "$ai $reason"

    /** Everything it may say, so the voice is ready before the phone rings. */
    val words = listOf(ai, reason, notes, greeting, okay, again).filter { it.isNotEmpty() }

    /** The same sentence never has to be made twice. */
    fun parts(all: String) = when (all) {
        greeting -> listOf("Hi!", reason)
        okay -> listOf("Okay.", reason)
        again -> listOf(ai, reason)
        else -> listOf(all)
    }.filter { it.isNotEmpty() }

    /** What to say after they talked over the reason: "hello" gets a hello, and "who is this?" gets the answer. */
    fun after(heard: String) = when {
        ASKS.containsMatchIn(heard) -> again
        HELLO.containsMatchIn(heard) -> greeting
        heard.isEmpty() -> reason
        else -> okay
    }

    companion object {
        private fun any(words: String) = Regex("\\b(?:$words)\\b", RegexOption.IGNORE_CASE)
        private val HELLO = any("hello|hi|hey|good (?:morning|afternoon|evening)")
        private val ASKS = any("who|who's|what|what's|sorry|pardon|repeat|say that again|robot|real|human|person|hear")
        private val STOP = any("stop|not interested|no thanks?|no thank you|(?:don't|do not) (?:call|want)|wrong number|remove me|take me off|leave me alone|(?:good)?bye|hang up")
        fun asksToStop(heard: String) = STOP.containsMatchIn(heard)
    }
}
