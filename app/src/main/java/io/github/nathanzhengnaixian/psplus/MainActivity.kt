// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.ProgressBar
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException

class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private lateinit var progress: ProgressBar
    private lateinit var error: View

    private val userscript by lazy {
        listOf("bridge.js", "adblock.js", "mobile.js").joinToString("") { asset(it) + "\n" } +
            runWhenReady(asset("practiscore-plus.user.js"))
    }
    private var injectOnFinish = false // only for old WebViews without document start scripts

    private var pendingText: String? = null
    private var pendingFiles: ValueCallback<Array<Uri>>? = null

    private val saveFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uri = result.data?.data
        val text = pendingText
        pendingText = null
        if (result.resultCode == RESULT_OK && uri != null && text != null) {
            try {
                contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray()) } ?: throw IOException()
                toast(R.string.saved)
            } catch (e: IOException) {
                toast(R.string.save_failed)
            }
        }
    }

    private val pickFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        pendingFiles?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data))
        pendingFiles = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // The app is always white, so the bar icons stay dark when the phone is in dark mode too.
        val bars = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        setContentView(R.layout.activity_main)
        web = findViewById(R.id.web)
        progress = findViewById(R.id.progress)
        error = findViewById(R.id.error)

        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.root)) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime(),
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        findViewById<Button>(R.id.dashboard).setOnClickListener { web.loadUrl(DASHBOARD) }
        findViewById<Button>(R.id.results).setOnClickListener { web.loadUrl(RESULTS) }
        findViewById<Button>(R.id.reload).setOnClickListener { reload() }
        findViewById<Button>(R.id.retry).setOnClickListener { reload() }

        onBackPressedDispatcher.addCallback(this) {
            if (web.canGoBack()) web.goBack() else finish()
        }

        setUpWebView()
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(DASHBOARD)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpWebView() {
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // the userscript keeps its settings and saved results in localStorage
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            allowFileAccess = false
            allowContentAccess = false
        }
        CookieManager.getInstance().setAcceptCookie(true)
        web.webViewClient = Client()
        web.webChromeClient = Chrome()

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "psPlusNative", ORIGINS) { _, message, _, isMainFrame, _ ->
                if (isMainFrame) message.data?.let(::export)
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, userscript, ORIGINS)
        } else {
            injectOnFinish = true
        }
    }

    private fun reload() {
        error.visibility = View.GONE
        if (web.url == null) web.loadUrl(DASHBOARD) else web.reload()
    }

    /** A file made by the userscript: calendar files open in a calendar app, the rest is saved. */
    private fun export(json: String) {
        val file = try { JSONObject(json) } catch (e: JSONException) { return }
        val name = file.optString("name").replace(Regex("[^A-Za-z0-9._-]"), "_").trimStart('.').ifEmpty { "export.txt" }
        val type = file.optString("type").substringBefore(';').ifEmpty { "text/plain" }
        val text = file.optString("text")

        if (type == "text/calendar") {
            try {
                val out = File(File(cacheDir, "exports").apply { mkdirs() }, name)
                out.writeText(text)
                val uri = FileProvider.getUriForFile(this, "$packageName.files", out)
                startActivity(
                    Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
                )
                return
            } catch (e: ActivityNotFoundException) {
                // no calendar app takes .ics files: save it instead
            } catch (e: IOException) {
                toast(R.string.save_failed)
                return
            }
        }
        pendingText = text
        try {
            saveFile.launch(
                Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(type)
                    .putExtra(Intent.EXTRA_TITLE, name),
            )
        } catch (e: ActivityNotFoundException) {
            pendingText = null
            toast(R.string.no_app)
        }
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush() // write the sign-in cookie to disk now
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    private inner class Client : WebViewClient() {
        private var failed = false

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            val isWeb = uri.scheme == "https" || uri.scheme == "http"
            // Redirects stay inside, so a sign-in or payment that comes back to PractiScore keeps its session.
            if (isWeb && (uri.host in HOSTS || !request.hasGesture() || request.isRedirect)) return false
            if (isWeb || uri.scheme in OUTSIDE_SCHEMES) {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                } catch (e: ActivityNotFoundException) {
                    toast(R.string.no_app)
                }
            }
            return true
        }

        /** Ad networks get an empty answer. Called on a background thread. */
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val host = request.url.host ?: return null
            if (request.isForMainFrame || AD_HOSTS.none { host == it || host.endsWith(".$it") }) return null
            return WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            failed = false
        }

        override fun onPageFinished(view: WebView, url: String?) {
            if (!failed) error.visibility = View.GONE
            val uri = url?.let(Uri::parse)
            if (injectOnFinish && uri?.scheme == "https" && uri.host in HOSTS) view.evaluateJavascript(userscript, null)
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, err: WebResourceError) {
            if (!request.isForMainFrame) return
            failed = true
            error.visibility = View.VISIBLE
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onProgressChanged(view: WebView, value: Int) {
            progress.progress = value
            progress.visibility = if (value < 100) View.VISIBLE else View.GONE
        }

        override fun onShowFileChooser(
            view: WebView,
            callback: ValueCallback<Array<Uri>>,
            params: FileChooserParams,
        ): Boolean {
            pendingFiles?.onReceiveValue(null)
            pendingFiles = callback
            return try {
                pickFile.launch(params.createIntent())
                true
            } catch (e: ActivityNotFoundException) {
                pendingFiles = null
                toast(R.string.no_app)
                false
            }
        }
    }

    private fun toast(id: Int) = Toast.makeText(this, id, Toast.LENGTH_SHORT).show()

    private fun asset(name: String) = assets.open(name).bufferedReader().use { it.readText() }

    private companion object {
        const val DASHBOARD = "https://practiscore.com/dashboard/home"
        const val RESULTS = "https://practiscore.com/results"
        val HOSTS = setOf("practiscore.com", "www.practiscore.com")
        val ORIGINS = setOf("https://practiscore.com", "https://www.practiscore.com")
        val AD_HOSTS = setOf(
            "doubleclick.net", "googlesyndication.com", "googletagservices.com", "pewcentric.com", "trustedgunexchange.com",
        )
        val OUTSIDE_SCHEMES = setOf("mailto", "tel", "geo")

        /** Same timing as "@run-at document-idle": after the page's own ready handlers. */
        const val WRAP_START = "(() => { if (window.top !== window.self) return; const run = () => {\n"
        const val WRAP_END = "\n}; if (document.readyState === 'loading') " +
            "document.addEventListener('DOMContentLoaded', () => setTimeout(run, 0), { once: true }); else run(); })();"
        fun runWhenReady(script: String) = WRAP_START + script + WRAP_END
    }
}
