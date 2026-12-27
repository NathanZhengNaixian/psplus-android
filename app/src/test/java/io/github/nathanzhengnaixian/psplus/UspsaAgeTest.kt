package io.github.nathanzhengnaixian.psplus

import org.junit.Assert.assertEquals
import org.junit.Test

class UspsaAgeTest {
    private val day = 24 * 60 * 60 * 1000L
    private val read = 20_000 * day

    private fun after(days: Int, remindedOf: Long = 0, notNowAfter: Int? = null) =
        UspsaAge.of(read, remindedOf, notNowAfter?.let { read + it * day } ?: 0, read + days * day)

    @Test fun quietForFourWeeksThenOneReminder() {
        assertEquals(UspsaAge.FINE, after(0))
        assertEquals(UspsaAge.FINE, after(27))
        assertEquals(UspsaAge.REMIND, after(28))
        assertEquals(UspsaAge.REMIND, after(59))
        assertEquals(UspsaAge.FINE, after(40, remindedOf = read))
        assertEquals("a reminder about an older reading does not count", UspsaAge.REMIND, after(28, remindedOf = read - 90 * day))
    }

    @Test fun offerAfterTwoMonths() {
        assertEquals(UspsaAge.OFFER, after(60))
        assertEquals(UspsaAge.OFFER, after(60, remindedOf = read))
    }

    @Test fun notNowIsQuietForFourWeeks() {
        assertEquals(UspsaAge.FINE, after(87, notNowAfter = 60))
        assertEquals(UspsaAge.OFFER, after(88, notNowAfter = 60))
    }

    @Test fun wrongClock() {
        assertEquals("Not now from the future", UspsaAge.OFFER, UspsaAge.of(read, read, read + 400 * day, read + 70 * day))
        assertEquals("read in the future", UspsaAge.REMIND, UspsaAge.of(read + 400 * day, 0, 0, read))
        assertEquals("one reminder only", UspsaAge.FINE, UspsaAge.of(read + 400 * day, read + 400 * day, 0, read))
    }

    @Test fun neverRead() {
        assertEquals(UspsaAge.OFFER, UspsaAge.of(0, 0, 0, read))
        assertEquals(UspsaAge.FINE, UspsaAge.of(0, 0, read, read + 27 * day))
    }
}
