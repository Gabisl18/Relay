package com.relay.phone;

/** What the app can ask the helper to do. The helper runs through Shizuku. */
interface ICallSound {
    /** Shizuku calls this number to close the helper. It can't be changed. */
    void destroy() = 16777114;
    /** Forgets the last test. */
    void reset() = 1;
    /** Sends a spoken line in small parts, because one message can't be large. */
    void addVoice(boolean greeting, in byte[] part) = 2;
    /** Waits for an answer, then runs the test. */
    void start(boolean otherMethod) = 3;
    /** For when the helper doesn't notice the answer by itself. */
    void answered() = 4;
    void hangUp() = 5;
    /** The step, the result and any error, as JSON. */
    String status() = 6;
}
