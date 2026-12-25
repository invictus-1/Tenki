package app.tenki.weather

import android.graphics.Color
import android.os.Bundle
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  private var updater: Updater? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    // Tenki is always dark: a light clock and light buttons, also on a phone in light mode.
    val dark = SystemBarStyle.dark(Color.TRANSPARENT)
    enableEdgeToEdge(dark, dark)
    super.onCreate(savedInstanceState)
  }

  override fun onResume() { super.onResume(); updater?.resumed(true) }
  override fun onPause() { updater?.resumed(false); super.onPause() }
  override fun onDestroy() { updater?.unregister(); super.onDestroy() }

  // Back belongs to the page: it closes the open sheet or day, or asks before leaving (src/main.ts).
  // window.__tenkiBack() answers true when it dealt with the press; any other answer closes the app.
  // Registered after the default handler, so this one is asked first.
  override fun onWebViewCreate(webView: WebView) {
    OldWebView.tell(this, webView)
    // "Check for updates" in Settings (Updater.kt): the page reaches it as window.TenkiPhone.
    updater = Updater(this, webView).also {
      it.testFeed = intent?.getStringExtra("tenki-update-feed")
      it.register()
      webView.addJavascriptInterface(it, "TenkiPhone")
    }
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        webView.evaluateJavascript("(window.__tenkiBack ? window.__tenkiBack() : false) === true") { handled ->
          if (handled != "true") finish()
        }
      }
    })
  }
}
