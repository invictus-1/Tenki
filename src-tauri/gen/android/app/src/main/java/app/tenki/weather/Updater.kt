// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

package app.tenki.weather

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * "Check for updates" in Settings on the phone, as on Windows (src-tauri/src/update.rs). Only when pressed:
 * ask GitHub for Tenki's latest release. "Update now" downloads its APK, checks it against the SHA-256 GitHub
 * gives for it, makes sure it is Tenki, the version GitHub named and signed with the same key as this install,
 * and hands it to Android's installer, which asks before it installs. Places and settings stay.
 *
 * The page talks to it as window.TenkiPhone; the answers come back through window.__tenkiUpdate(json), with an
 * error as one of the words the page has text for (src/i18n.ts, "upd.*").
 */
class Updater(private val activity: Activity, private val web: WebView) {
    private val repo = "invictus-1/Tenki"
    private val downloads = "https://github.com/$repo/releases/download/"
    private val debug = activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
    // the random part keeps other apps from sending the installer's answer
    private val action = "${activity.packageName}.UPDATE_STATUS.${java.util.UUID.randomUUID()}"
    private val current: String = packageInfo(activity.packageName, 0)?.versionName ?: "0"

    /** Debug builds only: `am start ... --es tenki-update-feed http://127.0.0.1:8765/latest.json` (with
     *  `adb reverse`) tests the whole flow against a local copy of a release. */
    var testFeed: String? = null
        set(v) { if (debug) field = v }

    private class Stop(val word: String) : Exception(word)
    private class Apk(val version: String, val url: String, val size: Long, val sha256: String?)

    @Volatile private var busy = false
    @Volatile private var found: Apk? = null
    @Volatile private var resumed = true
    private var confirm: Intent? = null

    @JavascriptInterface
    @Synchronized
    fun check() {
        if (busy) return error("working") // the page would wait on "Checking…" for good
        busy = true
        found = null
        thread {
            val result = try {
                val (apk, page) = latest()
                found = apk
                JSONObject().put("kind", "checked").put("current", current).put("latest", apk?.version ?: current)
                    .put("newer", apk != null && newer(apk.version, current)).put("page", page)
            } catch (e: Exception) {
                JSONObject().put("kind", "error").put("why", if (e is Stop) e.word else "github")
            }
            busy = false
            send(result)
        }
    }

    @JavascriptInterface
    @Synchronized
    fun install() {
        if (busy) return error("working")
        val apk = found?.takeIf { newer(it.version, current) } ?: return error("newest")
        busy = true
        thread {
            var failure: String? = null
            val file = File(activity.cacheDir, "Tenki-${java.util.UUID.randomUUID()}.apk")
            try {
                if (apk.size <= 0 || apk.size > 300L shl 20 || apk.sha256?.length != 64) throw Stop("unsigned")
                download(apk, file)
                verify(file, apk.version)
                commit(file, apk)
            } catch (e: Exception) {
                failure = if (e is Stop) e.word else "offline"
            } finally {
                file.delete() // the installer has its own copy
                File(file.path + ".part").delete()
            }
            failure?.let { busy = false; error(it) }
        }
    }

