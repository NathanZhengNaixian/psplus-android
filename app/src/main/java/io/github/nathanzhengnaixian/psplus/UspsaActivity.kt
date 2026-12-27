// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONTokener

/**
 * Shows your own classification page on uspsa.org, like a normal visit, and reads Division and Class from it.
 * One page per tap: it is loaded once, never in the background and never again by itself. If USPSA asks for a
 * check, you do it. This WebView has no userscript, no phone layout and no bridge to the app.
 */
class UspsaActivity : ComponentActivity() {

    private lateinit var web: WebView
    private lateinit var status: TextView
    private lateinit var read: Button
    private lateinit var page: Uri
    // The answer to the running load. An error can arrive before or after onPageStarted, so onPageFinished resets them.
    private var refused = false
    private var checking = false // a check that only you can do
    private var dialog: AlertDialog? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val number = intent.getStringExtra(NUMBER)
        if (number == null || savedInstanceState != null) return finish() // no second load without a tap
        page = Uri.parse("https://uspsa.org/classification/").buildUpon().appendPath(number).build()

        val bars = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        setContentView(R.layout.activity_uspsa)
        web = findViewById(R.id.uspsa_web)
        status = findViewById(R.id.uspsa_status)
        read = findViewById(R.id.uspsa_read)
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.uspsa_root)) { v, insets ->
            val space = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime(),
            )
            v.setPadding(space.left, space.top, space.right, space.bottom)
            WindowInsetsCompat.CONSUMED
        }
        findViewById<Button>(R.id.uspsa_close).setOnClickListener { finish() }
        read.setOnClickListener { readPage() }

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            allowFileAccess = false
            allowContentAccess = false
        }
        web.webViewClient = Client()
        web.loadUrl(page.toString())
    }

    private fun isOwnPage(url: String?): Boolean {
        val uri = Uri.parse(url ?: return false)
        return uri.scheme == "https" && uri.host in HOSTS && uri.path?.trim('/').equals(page.path?.trim('/'), ignoreCase = true)
    }

    private fun readPage() {
        if (!read.isEnabled || dialog?.isShowing == true || !isOwnPage(web.url)) return
        web.evaluateJavascript(assets.open("uspsa.js").bufferedReader().use { it.readText() }) { json ->
            if (isFinishing || isDestroyed) return@evaluateJavascript
            val classes = Classes.known(JSONTokener(json ?: "").nextValue() as? String ?: "")
            if (classes.isEmpty()) {
                status.setText(R.string.uspsa_nothing)
                return@evaluateJavascript
            }
            status.setText(R.string.uspsa_found)
            dialog = AlertDialog.Builder(this)
                .setTitle(R.string.uspsa_found)
                .setMessage(Classes.text(classes))
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.save) { _, _ ->
                    setResult(RESULT_OK, Intent().putExtra(CLASSES, Classes.text(classes)))
                    finish()
                }
                .show()
        }
    }

    private fun stop() {
        refused = true
        read.isEnabled = false
        status.setText(R.string.uspsa_refused)
    }

    override fun onDestroy() {
        dialog?.dismiss()
        if (::web.isInitialized) web.destroy()
        super.onDestroy()
    }

    private inner class Client : WebViewClient() {
        /** Only uspsa.org opens here. */
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
            request.isForMainFrame && (request.url.scheme != "https" || request.url.host !in HOSTS)

        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
            read.isEnabled = false
            status.setText(R.string.uspsa_loading)
        }

        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
            if (!request.isForMainFrame) return
            // Cloudflare marks a check that a visitor can do with this header
            val check = response.responseHeaders.orEmpty().any { it.key.equals("cf-mitigated", true) && it.value.equals("challenge", true) }
            if (check) checking = true else stop()
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) stop()
        }

        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            handler.cancel()
            stop()
        }

        override fun onPageFinished(view: WebView, url: String?) {
            val ok = !refused && !checking
            read.isEnabled = ok && isOwnPage(url)
            when {
                refused -> status.setText(R.string.uspsa_refused)
                checking -> status.setText(R.string.uspsa_check)
                read.isEnabled -> readPage()
                else -> status.setText(R.string.uspsa_nothing)
            }
            refused = false
            checking = false
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            finish()
            return true
        }
    }

    companion object {
        const val CLASSES = "classes"
        private const val NUMBER = "number"
        private val HOSTS = setOf("uspsa.org", "www.uspsa.org")
        private val VALID = Regex("[A-Za-z]{0,5}-?[0-9]{1,8}")

        /** Null when the text is not a member number. */
        fun open(context: Context, number: String): Intent? =
            if (VALID.matches(number)) Intent(context, UspsaActivity::class.java).putExtra(NUMBER, number) else null
    }
}
