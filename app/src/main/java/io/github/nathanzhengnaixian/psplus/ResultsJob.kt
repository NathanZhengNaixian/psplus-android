// SPDX-License-Identifier: GPL-3.0-or-later
package io.github.nathanzhengnaixian.psplus

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime

/** What was read from your Dashboard, kept on this phone only. */
class ResultsStore(private val context: Context) {
    private val prefs = context.getSharedPreferences("results", Context.MODE_PRIVATE)

    val state get() = Results.parse(prefs.getString("state", null))
    val readAt get() = prefs.getLong("read_at", 0)
    var on
        get() = prefs.getBoolean("on", false)
        set(value) = prefs.edit().putBoolean("on", value).apply()

    /** Keeps what [page] says and returns the matches whose results are new. */
    fun read(page: Page): List<Match> {
        val (state, news) = state.after(page, LocalDate.now())
        val edit = prefs.edit().putString("state", state.toJson().toString())
        if (page is Page.Dashboard) edit.putLong("read_at", System.currentTimeMillis())
        edit.apply()
        return news
    }

    fun opened(id: String) {
        val state = state
        if (id in state.unopened) prefs.edit().putString("state", state.opened(id).toJson().toString()).apply()
        context.getSystemService(NotificationManager::class.java).cancel(id, ResultsJob.NOTE)
    }
}

/**
 * Opens your Dashboard now and then while the app is closed and tells you when results are posted. Results pages
 * themselves are never opened here. Not WorkManager: it can replace the running job, and Android then freezes the app.
 */
class ResultsJob : JobService() {
    private val main = Handler(Looper.getMainLooper())
    private val store by lazy { ResultsStore(this) }
    private var web: WebView? = null
    private var running = false

    override fun onStartJob(params: JobParameters): Boolean {
        if (!store.on) return false
        running = true
        val giveUp = Runnable { finish(params, Page.Unknown) }
        main.postDelayed(giveUp, TIME_LIMIT)
        try {
            web = load { page -> finish(params, page) }
        } catch (e: RuntimeException) { // the WebView is being updated
            main.post(giveUp)
        }
        return true
    }

    /** One normal visit. No second try here: if the site wants a check or is down, the next job comes hours later. */
    @SuppressLint("SetJavaScriptEnabled")
    private fun load(done: (Page) -> Unit) = WebView(this).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.blockNetworkImage = true
        webViewClient = object : WebViewClient() {
            private var failed = false

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !Site.isOurs(request.url)

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = Site.withoutAds(request)

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) failed = true
            }

            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (request.isForMainFrame) failed = true
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (failed) return done(Page.Unknown)
                view.evaluateJavascript(Site.readDashboard(this@ResultsJob)) { done(Results.page(it)) }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                done(Page.Unknown)
                return true
            }
        }
        loadUrl(Site.DASHBOARD)
    }

    private fun finish(params: JobParameters, page: Page) {
        if (!close()) return // already finished or stopped
        val wasOut = store.state.signedOut
        store.read(page).forEach { tell(this, it) }
        if (page == Page.SignedOut && !wasOut) tellSignedOut(this)
        jobFinished(params, false)
        if (store.on) schedule(this, if (page == Page.Unknown) AFTER_FAILURE else store.state.nextLook(LocalDateTime.now()))
    }

    private fun close(): Boolean {
        if (!running) return false
        running = false
        main.removeCallbacksAndMessages(null)
        web?.destroy()
        web = null
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        close()
        return store.on // Android needed the time for something else: once more later
    }

    companion object {
        const val NOTE = 1
        const val OPEN_MATCH = "open_match" // the match to open, or nothing for the Dashboard
        private const val JOB = 1
        private const val CHANNEL = "results"
        private const val TIME_LIMIT = 45_000L
        private val AFTER_FAILURE: Duration = Duration.ofHours(2)

        private fun scheduler(context: Context) = context.getSystemService(JobScheduler::class.java)

        /** Replaces the look that was planned before. */
        fun schedule(context: Context, wait: Duration) {
            scheduler(context).schedule(
                JobInfo.Builder(JOB, ComponentName(context, ResultsJob::class.java))
                    .setMinimumLatency(wait.toMillis())
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true) // also after a restart of the phone
                    .build(),
            )
        }

        fun cancel(context: Context) = scheduler(context).cancel(JOB)

        fun channel(context: Context) = context.getSystemService(NotificationManager::class.java).apply {
            createNotificationChannel(NotificationChannel(CHANNEL, context.getString(R.string.results), NotificationManager.IMPORTANCE_DEFAULT))
        }

        fun tell(context: Context, match: Match) = notify(context, match.id, R.string.results_posted, match.name, match.id)

        private fun tellSignedOut(context: Context) =
            notify(context, "signed out", R.string.results_signed_out, context.getString(R.string.results_signed_out_hint), null)

        private fun notify(context: Context, tag: String, title: Int, text: String, match: String?) {
            val open = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            open.putExtra(OPEN_MATCH, match ?: "")
            val tap = PendingIntent.getActivity(context, tag.hashCode(), open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            channel(context).notify(
                tag, NOTE,
                Notification.Builder(context, CHANNEL)
                    .setSmallIcon(R.drawable.ic_results)
                    .setContentTitle(context.getString(title))
                    .setContentText(text)
                    .setStyle(Notification.BigTextStyle().bigText(text))
                    .setContentIntent(tap)
                    .setAutoCancel(true)
                    .build(),
            )
        }
    }
}
