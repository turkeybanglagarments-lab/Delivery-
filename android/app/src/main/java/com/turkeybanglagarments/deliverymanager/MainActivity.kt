package com.turkeybanglagarments.deliverymanager

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.view.View
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.WebViewAssetLoader
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var offlineContainer: ScrollView
    private lateinit var errorStatusText: TextView
    private lateinit var serverUrlInput: EditText

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var cameraPhotoUri: Uri? = null
    private var geoOrigin: String? = null
    private var geoCallback: GeolocationPermissions.Callback? = null

    private lateinit var assetLoader: WebViewAssetLoader

    private val LOCAL_MODE = "local"
    private val LOCAL_APP_HOST = "appassets.androidplatform.net"
    private val LOCAL_APP_URL = "https://appassets.androidplatform.net/index.html"

    private val prefs by lazy {
        getSharedPreferences("tbg_delivery_prefs", MODE_PRIVATE)
    }

    private fun getActiveServerUrl(): String {
        val saved = prefs.getString("server_url", null)?.trim()
        val legacyDefault = "https://ais-pre-7y5bckimmzxyccksliw2df-916446102591.asia-northeast1.run.app"
        val configured = BuildConfig.TBG_WEB_APP_URL.trim()
        if (!saved.isNullOrBlank()) {
            if (saved == legacyDefault && configured == LOCAL_MODE) {
                prefs.edit().remove("server_url").apply()
                return LOCAL_MODE
            }
            if (saved == LOCAL_MODE || saved.startsWith("https://")) {
                return saved
            }
        }
        return if (configured.startsWith("https://")) configured else LOCAL_MODE
    }

    private fun resolveLoadUrl(target: String = getActiveServerUrl()): String {
        return if (target == LOCAL_MODE || !target.startsWith("https://")) {
            LOCAL_APP_URL
        } else {
            target
        }
    }

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = filePathCallback ?: return@registerForActivityResult
            filePathCallback = null

            if (result.resultCode != Activity.RESULT_OK) {
                callback.onReceiveValue(null)
                return@registerForActivityResult
            }

            val data = result.data
            val clipData = data?.clipData
            val results: Array<Uri>? = when {
                clipData != null -> Array(clipData.itemCount) { i -> clipData.getItemAt(i).uri }
                data?.data != null -> arrayOf(data.data!!)
                cameraPhotoUri != null -> arrayOf(cameraPhotoUri!!)
                else -> null
            }
            callback.onReceiveValue(results)
        }

    private val permissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
            val geoGranted =
                grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
                    grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
            geoCallback?.invoke(geoOrigin, geoGranted, false)
            geoOrigin = null
            geoCallback = null
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        val rootContainer: FrameLayout = findViewById(R.id.rootContainer)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            windowInsets
        }

        webView = findViewById(R.id.webView)
        swipeRefresh = findViewById(R.id.swipeRefresh)
        offlineContainer = findViewById(R.id.offlineContainer)
        errorStatusText = findViewById(R.id.errorStatusText)
        serverUrlInput = findViewById(R.id.serverUrlInput)
        val retryButton: Button = findViewById(R.id.retryButton)
        val resetUrlButton: Button = findViewById(R.id.resetUrlButton)
        val versionBadgeText: TextView = findViewById(R.id.versionBadgeText)

        assetLoader = WebViewAssetLoader.Builder()
            .setDomain(LOCAL_APP_HOST)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        versionBadgeText.text = "Version ${BuildConfig.VERSION_NAME} (Build ${BuildConfig.VERSION_CODE})"
        val activeTarget = getActiveServerUrl()
        serverUrlInput.setText(if (activeTarget == LOCAL_MODE) "" else activeTarget)

        swipeRefresh.setColorSchemeColors(
            Color.parseColor("#06B6D4"),
            Color.parseColor("#2563EB")
        )
        swipeRefresh.setProgressBackgroundColorSchemeColor(Color.parseColor("#0A1633"))
        swipeRefresh.setOnRefreshListener {
            webView.reload()
        }

        retryButton.setOnClickListener {
            val entered = serverUrlInput.text.toString().trim()
            if (entered.isBlank() || entered == LOCAL_MODE) {
                prefs.edit().putString("server_url", LOCAL_MODE).apply()
                offlineContainer.visibility = View.GONE
                webView.visibility = View.VISIBLE
                webView.loadUrl(LOCAL_APP_URL)
                return@setOnClickListener
            }
            if (!entered.startsWith("https://")) {
                Toast.makeText(
                    this,
                    "Please enter a valid https:// URL or tap Built-in App",
                    Toast.LENGTH_SHORT
                ).show()
                return@setOnClickListener
            }
            prefs.edit().putString("server_url", entered).apply()
            offlineContainer.visibility = View.GONE
            webView.visibility = View.VISIBLE
            webView.loadUrl(entered)
        }

        resetUrlButton.setOnClickListener {
            prefs.edit().putString("server_url", LOCAL_MODE).apply()
            serverUrlInput.setText("")
            offlineContainer.visibility = View.GONE
            webView.visibility = View.VISIBLE
            webView.loadUrl(LOCAL_APP_URL)
        }

        webView.setBackgroundColor(Color.parseColor("#030A1C"))
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            setGeolocationEnabled(true)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            userAgentString = "$userAgentString TBDeliveryAPK/${BuildConfig.VERSION_NAME}+${BuildConfig.VERSION_CODE}"
        }

        webView.addJavascriptInterface(
            AndroidAppBridge(BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE),
            "TBAndroidBridge"
        )

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return super.shouldInterceptRequest(view, request)
                if (uri.host.equals(LOCAL_APP_HOST, ignoreCase = true)) {
                    val intercepted = assetLoader.shouldInterceptRequest(uri)
                    if (intercepted != null) {
                        return intercepted
                    }
                    val path = uri.path ?: "/"
                    if (path == "/" || !path.substringAfterLast('/').contains('.')) {
                        return assetLoader.shouldInterceptRequest(Uri.parse(LOCAL_APP_URL))
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return false

                if (scheme == "tel" || scheme == "mailto" || scheme == "sms" || scheme == "whatsapp") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {
                        Toast.makeText(this@MainActivity, "Required app is not installed on this device.", Toast.LENGTH_SHORT).show()
                    }
                    return true
                }

                val host = uri.host?.lowercase(Locale.ROOT) ?: ""
                if (host.contains("wa.me") || host.contains("api.whatsapp.com")) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {
                        Toast.makeText(this@MainActivity, "WhatsApp is not installed on this device.", Toast.LENGTH_SHORT).show()
                    }
                    return true
                }

                if (host == LOCAL_APP_HOST) {
                    return false
                }

                val appHost = Uri.parse(resolveLoadUrl()).host?.lowercase(Locale.ROOT)
                if (appHost != null && host != appHost && scheme.startsWith("http")) {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                swipeRefresh.isRefreshing = false
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                val code = errorResponse?.statusCode ?: return
                if (request?.isForMainFrame == true && code >= 400) {
                    showConnectionError(
                        "Server returned HTTP $code (Page not found / unavailable).\n\n" +
                            "If using the AI Studio Shared App URL, click Share / Publish in AI Studio first so the live URL becomes active — or enter your own hosted HTTPS domain below."
                    )
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    showConnectionError(getString(R.string.offline_message))
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?
            ) {
                val hasFine = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.ACCESS_FINE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                val hasCoarse = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED

                if (hasFine || hasCoarse) {
                    callback?.invoke(origin, true, false)
                } else {
                    geoOrigin = origin
                    geoCallback = callback
                    permissionLauncher.launch(
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        )
                    )
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                }

                val captureIntent = createCameraCaptureIntent()
                val chooser = Intent(Intent.ACTION_CHOOSER).apply {
                    putExtra(Intent.EXTRA_INTENT, contentIntent)
                    putExtra(Intent.EXTRA_TITLE, getString(R.string.pod_photo_chooser))
                    if (captureIntent != null) {
                        putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(captureIntent))
                    }
                }

                fileChooserLauncher.launch(chooser)
                return true
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        )

        requestRuntimePermissionsIfNeeded()

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl(resolveLoadUrl())
        }
    }

    private fun showConnectionError(message: String) {
        swipeRefresh.isRefreshing = false
        webView.visibility = View.GONE
        offlineContainer.visibility = View.VISIBLE
        errorStatusText.text = message
        val activeTarget = getActiveServerUrl()
        serverUrlInput.setText(if (activeTarget == LOCAL_MODE) "" else activeTarget)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    private fun createCameraCaptureIntent(): Intent? {
        val hasCamera = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasCamera) return null

        return try {
            val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
            val storageDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES)
            val photoFile = File.createTempFile("TBG_POD_${timestamp}_", ".jpg", storageDir)
            val uri = FileProvider.getUriForFile(
                this,
                "${applicationContext.packageName}.fileprovider",
                photoFile
            )
            cameraPhotoUri = uri
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
        } catch (_: Exception) {
            cameraPhotoUri = null
            null
        }
    }

    private fun requestRuntimePermissionsIfNeeded() {
        val needed = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
            != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.CAMERA)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
            != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.ACCESS_FINE_LOCATION)
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    class AndroidAppBridge(
        private val versionName: String,
        private val versionCode: Int
    ) {
        @JavascriptInterface
        fun getVersionName(): String = versionName

        @JavascriptInterface
        fun getVersionCode(): Int = versionCode
    }
}