    /** Only Tenki's own release pages, in the browser. */
    @JavascriptInterface
    fun open(url: String) {
        if (!releasePage(url)) return
        activity.runOnUiThread { try { activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (_: Exception) {} }
    }

    /** Android only lets an app on screen show the installer's question, so it waits for that. */
    fun resumed(yes: Boolean) {
        resumed = yes
        if (yes) confirm?.let { confirm = null; ask(it) }
    }

    fun register() {
        if (Build.VERSION.SDK_INT >= 33) activity.registerReceiver(receiver, IntentFilter(action), Context.RECEIVER_NOT_EXPORTED)
        else @Suppress("UnspecifiedRegisterReceiverFlag") activity.registerReceiver(receiver, IntentFilter(action))
    }
    fun unregister() = try { activity.unregisterReceiver(receiver) } catch (_: Exception) {}

    /** The newest release with a phone file, and its page. A newer one without is for Windows only. */
    private fun latest(): Pair<Apk?, String> {
        val text = get(testFeed ?: "https://api.github.com/repos/$repo/releases?per_page=30").trim()
        val list = if (text.startsWith("[")) JSONArray(text) else JSONArray().put(JSONObject(text))
        var best: Pair<Apk?, String> = null to ""
        var known = false
        for (n in 0 until list.length()) {
            val r = list.getJSONObject(n)
            if (r.optBoolean("draft") || r.optBoolean("prerelease")) continue
            val label = r.optString("tag_name")
            val tag = label.removePrefix("v").removePrefix("V")
            if (!stable(tag) || label !in listOf(tag, "v$tag", "V$tag")) continue
            known = true
            if (best.first?.let { newer(tag, it.version) } == false) continue
            val assets = r.optJSONArray("assets") ?: continue
            for (i in 0 until assets.length()) {
                val a = assets.getJSONObject(i)
                val name = a.optString("name")
                val url = a.optString("browser_download_url")
                if (name == "Tenki-$tag.apk" && allowed(url, label, name)) {
                    best = Apk(tag, url, a.optLong("size"), a.optString("digest").removePrefix("sha256:").lowercase().ifEmpty { null }) to
                        (r.optString("html_url").takeIf { releasePage(it) } ?: "")
                }
            }
        }
        if (!known) throw Stop("github")
        return best
    }

    private fun stable(s: String): Boolean = s.split('.').let { parts ->
        parts.size == 3 && parts.all { it.isNotEmpty() && it.all { c -> c in '0'..'9' } && it.toIntOrNull() != null }
    }

    private fun releasePage(url: String): Boolean {
        val base = "https://github.com/$repo/releases/"
        if (url == base + "latest") return true
        if (!url.startsWith(base + "tag/")) return false
        val tag = url.removePrefix(base + "tag/")
        return stable(if (tag.startsWith("v", ignoreCase = true)) tag.drop(1) else tag)
    }

    private fun allowed(url: String, label: String, name: String): Boolean =
        url == "$downloads$label/$name" || (debug && testFeed != null && runCatching {
            val u = URL(url)
            u.protocol == "http" && u.host == "127.0.0.1" && u.userInfo == null && u.port > 0
        }.getOrDefault(false))

    private fun connect(url: String): HttpURLConnection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15_000
        readTimeout = 30_000
        setRequestProperty("User-Agent", "Tenki-Android/$current")
        setRequestProperty("Accept", "application/vnd.github+json")
        instanceFollowRedirects = true
    }

    private fun answer(c: HttpURLConnection): Unit = try {
        when (val code = c.responseCode) {
            200 -> Unit
            404 -> throw Stop("none")
            403, 429 -> throw Stop("busy")
            else -> throw Stop(if (code > 0) "github" else "offline")
        }
    } catch (e: java.io.IOException) { throw Stop("offline") }

    private fun get(url: String): String {
        val c = connect(url)
        try {
            answer(c)
            return try { c.inputStream.use { it.readBytes().decodeToString() } } catch (e: java.io.IOException) { throw Stop("offline") }
        } finally { c.disconnect() }
    }

    private fun download(apk: Apk, to: File) {
        val c = connect(apk.url)
        try {
            answer(c)
            val part = File(to.path + ".part")
            val hash = MessageDigest.getInstance("SHA-256")
            var got = 0L
            var shown = -1
            c.inputStream.use { input ->
                val out = try { part.outputStream() } catch (e: java.io.IOException) { throw Stop("save") }
                out.use {
                    val buf = ByteArray(64 * 1024)
                    while (got <= apk.size) {
                        val n = try { input.read(buf) } catch (e: java.io.IOException) { throw Stop("offline") }
                        if (n < 0) break
                        hash.update(buf, 0, n)
                        try { out.write(buf, 0, n) } catch (e: java.io.IOException) { throw Stop("save") }
                        got += n
                        val pct = (got * 100 / apk.size).toInt().coerceAtMost(100)
                        if (pct != shown) { shown = pct; send(JSONObject().put("kind", "progress").put("done", got).put("total", apk.size)) }
                    }
                }
            }
            val digest = hash.digest().joinToString("") { "%02x".format(it) }
            if (got != apk.size || digest != apk.sha256) { part.delete(); throw Stop("damaged") }
            if (!part.renameTo(to)) throw Stop("save")
        } finally { c.disconnect() }
    }

