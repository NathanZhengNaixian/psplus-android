// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

import org.json.JSONArray
import org.json.JSONObject

/** What PractiScore Plus adds to the site and you can hide on the page Me. The keys are those in features.js. */
object Features {
    const val REGISTER = "register"
    const val MATCHES = "matches"

    val PAGES = listOf(
        R.string.show_results to listOf(
            MATCHES to R.string.show_matches,
            "chips" to R.string.show_chips,
            "range" to R.string.show_range,
            "rank" to R.string.show_rank,
            "heat" to R.string.show_heat,
            "whatif" to R.string.show_whatif,
            "trend" to R.string.show_trend,
            "story" to R.string.show_story,
            "gap" to R.string.show_gap,
            "card" to R.string.show_card,
        ),
        R.string.show_squadding to listOf(
            "squadPanel" to R.string.show_squad_panel,
            "squadTags" to R.string.show_squad_tags,
            "squadLine" to R.string.show_squad_line,
        ),
        R.string.show_registration to listOf(
            REGISTER to R.string.show_register,
        ),
        R.string.show_dashboard to listOf(
            "events" to R.string.show_events,
            "eventResults" to R.string.show_event_results,
            "calendar" to R.string.show_calendar,
            "history" to R.string.show_history,
        ),
    )
    val KEYS = PAGES.flatMap { (_, parts) -> parts.map { it.first } }

    /** Parts of the tab Personal trend: without the tab they are gone too. */
    val IN_TREND = setOf("story", "gap", "card")

    /** Hands the Divisions you do not like to the userscript, which reads this key. With psPlusDivs it leaves the choice to Me. */
    fun divisionScript(names: Collection<String>) = "try{window.psPlusDivs=true;if(window.top===window.self)localStorage.setItem('psplus_hideDivs'," +
        JSONObject.quote(JSONArray(names).toString()) + ")}catch(e){}"

    /** features.js is one function: call it with what is hidden. */
    fun script(source: String, hidden: Set<String>) = source.trimEnd() + "(" + JSONArray(KEYS.filter { it in hidden }) + ");"
}
