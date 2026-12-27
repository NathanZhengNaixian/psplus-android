// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

/** Your Class in every Division: a map from Division to Class. */
object Classes {
    val DIVISIONS = listOf(
        "Carry Optics", "Limited Optics", "Open", "PCC", "Limited", "Production", "Single Stack", "Limited 10", "Revolver",
    )
    val ALL = listOf("GM", "M", "A", "B", "C", "D", "U")

    /** Holds old text without a Division. */
    const val OTHER = "Other"

    private val SHORT = mapOf(
        "co" to "Carry Optics", "lo" to "Limited Optics", "opn" to "Open", "pistol caliber carbine" to "PCC", "lim" to "Limited",
        "ltd" to "Limited", "prod" to "Production", "ss" to "Single Stack", "l10" to "Limited 10", "limited-10" to "Limited 10", "limited10" to "Limited 10",
        "rev" to "Revolver",
    )
    private val WITH_COLON = Regex("""^(.+?)\s*[:：]\s*(.+)$""")
    private val WITHOUT_COLON = Regex("""^(.+?)\s+(${ALL.joinToString("|")})$""", RegexOption.IGNORE_CASE)

    /** One name for every spelling, so what you typed and what a match says meet in one row. */
    private fun division(text: String) = SHORT[text.lowercase()] ?: DIVISIONS.find { it.equals(text, ignoreCase = true) } ?: text

    /** Lines of "Division: Class". A line that is something else is kept under [OTHER]. */
    fun parse(text: String): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        text.lines().map { it.trim() }.filter { it.isNotEmpty() }.forEach { line ->
            val match = WITH_COLON.find(line) ?: WITHOUT_COLON.find(line)
            val name = match?.let { division(it.groupValues[1]) }
            if (match == null || name == null || name in out) {
                out[OTHER] = listOfNotNull(out[OTHER], line).joinToString(", ")
            } else {
                val cls = match.groupValues[2]
                out[name] = ALL.find { it.equals(cls, ignoreCase = true) } ?: cls
            }
        }
        return out
    }

    /** Lines read from a page: only Divisions and Classes that exist, and the first line of each Division. */
    fun known(lines: String): Map<String, String> =
        lines.lines().reversed().flatMap { parse(it).entries }.filter { it.key in DIVISIONS && it.value in ALL }
            .associate { it.key to it.value }.let { all -> DIVISIONS.filter { it in all }.associateWith { all.getValue(it) } }

    /** Version 0.1.4 kept the whole field as one text. What equals the found Class was not typed. */
    fun convert(old: String, found: Map<String, String>) = parse(old).filter { (div, cls) -> found[div] != cls }

    /** Typed wins in its own Division only. */
    fun merge(found: Map<String, String>, typed: Map<String, String>) = found + typed

    /** "A000001", "TY000001" and "a-000001" are one member: clubs type the letters in many ways. */
    fun sameNumber(a: String, b: String): Boolean {
        val (x, y) = listOf(a, b).map { it.filter(Char::isDigit) }
        return if (x.isEmpty() && y.isEmpty()) a.trim().equals(b.trim(), ignoreCase = true) else x == y
    }

    fun text(classes: Map<String, String>) = classes.entries.joinToString("\n") { "${it.key}: ${it.value}" }
}