    /** Tenki, the version GitHub named, signed with the key this install was signed with. */
    private fun verify(apk: File, version: String) {
        @Suppress("DEPRECATION")
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val theirs = archiveInfo(apk.path, flags) ?: throw Stop("key")
        if (theirs.packageName != activity.packageName || theirs.versionName != version) throw Stop("key")
        val mine = packageInfo(activity.packageName, flags) ?: throw Stop("key")
        @Suppress("DEPRECATION")
        val advances = if (Build.VERSION.SDK_INT >= 28) theirs.longVersionCode > mine.longVersionCode
            else theirs.versionCode > mine.versionCode
        if (!advances || !newer(version, mine.versionName ?: throw Stop("key"))) throw Stop("key")
        if (certs(theirs).isEmpty() || certs(theirs) != certs(mine)) throw Stop("key")
    }

    private fun certs(p: PackageInfo): Set<List<Byte>> =
        if (Build.VERSION.SDK_INT >= 28) p.signingInfo?.apkContentsSigners?.map { it.toByteArray().toList() }?.toSet() ?: emptySet()
        else @Suppress("DEPRECATION") p.signatures?.map { it.toByteArray().toList() }?.toSet() ?: emptySet()

    private fun commit(apk: File, expected: Apk) {
        val installer = activity.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(activity.packageName)
        val id = try { installer.createSession(params) } catch (e: Exception) { throw Stop("install") }
        try {
            installer.openSession(id).use { s ->
                val hash = MessageDigest.getInstance("SHA-256")
                val size = s.openWrite("tenki.apk", 0, expected.size).use { out ->
                    val sent = java.security.DigestInputStream(apk.inputStream(), hash).use { it.copyTo(out) }
                    s.fsync(out)
                    sent
                }
                if (size != expected.size || hash.digest().joinToString("") { "%02x".format(it) } != expected.sha256) {
                    throw Stop("damaged")
                }
                val status = Intent(action).setPackage(activity.packageName)
                val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
                s.commit(PendingIntent.getBroadcast(activity, id, status, PendingIntent.FLAG_UPDATE_CURRENT or mutable).intentSender)
            }
            send(JSONObject().put("kind", "installing"))
        } catch (e: Exception) {
            try { installer.abandonSession(id) } catch (_: Exception) {}
            if (e is Stop) throw e
            throw Stop("install")
        }
    }

    /** Android's answer: ask the person to confirm, or say why it did not install. */
    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    @Suppress("DEPRECATION")
                    val question = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                        else intent.getParcelableExtra(Intent.EXTRA_INTENT)
                    if (question != null) { if (resumed) ask(question) else confirm = question }
                }
                PackageInstaller.STATUS_SUCCESS -> busy = false
                else -> {
                    busy = false
                    error(if (status == PackageInstaller.STATUS_FAILURE_ABORTED) "cancelled" else "start")
                }
            }
        }
    }

    private fun ask(i: Intent) = try { activity.startActivity(i) } catch (e: Exception) { busy = false; error("install") }

    private fun error(word: String) = send(JSONObject().put("kind", "error").put("why", word))

    private fun send(o: JSONObject) {
        val js = "window.__tenkiUpdate && window.__tenkiUpdate(${JSONObject.quote(o.toString())})"
        activity.runOnUiThread { web.evaluateJavascript(js, null) }
    }

    private fun packageInfo(name: String, flags: Int): PackageInfo? = try {
        if (Build.VERSION.SDK_INT >= 33) activity.packageManager.getPackageInfo(name, PackageManager.PackageInfoFlags.of(flags.toLong()))
        else @Suppress("DEPRECATION") activity.packageManager.getPackageInfo(name, flags)
    } catch (_: Exception) { null }

    private fun archiveInfo(path: String, flags: Int): PackageInfo? =
        if (Build.VERSION.SDK_INT >= 33) activity.packageManager.getPackageArchiveInfo(path, PackageManager.PackageInfoFlags.of(flags.toLong()))
        else @Suppress("DEPRECATION") activity.packageManager.getPackageArchiveInfo(path, flags)

    private fun thread(body: () -> Unit) = Thread(body, "tenki-update").apply { isDaemon = true }.start()

    companion object {
        /** "0.7.10" > "0.7.9": compared number by number. */
        fun newer(a: String, b: String): Boolean {
            val x = a.split('.').map { it.toIntOrNull() ?: 0 }
            val y = b.split('.').map { it.toIntOrNull() ?: 0 }
            for (i in 0 until maxOf(x.size, y.size)) {
                val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }
                if (d != 0) return d > 0
            }
            return false
        }
    }
}
