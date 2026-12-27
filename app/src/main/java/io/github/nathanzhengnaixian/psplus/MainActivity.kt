// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.provider.DocumentsContract
import android.util.Base64
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.text.DateFormat
import java.text.ParsePosition
import java.util.Date
import kotlin.concurrent.thread

class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private lateinit var progress: ProgressBar
    private lateinit var error: View
    private lateinit var mePage: View

    private val store by lazy { ScriptStore(applicationContext) }
    private var scripts = emptyList<String>()
    private val handlers = mutableListOf<ScriptHandler>()
    private var lastCheck = 0L
    private var offerDue = false
    private var dialog: AlertDialog? = null
    private var typing: (() -> Bundle)? = null // what stands in the open Edit dialog
    private var injectOnFinish = false // only for old WebViews without document start scripts

    private var pendingData: ByteArray? = null
    private var pendingFiles: ValueCallback<Array<Uri>>? = null

    private val saveFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uri = result.data?.data
        val data = pendingData
        pendingData = null
        if (result.resultCode == RESULT_OK && uri != null && data == null) {
            // Android closed the app behind the file picker: say so, and leave no empty file behind
            try { DocumentsContract.deleteDocument(contentResolver, uri) } catch (e: Exception) { /* not every app can delete */ }
            toast(R.string.save_failed)
        } else if (result.resultCode == RESULT_OK && uri != null && data != null) {
            try {
                contentResolver.openOutputStream(uri)?.use { it.write(data) } ?: throw IOException()
                toast(R.string.saved)
            } catch (e: IOException) {
                toast(R.string.save_failed)
            }
        }
    }

    /** Division and Class from your USPSA page, after you confirmed them. */
    private val readUspsa = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val classes = result.data?.getStringExtra(UspsaActivity.CLASSES)
        if (result.resultCode == RESULT_OK && classes != null) {
            getPreferences(MODE_PRIVATE).edit()
                .putString(USPSA_CLASSES, classes)
                .putLong(USPSA_READ, System.currentTimeMillis())
                .remove(USPSA_DATE)
                .apply()
            fillMe()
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
        mePage = findViewById(R.id.me_page)

        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.root)) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime(),
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        findViewById<Button>(R.id.dashboard).setOnClickListener { open(DASHBOARD) }
        findViewById<Button>(R.id.results).setOnClickListener { open(RESULTS) }
        findViewById<Button>(R.id.me).setOnClickListener { showMe() }
        findViewById<Button>(R.id.edit).setOnClickListener { editMe() }
        findViewById<Button>(R.id.show).setOnClickListener { chooseParts() }
        findViewById<Button>(R.id.dislike).setOnClickListener { chooseDivisions() }
        findViewById<Button>(R.id.uspsa).setOnClickListener {
            val visit = uspsaVisit()
            if (visit != null) readUspsa.launch(visit) else toast(R.string.uspsa_no_number)
        }
        findViewById<Button>(R.id.reload).setOnClickListener { reload() }
        findViewById<Button>(R.id.relaunch).setOnClickListener { relaunch(it as Button) }
        findViewById<Button>(R.id.retry).setOnClickListener { reload() }

        onBackPressedDispatcher.addCallback(this) {
            when {
                mePage.visibility == View.VISIBLE -> openMe(false)
                web.canGoBack() -> web.goBack()
                else -> finish()
            }
        }

        keepReadDay()
        setUpWebView()
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(DASHBOARD)
        if (savedInstanceState?.getBoolean(ME_OPEN) == true) showMe() // after a new font size, or when Android had closed the app
        savedInstanceState?.getBundle(ME_TYPING)?.let(::editMe)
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
        loadScripts()
    }

    /** Takes effect on the next page load. Separate scripts, so an error in one does not stop the others. */
    private fun loadScripts() {
        val features = Features.script(asset("features.js"), hidden())
        scripts = listOf(asset("bridge.js"), asset("adblock.js"), store.read(ScriptStore.MOBILE), features, Features.divisionScript(disliked()), runWhenReady(store.read(ScriptStore.USERSCRIPT)))
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            handlers.forEach { it.remove() }
            handlers.clear()
            scripts.mapTo(handlers) { WebViewCompat.addDocumentStartJavaScript(web, it, ORIGINS) }
        } else {
            injectOnFinish = true
        }
    }

    /** At most once an hour: looks for new scripts on GitHub in the background and at the age of your USPSA Classes. */
    override fun onStart() {
        super.onStart()
        val now = SystemClock.elapsedRealtime()
        if (lastCheck != 0L && now - lastCheck < CHECK_EVERY) return
        lastCheck = now
        thread {
            if (store.update()) runOnUiThread { if (!isDestroyed) loadScripts() }
        }
        offerDue = true
    }

    /** After onStart and after a result from the USPSA page, so Classes you just saved are not asked for again. */
    override fun onResume() {
        super.onResume()
        if (!offerDue) return
        offerDue = false
        offerUspsa()
    }

    private fun uspsaVisit() = UspsaActivity.open(this, mine("uspsa", found()).trim())

    /** When your Classes were read from USPSA, 0 for never. */
    private fun uspsaReadAt() = getPreferences(MODE_PRIVATE).getLong(USPSA_READ, 0)

    /** Up to version 0.1.8 the day was kept as text, which another phone language cannot read: turn it into a time once. */
    private fun keepReadDay() {
        val prefs = getPreferences(MODE_PRIVATE)
        val old = prefs.getString(USPSA_DATE, null) ?: return
        val time = DateFormat.getDateInstance().parse(old, ParsePosition(0))?.time ?: System.currentTimeMillis()
        prefs.edit().putLong(USPSA_READ, prefs.getLong(USPSA_READ, time)).remove(USPSA_DATE).apply()
    }

    /** After four weeks one short reminder, after two months a question. The USPSA page itself opens only after your tap. */
    private fun offerUspsa() {
        val visit = uspsaVisit() ?: return // no number known yet
        val prefs = getPreferences(MODE_PRIVATE)
        val read = uspsaReadAt()
        if (dialog?.isShowing == true) return
        when (UspsaAge.of(read, prefs.getLong(USPSA_REMINDED, 0), prefs.getLong(USPSA_NOT_NOW, 0), System.currentTimeMillis())) {
            UspsaAge.FINE -> return
            UspsaAge.REMIND -> {
                prefs.edit().putLong(USPSA_REMINDED, read).apply()
                return toast(R.string.uspsa_remind, Toast.LENGTH_LONG)
            }
            UspsaAge.OFFER -> Unit
        }
        val notNow = { prefs.edit().putLong(USPSA_NOT_NOW, System.currentTimeMillis()).apply() }
        dialog = AlertDialog.Builder(this)
            .setTitle(R.string.uspsa_button)
            .setMessage(if (read == 0L) getString(R.string.uspsa_offer_first) else getString(R.string.uspsa_offer, day(read)))
            .setNegativeButton(R.string.not_now) { _, _ -> notNow() }
            .setOnCancelListener { notNow() }
            .setPositiveButton(R.string.uspsa_read) { _, _ ->
                notNow() // also when the USPSA page does not open: no question at every start
                readUspsa.launch(visit)
            }
            .show()
    }

    private fun day(time: Long) = DateFormat.getDateInstance().format(Date(time))

    /** Your number and Classes go to a registration page only, and are always those that Me shows now. */
    private fun helpRegister() {
        val page = Uri.parse(web.url ?: return)
        if (page.scheme != "https" || page.host !in HOSTS || page.lastPathSegment != "register" || Features.REGISTER in hidden()) return
        val found = found()
        val me = JSONObject()
            .put("number", mine("uspsa", found).trim())
            .put("classes", JSONObject(Classes.merge(foundClasses(found), typedClasses(found))))
        web.evaluateJavascript(asset("register.js").trimEnd() + "(" + me + ");", null)
    }

    private fun open(url: String) {
        openMe(false)
        web.loadUrl(url)
    }

    /** Me covers the web page, so a screen reader must not read what is behind it. */
    private fun openMe(open: Boolean) {
        mePage.visibility = if (open) View.VISIBLE else View.GONE
        listOf(web, error).forEach {
            it.importantForAccessibility =
                if (open) View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
        }
    }

    /** The app's own page. What was read last is kept, so your number also shows without a network. */
    private fun showMe() {
        fillMe()
        openMe(true)
        if (web.url?.let(Uri::parse)?.host !in HOSTS) return
        web.evaluateJavascript(asset("me.js")) { json ->
            if (json == null || json == "null" || isDestroyed) return@evaluateJavascript
            val old = found()
            val before = mine("uspsa", old)
            val now = try { JSONObject(json) } catch (e: JSONException) { return@evaluateJavascript }
            if (now.optString("name").isBlank() && now.optString("uspsa").isBlank()) return@evaluateJavascript // nothing saved on this page
            // The same account without results (deleted, or not opened yet) still has its number
            if (now.optString("uspsa").isBlank() && now.optString("name") == old.optString("name")) now.put("uspsa", old.optString("uspsa"))
            getPreferences(MODE_PRIVATE).edit().putString(ME, now.toString()).apply()
            forgetUspsaUnless(before)
            fillMe()
        }
    }

    /** What me.js read last. */
    private fun found(): JSONObject =
        try { JSONObject(getPreferences(MODE_PRIVATE).getString(ME, null) ?: "{}") } catch (e: JSONException) { JSONObject() }

    /** What you typed yourself, else what me.js found. */
    private fun mine(key: String, found: JSONObject) =
        getPreferences(MODE_PRIVATE).getString(TYPED + key, null) ?: found.optString(key)

    /** Your matches, and over them what you last read from USPSA. */
    private fun foundClasses(found: JSONObject) =
        Classes.merge(Classes.parse(found.optString("classes")), Classes.parse(getPreferences(MODE_PRIVATE).getString(USPSA_CLASSES, null) ?: ""))

    /** Another member number: the Classes read from USPSA belong to somebody else. */
    private fun forgetUspsaUnless(number: String) {
        if (!Classes.sameNumber(mine("uspsa", found()), number)) {
            getPreferences(MODE_PRIVATE).edit().remove(USPSA_CLASSES).remove(USPSA_DATE).remove(USPSA_READ).remove(USPSA_REMINDED).remove(USPSA_NOT_NOW).apply()
        }
    }

    /** The Classes you chose yourself, one per Division. The other Divisions keep following your matches. */
    private fun typedClasses(found: JSONObject): Map<String, String> {
        val prefs = getPreferences(MODE_PRIVATE)
        prefs.getString(OLD_CLASSES, null)?.let { old ->
            val classes = JSONObject(Classes.convert(old, foundClasses(found)))
            prefs.edit().putString(CLASSES, classes.toString()).remove(OLD_CLASSES).apply()
        }
        val json = try { JSONObject(prefs.getString(CLASSES, null) ?: "{}") } catch (e: JSONException) { JSONObject() }
        return json.keys().asSequence().associateWith { json.optString(it) }
    }

    /** One row per Division. The first choice is what your matches say, or nothing. */
    private fun classRows(list: LinearLayout, found: JSONObject): Map<String, Spinner> {
        val fromMatches = foundClasses(found)
        val typed = typedClasses(found)
        return (Classes.DIVISIONS + fromMatches.keys + typed.keys).distinct().associateWith { division ->
            val row = layoutInflater.inflate(R.layout.class_row, list, false)
            list.addView(row)
            row.findViewById<TextView>(R.id.division).text = division
            val first = fromMatches[division]?.let { getString(R.string.from_matches, it) } ?: getString(R.string.no_class)
            val choices = listOf(first) + (Classes.ALL + listOfNotNull(typed[division])).distinct()
            row.findViewById<Spinner>(R.id.choice).apply {
                contentDescription = division
                adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, choices)
                setSelection(typed[division]?.let { choices.lastIndexOf(it) } ?: 0)
            }
        }
    }

    /** Only a text that differs from what me.js finds is kept, so the other fields stay up to date. */
    private fun editMe(kept: Bundle? = null) {
        val found = found()
        val form = layoutInflater.inflate(R.layout.edit_me, null)
        val fields = mapOf("name" to R.id.edit_name, "uspsa" to R.id.edit_uspsa)
            .mapValues { (key, id) -> form.findViewById<EditText>(id).apply { setText(mine(key, found)) } }
        val rows = classRows(form.findViewById(R.id.edit_classes), found)
        if (kept != null) {
            fields.forEach { (key, field) -> field.setText(kept.getString(TYPED + key)) }
            rows.forEach { (division, choice) ->
                val cls = kept.getString(division) // null: the first choice
                choice.setSelection((1 until choice.count).firstOrNull { choice.getItemAtPosition(it) == cls } ?: 0)
            }
        }
        typing = {
            Bundle().apply {
                fields.forEach { (key, field) -> putString(TYPED + key, field.text.toString()) }
                rows.filterValues { it.selectedItemPosition > 0 }.forEach { (division, choice) -> putString(division, choice.selectedItem.toString()) }
            }
        }
        dialog = AlertDialog.Builder(this)
            .setTitle(R.string.edit)
            .setOnDismissListener { typing = null }
            .setView(form)
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(R.string.save) { _, _ ->
                val prefs = getPreferences(MODE_PRIVATE).edit()
                fields.forEach { (key, field) ->
                    val text = field.text.toString().trim()
                    if (text.isEmpty() || text == found.optString(key)) prefs.remove(TYPED + key) else prefs.putString(TYPED + key, text)
                }
                val classes = rows.filterValues { it.selectedItemPosition > 0 }.mapValues { it.value.selectedItem.toString() }
                val before = mine("uspsa", found)
                prefs.putString(CLASSES, JSONObject(classes).toString()).apply()
                forgetUspsaUnless(before)
                fillMe()
            }
            .create().apply {
                window?.run {
                    // Save stays above the keyboard
                    setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
                    ViewCompat.setOnApplyWindowInsetsListener(decorView) { v, insets ->
                        v.setPadding(v.paddingLeft, v.paddingTop, v.paddingRight, insets.getInsets(WindowInsetsCompat.Type.ime()).bottom)
                        WindowInsetsCompat.CONSUMED
                    }
                }
                show()
            }
    }

    /** Only what is hidden is kept, so a new part of PractiScore Plus shows up by itself. */
    private fun hidden(): Set<String> = getPreferences(MODE_PRIVATE).getStringSet(HIDDEN, null) ?: emptySet()

    private fun chooseParts() {
        val form = layoutInflater.inflate(R.layout.show_parts, null)
        val list = form.findViewById<LinearLayout>(R.id.parts)
        val boxes = mutableMapOf<String, CheckBox>()
        Features.PAGES.forEach { (page, parts) ->
            list.addView(TextView(this, null, 0, R.style.Label).apply {
                setText(page)
                ViewCompat.setAccessibilityHeading(this, true)
            })
            parts.forEach { (key, label) ->
                boxes[key] = CheckBox(this).apply {
                    setText(label)
                    textSize = 16f
                    minHeight = (48 * resources.displayMetrics.density).toInt()
                    isChecked = key !in hidden()
                    if (key in Features.IN_TREND) layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { marginStart = minHeight / 2 }
                    list.addView(this)
                }
            }
        }
        val trend = boxes.getValue("trend")
        fun follow() = Features.IN_TREND.forEach { boxes.getValue(it).isEnabled = trend.isChecked }
        trend.setOnCheckedChangeListener { _, _ -> follow() }
        follow()
        dialog = AlertDialog.Builder(this)
            .setTitle(R.string.show)
            .setView(form)
            .setNegativeButton(android.R.string.cancel, null)
            .setNeutralButton(R.string.show_all) { _, _ -> hide(emptySet()) }
            .setPositiveButton(R.string.save) { _, _ -> hide(boxes.filterValues { !it.isChecked }.keys.toSet()) }
            .show()
    }

    /** Divisions the userscript leaves out of USPSA results, in the usual order. */
    private fun disliked(): List<String> {
        val saved = getPreferences(MODE_PRIVATE).getStringSet(DISLIKED, null) ?: emptySet()
        return Classes.DIVISIONS.filter { it in saved }
    }

    private fun chooseDivisions() {
        val names = Classes.DIVISIONS
        val ticked = BooleanArray(names.size) { names[it] in disliked() }
        dialog = AlertDialog.Builder(this)
            .setTitle(R.string.dislike)
            .setMultiChoiceItems(names.toTypedArray(), ticked) { _, i, on -> ticked[i] = on }
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(R.string.save) { _, _ -> keep(DISLIKED, names.filterIndexed { i, _ -> ticked[i] }.toSet()) }
            .show()
    }

    private fun hide(parts: Set<String>) = keep(HIDDEN, parts)

    private fun keep(key: String, choice: Set<String>) {
        val prefs = getPreferences(MODE_PRIVATE)
        if (choice == (prefs.getStringSet(key, null) ?: emptySet<String>())) return
        prefs.edit().putStringSet(key, choice).apply()
        fillMe()
        loadScripts()
        if (web.url != null) web.reload() // the page behind Me shows it at once
    }

    private fun fillMe() {
        val found = found()
        fun show(id: Int, text: String?, fallback: Int) {
            findViewById<TextView>(id).text = if (text.isNullOrEmpty()) getString(fallback) else text
        }
        show(R.id.me_name, mine("name", found), R.string.no_name)
        show(R.id.me_uspsa, mine("uspsa", found), R.string.not_found)
        show(R.id.me_class, Classes.text(Classes.merge(foundClasses(found), typedClasses(found))), R.string.not_found)
        findViewById<TextView>(R.id.uspsa_date).apply {
            val read = uspsaReadAt()
            visibility = if (read == 0L) View.GONE else View.VISIBLE
            text = getString(R.string.uspsa_date, day(read))
        }
        val left = disliked()
        findViewById<TextView>(R.id.disliked).text =
            if (left.isEmpty()) getString(R.string.dislike_none) else getString(R.string.dislike_some, left.joinToString(", "))
        val scriptVersion = { name: String -> ScriptStore.version(store.read(name))?.joinToString(".") }
        show(R.id.version_app, packageManager.getPackageInfo(packageName, 0).versionName, R.string.unknown)
        show(R.id.version_userscript, scriptVersion(ScriptStore.USERSCRIPT), R.string.unknown)
        show(R.id.version_layout, scriptVersion(ScriptStore.MOBILE), R.string.unknown)
        show(R.id.version_webview, WebViewCompat.getCurrentWebViewPackage(this)?.versionName, R.string.unknown)
        helpRegister() // the page behind Me may be a registration form
    }

    private fun reload() {
        openMe(false)
        error.visibility = View.GONE
        if (web.url == null) web.loadUrl(DASHBOARD) else web.reload()
    }

    /**
     * Gets new scripts first, then opens the app anew, so the first page already uses them. The process stays:
     * ending it could lose what the page has just put into localStorage.
     */
    private fun relaunch(button: Button) {
        button.isEnabled = false
        button.setText(R.string.relaunching)
        thread {
            store.update()
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                CookieManager.getInstance().flush()
                startActivity(Intent.makeRestartActivityTask(componentName))
            }
        }
    }

    /** A file made by the userscript: calendar files open in a calendar app, the rest is saved. */
    private fun export(json: String) {
        val file = try { JSONObject(json) } catch (e: JSONException) { return }
        val name = file.optString("name").replace(Regex("[^A-Za-z0-9._-]"), "_").trimStart('.').ifEmpty { "export.txt" }
        val type = file.optString("type").substringBefore(';').ifEmpty { "text/plain" }
        val data = try { Base64.decode(file.optString("base64"), Base64.DEFAULT) } catch (e: IllegalArgumentException) { return }

        if (type == "text/calendar") {
            try {
                val out = File(File(cacheDir, "exports").apply { mkdirs() }, name)
                out.writeBytes(data)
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
        pendingData = data
        try {
            saveFile.launch(
                Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(type)
                    .putExtra(Intent.EXTRA_TITLE, name),
            )
        } catch (e: ActivityNotFoundException) {
            pendingData = null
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
        outState.putBoolean(ME_OPEN, mePage.visibility == View.VISIBLE)
        typing?.let { outState.putBundle(ME_TYPING, it()) }
    }

    override fun onDestroy() {
        dialog?.dismiss()
        web.destroy()
        super.onDestroy()
    }

    private inner class Client : WebViewClient() {
        private var failed = false

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            val isWeb = uri.scheme == "https" || uri.scheme == "http"
            if (uri.scheme == "http" && uri.host in HOSTS && request.isForMainFrame) { // an old link: the app loads https only
                view.loadUrl(uri.buildUpon().scheme("https").build().toString())
                return true
            }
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
            if (injectOnFinish && uri?.scheme == "https" && uri.host in HOSTS) scripts.forEach { view.evaluateJavascript(it, null) }
            helpRegister()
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

    private fun toast(id: Int, length: Int = Toast.LENGTH_SHORT) = Toast.makeText(this, id, length).show()

    private fun asset(name: String) = assets.open(name).bufferedReader().use { it.readText() }

    private companion object {
        const val DASHBOARD = "https://practiscore.com/dashboard/home"
        const val ME = "me"
        const val TYPED = "typed_"
        const val OLD_CLASSES = "typed_classes" // one text, only in 0.1.4
        const val CLASSES = "my_classes"
        const val USPSA_CLASSES = "uspsa_classes"
        const val USPSA_DATE = "uspsa_date"
        const val USPSA_READ = "uspsa_read"
        const val USPSA_REMINDED = "uspsa_reminded"
        const val USPSA_NOT_NOW = "uspsa_not_now"
        const val ME_OPEN = "me_open"
        const val ME_TYPING = "me_typing"
        const val HIDDEN = "hidden_parts"
        const val DISLIKED = "disliked_divisions"
        const val CHECK_EVERY = 60 * 60 * 1000L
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
