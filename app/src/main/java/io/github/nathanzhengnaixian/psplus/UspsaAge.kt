// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

/** What to do about the age of the Classes you read from USPSA, when the app opens. */
enum class UspsaAge {
    FINE, REMIND, OFFER;

    companion object {
        private const val DAY = 24 * 60 * 60 * 1000L
        private const val REMIND_AFTER = 28 * DAY
        private const val OFFER_AFTER = 60 * DAY

        /** Times in ms, 0 = never. One reminder per reading, so [remindedOf] is the reading it was about. */
        fun of(readAt: Long, remindedOf: Long, notNowAt: Long, now: Long) = when {
            now - notNowAt in 0 until REMIND_AFTER -> FINE // "Not now" gives you four quiet weeks
            readAt == 0L || now - readAt >= OFFER_AFTER -> OFFER
            // A reading in the future comes from a wrong clock and says nothing
            (now - readAt >= REMIND_AFTER || readAt > now) && remindedOf != readAt -> REMIND
            else -> FINE
        }
    }
}
