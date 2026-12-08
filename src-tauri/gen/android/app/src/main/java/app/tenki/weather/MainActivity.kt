package app.tenki.weather

import android.os.Bundle
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  // Back belongs to the page: it closes the open sheet or day, or asks before leaving (src/main.ts).
  // window.__tenkiBack() answers true when it dealt with the press; any other answer closes the app.
  // Registered after the default handler, so this one is asked first.
  override fun onWebViewCreate(webView: WebView) {
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        webView.evaluateJavascript("(window.__tenkiBack ? window.__tenkiBack() : false) === true") { handled ->
          if (handled != "true") finish()
        }
      }
    })
  }
}
