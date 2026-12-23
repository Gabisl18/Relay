package com.relay.phone

import org.junit.Assert.assertEquals
import org.junit.Test

class LaterTest {
    @Test fun `a scheduled call starts at its time, waits for another call, and is dropped after 30 minutes`() {
        val at = 100 * 60_000L
        fun after(minutes: Double, busy: Boolean = false) = dueNow(at, at + (minutes * 60_000).toLong(), busy)
        assertEquals(Due.WAIT, after(-5.0))
        assertEquals("an alarm can ring a little early", Due.NOW, after(-0.2))
        assertEquals(Due.NOW, after(12.0))
        assertEquals(Due.TRY_AGAIN, after(12.0, busy = true))
        assertEquals(Due.TOO_LATE, after(31.0))
        assertEquals("not even after a long call", Due.TOO_LATE, after(31.0, busy = true))
    }
}
