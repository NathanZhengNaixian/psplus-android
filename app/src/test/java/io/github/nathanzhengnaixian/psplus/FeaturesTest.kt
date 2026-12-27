package io.github.nathanzhengnaixian.psplus

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class FeaturesTest {
    private val source = File("src/main/assets/features.js").readText()

    @Test fun everySwitchHasARule() {
        val rules = Regex("""^    (\w+): none\(""", RegexOption.MULTILINE).findAll(source).map { it.groupValues[1] }.toList()
        assertEquals(rules.sorted(), Features.KEYS.sorted())
        assertTrue(Features.KEYS.containsAll(Features.IN_TREND))
    }

    @Test fun theFileIsOneFunction() {
        assertTrue(source.trimEnd().endsWith("\n})"))
    }
}
