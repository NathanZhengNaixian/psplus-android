// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

import android.content.Context
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Scripts that update themselves from GitHub. The copy in the APK is the fallback; a download is
 * used only when its @version is higher and the file is complete.
 */
class ScriptStore(private val context: Context) {
    private val dir = File(context.filesDir, "scripts")

    /** The newest copy on this phone. */
    fun read(name: String): String {
        val bundled = context.assets.open(name).bufferedReader().use { it.readText() }
        val saved = try { File(dir, name).readText() } catch (e: IOException) { return bundled }
        return if (isUpdate(saved, bundled)) saved else bundled
    }

    /** Blocking. True when a newer script was saved. Without a network nothing changes. */
    @Synchronized // the check at the start and the Relaunch button can meet
    fun update(): Boolean = SOURCES.map { (name, url) ->
        try {
            val fresh = download(url)
            if (isUpdate(fresh, read(name))) save(name, fresh) else false
        } catch (e: IOException) {
            false
        }
    }.any { it }

    private fun save(name: String, text: String): Boolean {
        dir.mkdirs()
        val part = File(dir, "$name.part") // renamed when complete, so a crash leaves no half file
        part.writeText(text)
        return part.renameTo(File(dir, name))
    }

    private fun download(url: String): String {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 10_000
            connection.readTimeout = 20_000
            connection.setRequestProperty("User-Agent", "PS-Plus-Android") // the default names the phone model
            if (connection.responseCode != 200) throw IOException("HTTP ${connection.responseCode}")
            return connection.inputStream.bufferedReader().use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        const val USERSCRIPT = "practiscore-plus.user.js"
        const val MOBILE = "mobile.js"
        private const val GITHUB = "https://raw.githubusercontent.com/NathanZhengNaixian"
        private val SOURCES = mapOf(
            USERSCRIPT to "$GITHUB/practiscore-plus/main/practiscore-plus.user.js",
            MOBILE to "$GITHUB/psplus-android/main/app/src/main/assets/mobile.js",
        )
        private val VERSION = Regex("""^// @version\s+(\d+(?:\.\d+)*)\s*$""", RegexOption.MULTILINE)

        fun version(script: String): List<Int>? =
            VERSION.find(script)?.groupValues?.get(1)?.split('.')?.map { it.toIntOrNull() ?: return null }

        /** Both scripts end with "})();": a cut-off download or an error page does not. */
        fun isUpdate(fresh: String, current: String): Boolean {
            val new = version(fresh) ?: return false
            if (!fresh.trimEnd().endsWith("})();")) return false
            val old = version(current) ?: return true
            for (i in 0 until maxOf(new.size, old.size)) {
                val step = new.getOrElse(i) { 0 }.compareTo(old.getOrElse(i) { 0 })
                if (step != 0) return step > 0
            }
            return false
        }
    }
}
