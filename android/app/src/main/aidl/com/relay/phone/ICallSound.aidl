package com.relay.phone;

/** What the app can ask the helper to do. The helper runs through Shizuku. */
interface ICallSound {
    /** Shizuku calls this number to close the helper. It can't be changed. */
    void destroy() = 16777114;
    /** Gets ready for one call. Returns the other person's voice, as sound that keeps coming until the call ends. */
    ParcelFileDescriptor start(int way) = 1;
    /** Adds a part of Relay's words to what is waiting to be said. One message can't be large. */
    void say(in byte[] part) = 3;
    /** How many milliseconds of Relay's words are still waiting. */
    int left() = 4;
    void hangUp() = 5;
    /** Forgets the words that are still waiting, because the other person is talking. */
    void stopTalking() = 7;
    /** Changes how the sound reaches the call, for a sound check. False when the phone refuses. */
    boolean use(int way) = 8;
    /** "ready", "waiting", "live" or "ended", then the reason if something went wrong. */
    String[] status() = 6;
}
