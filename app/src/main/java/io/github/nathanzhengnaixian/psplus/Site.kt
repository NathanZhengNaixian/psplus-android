// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream

/** The addresses of the site. */
object Site {
    private const val HOME = "https://practiscore.com"
    const val DASHBOARD = "$HOME/dashboard/home"
    const val RESULTS = "$HOME/results"
    val HOSTS = setOf("practiscore.com", "www.practiscore.com")
    val ORIGINS = setOf("https://practiscore.com", "https://www.practiscore.com")
    private val AD_HOSTS = setOf(
        "doubleclick.net", "googlesyndication.com", "googletagservices.com", "pewcentric.com", "trustedgunexchange.com",
    )

    fun isOurs(url: Uri) = "${url.scheme}://${url.authority}" in ORIGINS

    fun results(id: String) = "$RESULTS/new/$id"

    /** The match of a results page, null on every other page. */
    fun matchOf(url: String?): String? {
        val page = url?.let(Uri::parse)?.takeIf(::isOurs) ?: return null
        val path = page.pathSegments
        return path.lastOrNull()?.lowercase()?.takeIf { path.size in 2..3 && path[0] == "results" && Results.ID.matches(it) }
    }

    /** A script whose value is what dashboard.js reads from the page. */
    fun readDashboard(context: Context) = "(${asset(context, "dashboard.js")})(document)"

    fun asset(context: Context, name: String) = context.assets.open(name).bufferedReader().use { it.readText() }.trimEnd()

    /** Ad networks get an empty answer. Called on a background thread. */
    fun withoutAds(request: WebResourceRequest): WebResourceResponse? {
        val host = request.url.host ?: return null
        if (request.isForMainFrame || AD_HOSTS.none { host == it || host.endsWith(".$it") }) return null
        return WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))
    }
}
