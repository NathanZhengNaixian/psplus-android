package io.github.nathanzhengnaixian.psplus

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import java.io.File

class ScriptStoreTest {
    private fun script(version: String, end: String = "})();\n") = "// @name x\n// @version      $version\n(() => {\n$end"
    private fun check(expected: Boolean, fresh: String, current: String = script("0.4.3")) =
        assertEquals(expected, ScriptStore.isUpdate(fresh, current))

    @Test fun onlyHigherVersions() {
        check(true, script("0.4.4"))
        check(true, script("0.4.10"), script("0.4.9"))
        check(true, script("0.5"))
        check(false, script("0.4.3"))
        check(false, script("0.4.3.0"))
        check(false, script("0.4.2"))
    }

    @Test fun brokenFilesAreRefused() {
        check(false, script("0.4.4", end = "const x = "))
        check(false, "<html>error</html>")
        check(false, "")
    }

    @Test fun bundledScriptsCanBeUpdated() {
        listOf(ScriptStore.USERSCRIPT, ScriptStore.MOBILE).forEach { name ->
            val text = File("src/main/assets/$name").readText()
            assertNotNull(name, ScriptStore.version(text))
            assertEquals(name, true, ScriptStore.isUpdate(text, script("0.0.1")))
        }
    }
}
