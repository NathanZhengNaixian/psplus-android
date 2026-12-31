// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit.DAYS
import kotlin.math.abs

/** A match with results on your Dashboard. */
data class Match(val id: String, val name: String, val date: LocalDate)

/** A match you are registered for. */
data class Event(val name: String, val date: LocalDate)

/** What dashboard.js read. */
sealed interface Page {
    data class Dashboard(val account: String, val recent: List<Match>, val upcoming: List<Event>) : Page
    object SignedOut : Page
    object Unknown : Page
}

/**
 * Which results are new and which you still wait for. No Android in here, so it can be tested.
 * A match shows up under Recent Events of the Dashboard once its results are posted.
 */
data class Results(
    val account: String? = null, // null: the Dashboard was never read
    val known: Set<String> = emptySet(),
    val matches: List<Match> = emptyList(),
    val unopened: Set<String> = emptySet(),
    val events: List<Event> = emptyList(),
    val posted: Set<Event> = emptySet(), // have their results, but can stay under Upcoming Events for a while
    val signedOut: Boolean = false,
) {
    /** Your matches without results, the latest first. */
    fun waiting(today: LocalDate) = events.filter { it.date <= today }.sortedByDescending { it.date }

    fun opened(id: String) = copy(unopened = unopened - id)

    /** The new state and the matches whose results were posted since the last reading. */
    fun after(page: Page, today: LocalDate): Pair<Results, List<Match>> = when (page) {
        Page.Unknown -> this to emptyList()
        Page.SignedOut -> copy(signedOut = true) to emptyList()
        is Page.Dashboard -> {
            // The first reading, or another account: what is there already is no news
            val old = if (account == page.account) this else Results()
            val first = old.account == null
            val oldest = today.minusDays(KEEP_DAYS)
            val news = if (first) emptyList() else page.recent.filter { it.id !in old.known && it.date >= oldest }
            // An event of a past day leaves the Dashboard before its results come, a cancelled one before its day
            val gone = old.events.filter { it.date <= today && it !in page.upcoming }
            val events = (gone + page.upcoming).distinct().filter { it.date >= oldest && it !in old.posted }
            val posted = posted(events.filter { it.date <= today }, page.recent, if (first) page.recent else news)
            val state = Results(
                account = page.account,
                known = (page.recent.map { it.id } + old.known).distinct().take(KEEP_KNOWN).toSet(),
                matches = page.recent,
                unopened = old.unopened.filter { id -> page.recent.any { it.id == id } }.toSet() + news.map { it.id },
                events = events - posted,
                posted = old.posted.filter { it.date >= oldest }.toSet() + posted,
            )
            state to news
        }
    }

    /** How long until the Dashboard is worth another look. */
    fun nextLook(now: LocalDateTime): Duration {
        val today = now.toLocalDate()
        val look = when {
            signedOut -> now.plusHours(6)
            events.any { it.date <= today && today <= it.date.plusDays(WATCH_DAYS) } -> maxOf(now.plus(EVERY), today.atTime(MATCH_DAY_FROM))
            else -> {
                val next = events.map { it.date }.filter { it > today }.minOrNull()?.atTime(MATCH_DAY_FROM)
                minOf(now.plusDays(1), next ?: LocalDateTime.MAX) // once a day: you may have registered for a match
            }
        }
        val awake = if (look.toLocalTime() < NIGHT_UNTIL) look.toLocalDate().atTime(NIGHT_UNTIL) else look
        return maxOf(Duration.between(now, awake), Duration.ofMinutes(1))
    }

    fun toJson(): JSONObject = JSONObject()
        .put("account", account).put("signedOut", signedOut)
        .put("known", JSONArray(known)).put("unopened", JSONArray(unopened))
        .put("matches", JSONArray(matches.map { JSONObject().put("id", it.id).put("name", it.name).put("date", it.date.toString()) }))
        .put("events", json(events)).put("posted", json(posted))

    private fun json(events: Collection<Event>) = JSONArray(events.map { JSONObject().put("name", it.name).put("date", it.date.toString()) })

    companion object {
        private const val KEEP_DAYS = 14L // how long a match can be news, or waited for
        private const val WATCH_DAYS = 3L // after your match: look often
        private const val KEEP_KNOWN = 300
        private val EVERY: Duration = Duration.ofMinutes(30)
        private val MATCH_DAY_FROM: LocalTime = LocalTime.of(10, 0)
        private val NIGHT_UNTIL: LocalTime = LocalTime.of(7, 0)

        /** [json] is what [toJson] made. Anything unreadable means: start again. */
        fun parse(json: String?): Results = try {
            val o = JSONObject(json ?: "{}")
            Results(
                account = if (o.has("account")) o.getString("account") else null,
                known = strings(o.optJSONArray("known")),
                matches = matches(o.optJSONArray("matches")),
                unopened = strings(o.optJSONArray("unopened")),
                events = events(o.optJSONArray("events")),
                posted = events(o.optJSONArray("posted")).toSet(),
                signedOut = o.optBoolean("signedOut"),
            )
        } catch (e: JSONException) {
            Results()
        }

        /** The answer of dashboard.js. */
        fun page(json: String?): Page {
            val o = try { JSONObject(json ?: "{}") } catch (e: JSONException) { return Page.Unknown }
            return when (o.optString("page")) {
                "login" -> Page.SignedOut
                "dashboard" -> Page.Dashboard(o.optString("account"), matches(o.optJSONArray("recent")), events(o.optJSONArray("upcoming")))
                else -> Page.Unknown
            }
        }

        val ID = Regex("""[0-9a-f]{8}-[0-9a-f-]{27}|\d+""")

        private fun objects(list: JSONArray?) = (0 until (list?.length() ?: 0)).mapNotNull { list!!.optJSONObject(it) }
        private fun strings(list: JSONArray?) = (0 until (list?.length() ?: 0)).map { list!!.optString(it) }.toSet()
        private fun day(o: JSONObject) = try { LocalDate.parse(o.optString("date")) } catch (e: DateTimeParseException) { null }
        private fun matches(list: JSONArray?) = objects(list).mapNotNull { o ->
            val id = o.optString("id")
            day(o)?.takeIf { ID.matches(id) }?.let { Match(id, o.optString("name"), it) }
        }
        private fun events(list: JSONArray?) = objects(list).mapNotNull { o -> day(o)?.let { Event(o.optString("name"), it) } }

        private fun words(name: String) = name.lowercase().split(Regex("""[^\p{L}]+""")).filter { it.length > 1 }.toSet()

        /**
         * The events that have their results. The name of the results can differ from the one you registered for: then a
         * match of the same day counts, but only one from [unpaired]; an older one belongs to another event.
         */
        private fun posted(events: List<Event>, recent: List<Match>, unpaired: List<Match>): Set<Event> {
            val near = { e: Event, m: Match, days: Int -> abs(DAYS.between(e.date, m.date)) <= days }
            val sameName = events.mapNotNull { e -> recent.find { it.name.equals(e.name, ignoreCase = true) && near(e, it, 3) }?.let { e to it } }
            val done = sameName.map { it.first }.toMutableSet()
            unpaired.filter { m -> sameName.none { it.second == m } }.forEach { m ->
                val open = events.filter { it !in done && near(it, m, 1) }
                val best = open.maxByOrNull { words(it.name).intersect(words(m.name)).size } ?: return@forEach
                if (open.size == 1 || words(best.name).intersect(words(m.name)).isNotEmpty()) done += best
            }
            return done
        }
    }
}
