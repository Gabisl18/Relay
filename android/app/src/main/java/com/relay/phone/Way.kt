package com.relay.phone

/**
 * The ways to send Relay's voice into a call. Phones and calls differ, and the phone can't tell whether the other
 * person hears it. So a sound check tries them all on one call, and the user picks the one that was heard.
 */
enum class Way(val direct: Boolean, val microphoneOff: Boolean) {
    ONE(true, true), TWO(true, false), THREE(false, false), FOUR(false, true);

    /** Each sentence says it's an AI, because the other person may hear only one of them. */
    val words = "Hello, this is Relay, an AI assistant, testing its sound. This is number ${name.lowercase()}. Number ${name.lowercase()}."

    companion object { fun of(number: Int) = entries.getOrElse(number) { ONE } }
}
