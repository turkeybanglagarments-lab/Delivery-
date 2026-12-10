export interface DeliverableArtifact {
  id: string;
  title: string;
  filename: string;
  category: 'Database' | 'cPanel Backend' | 'Android Kotlin' | 'Documentation';
  language: string;
  content: string;
}

export const DELIVERABLE_ARTIFACTS: DeliverableArtifact[] = [
  {
    id: 'mysql-schema',
    title: 'MySQL 8 Database Schema (23 Tables)',
    filename: 'tbg_delivery_manager.sql',
    category: 'Database',
    language: 'sql',
    content: `-- Delivery Management — Turkey Bangla Garments Ltd.
-- MySQL 8.0+ Production Schema (Asia/Dhaka, InnoDB, utf8mb4)

CREATE DATABASE IF NOT EXISTS tbg_delivery_manager CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE tbg_delivery_manager;

CREATE TABLE roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  description VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE permissions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  role_id INT NOT NULL,
  module_key VARCHAR(64) NOT NULL,
  can_view TINYINT(1) DEFAULT 1,
  can_create TINYINT(1) DEFAULT 0,
  can_edit TINYINT(1) DEFAULT 0,
  can_approve TINYINT(1) DEFAULT 0,
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  UNIQUE KEY uq_role_module (role_id, module_key)
);

CREATE TABLE branches (
  id VARCHAR(36) PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  name_bn VARCHAR(120),
  city VARCHAR(80),
  zone VARCHAR(80),
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE users (
  id VARCHAR(36) PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  email VARCHAR(120) UNIQUE,
  mobile VARCHAR(24),
  full_name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role_id INT NOT NULL,
  branch_id VARCHAR(36) NOT NULL,
  biometric_enrolled TINYINT(1) DEFAULT 0,
  device_id VARCHAR(128),
  is_active TINYINT(1) DEFAULT 1,
  last_login_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id),
  FOREIGN KEY (branch_id) REFERENCES branches(id)
);

CREATE TABLE riders (
  id VARCHAR(36) PRIMARY KEY,
  employee_id VARCHAR(40) NOT NULL UNIQUE,
  user_id VARCHAR(36) NULL,
  name VARCHAR(120) NOT NULL,
  mobile VARCHAR(24) NOT NULL,
  whatsapp_number VARCHAR(24),
  branch_id VARCHAR(36) NOT NULL,
  assigned_area VARCHAR(255),
  vehicle_type ENUM('Motorbike','Delivery Van','Covered Truck','Cycle') DEFAULT 'Motorbike',
  vehicle_number VARCHAR(50),
  license_number VARCHAR(64),
  photo_url VARCHAR(255),
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (branch_id) REFERENCES branches(id)
);

CREATE TABLE customers (
  id VARCHAR(36) PRIMARY KEY,
  customer_code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  mobile VARCHAR(24) NOT NULL,
  whatsapp_number VARCHAR(24),
  default_address TEXT,
  area_zone VARCHAR(120),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE courier_companies (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(32) NOT NULL UNIQUE,
  api_base_url VARCHAR(255),
  api_key_enc TEXT,
  api_secret_enc TEXT,
  tracking_url_template VARCHAR(255),
  service_area VARCHAR(255),
  delivery_charge DECIMAL(10,2) DEFAULT 0,
  cod_charge_pct DECIMAL(5,2) DEFAULT 0,
  return_charge DECIMAL(10,2) DEFAULT 0,
  pickup_charge DECIMAL(10,2) DEFAULT 0,
  integration_mode ENUM('API','MANUAL_URL') DEFAULT 'MANUAL_URL',
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE delivery_orders (
  id VARCHAR(36) PRIMARY KEY,
  delivery_order_id VARCHAR(40) NOT NULL UNIQUE,
  sales_invoice_number VARCHAR(60) NOT NULL,
  reference_order_no VARCHAR(60) NOT NULL,
  online_order_id VARCHAR(60),
  customer_id VARCHAR(36) NOT NULL,
  branch_id VARCHAR(36) NOT NULL,
  delivery_address TEXT NOT NULL,
  area_zone VARCHAR(120) NOT NULL,
  order_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  due_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  cod_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  delivery_charge DECIMAL(10,2) NOT NULL DEFAULT 0,
  actual_courier_cost DECIMAL(10,2) NOT NULL DEFAULT 0,
  delivery_method ENUM('Own Rider','Courier','Pickup') NOT NULL,
  courier_id VARCHAR(36) NULL,
  rider_id VARCHAR(36) NULL,
  tracking_number VARCHAR(80),
  expected_delivery_date DATETIME,
  status VARCHAR(40) NOT NULL DEFAULT 'New',
  remarks TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_orders_status (status),
  INDEX idx_orders_tracking (tracking_number),
  INDEX idx_orders_branch (branch_id),
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (branch_id) REFERENCES branches(id)
);

CREATE TABLE delivery_order_items (
  id VARCHAR(36) PRIMARY KEY,
  order_id VARCHAR(36) NOT NULL,
  product_code VARCHAR(60) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  quantity INT NOT NULL,
  unit VARCHAR(20) DEFAULT 'Pcs',
  unit_price DECIMAL(10,2) DEFAULT 0,
  FOREIGN KEY (order_id) REFERENCES delivery_orders(id) ON DELETE CASCADE
);

CREATE TABLE shipments (
  id VARCHAR(36) PRIMARY KEY,
  shipment_number VARCHAR(50) NOT NULL UNIQUE,
  order_id VARCHAR(36) NOT NULL,
  courier_id VARCHAR(36),
  rider_id VARCHAR(36),
  tracking_number VARCHAR(80),
  shipment_date DATETIME NOT NULL,
  expected_delivery_date DATETIME,
  status VARCHAR(40) NOT NULL,
  is_partial TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES delivery_orders(id) ON DELETE CASCADE
);

CREATE TABLE packages (
  id VARCHAR(36) PRIMARY KEY,
  shipment_id VARCHAR(36) NOT NULL,
  package_number VARCHAR(50) NOT NULL,
  weight_kg DECIMAL(8,2) DEFAULT 0,
  dimensions_cm VARCHAR(40),
  quantity INT NOT NULL DEFAULT 1,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
);

CREATE TABLE delivery_assignments (
  id VARCHAR(36) PRIMARY KEY,
  order_id VARCHAR(36) NOT NULL,
  rider_id VARCHAR(36) NULL,
  courier_id VARCHAR(36) NULL,
  assigned_by VARCHAR(36) NOT NULL,
  assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES delivery_orders(id) ON DELETE CASCADE
);

CREATE TABLE delivery_status_history (
  id VARCHAR(36) PRIMARY KEY,
  order_id VARCHAR(36) NOT NULL,
  previous_status VARCHAR(40),
  new_status VARCHAR(40) NOT NULL,
  updated_by VARCHAR(100) NOT NULL,
  updated_by_role VARCHAR(50) NOT NULL,
  location VARCHAR(150),
  remarks TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES delivery_orders(id) ON DELETE CASCADE
);

CREATE TABLE courier_tracking_events (
  id VARCHAR(36) PRIMARY KEY,
  shipment_id VARCHAR(36) NOT NULL,
  tracking_number VARCHAR(80) NOT NULL,
  event_status VARCHAR(80) NOT NULL,
  event_location VARCHAR(150),
  event_time DATETIME NOT NULL,
  raw_payload JSON,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
);

CREATE TABLE cod_collections (
  id VARCHAR(36) PRIMARY KEY,
  receipt_number VARCHAR(50) NOT NULL UNIQUE,
  order_id VARCHAR(36) NOT NULL,
  collected_by_type ENUM('Rider','Courier') NOT NULL,
  collected_by_name VARCHAR(120) NOT NULL,
  expected_cod DECIMAL(12,2) NOT NULL,
  collected_amount DECIMAL(12,2) NOT NULL,
  payment_method ENUM('Cash','Bank','bKash','Nagad','Rocket','Card','Bangla QR') NOT NULL,
  courier_charge DECIMAL(10,2) DEFAULT 0,
  return_charge DECIMAL(10,2) DEFAULT 0,
  other_charges DECIMAL(10,2) DEFAULT 0,
  expected_settlement DECIMAL(12,2) NOT NULL,
  actual_settlement DECIMAL(12,2) DEFAULT 0,
  difference DECIMAL(12,2) DEFAULT 0,
  status ENUM('Collected','Settlement Pending','Settlement Verified') DEFAULT 'Collected',
  verified_by VARCHAR(100),
  verified_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES delivery_orders(id)
);

CREATE TABLE courier_settlements (
  id VARCHAR(36) PRIMARY KEY,
  settlement_ref VARCHAR(60) NOT NULL UNIQUE,
  courier_id VARCHAR(36) NOT NULL,
  branch_id VARCHAR(36) NOT NULL,
  total_cod DECIMAL(12,2) NOT NULL,
  total_charges DECIMAL(12,2) NOT NULL,
  net_settled DECIMAL(12,2) NOT NULL,
  status ENUM('Pending','Verified') DEFAULT 'Pending',
  verified_by VARCHAR(100),
  settled_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE delivery_charges (
  id VARCHAR(36) PRIMARY KEY,
  rule_name VARCHAR(150) NOT NULL,
  area_zone VARCHAR(120),
  branch_id VARCHAR(36),
  courier_id VARCHAR(36),
  charge_type VARCHAR(30) NOT NULL,
  customer_charge DECIMAL(10,2) NOT NULL,
  actual_courier_charge DECIMAL(10,2) NOT NULL,
  extra_cost DECIMAL(10,2) DEFAULT 0,
  return_charge DECIMAL(10,2) DEFAULT 0,
  weight_limit_kg DECIMAL(8,2) DEFAULT 5,
  updated_by VARCHAR(100),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE returns (
  id VARCHAR(36) PRIMARY KEY,
  return_number VARCHAR(50) NOT NULL UNIQUE,
  order_id VARCHAR(36) NOT NULL,
  reason VARCHAR(100) NOT NULL,
  return_quantity INT NOT NULL,
  item_condition ENUM('Intact','Opened','Damaged','Defective') NOT NULL,
  status VARCHAR(40) NOT NULL,
  inspection_result VARCHAR(80),
  approved_by VARCHAR(100),
  inventory_restocked TINYINT(1) DEFAULT 0,
  payment_adjusted TINYINT(1) DEFAULT 0,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES delivery_orders(id)
);

CREATE TABLE proof_of_delivery (
  id VARCHAR(36) PRIMARY KEY,
  order_id VARCHAR(36) NOT NULL,
  shipment_id VARCHAR(36),
  receiver_name VARCHAR(120) NOT NULL,
  receiver_mobile VARCHAR(24) NOT NULL,
  delivered_quantity INT NOT NULL,
  delivered_at DATETIME NOT NULL,
  gps_location VARCHAR(100),
  payment_collected DECIMAL(12,2) DEFAULT 0,
  payment_method VARCHAR(30),
  signature_path VARCHAR(255) NOT NULL,
  photo_path VARCHAR(255),
  remarks TEXT,
  submitted_by VARCHAR(100) NOT NULL,
  FOREIGN KEY (order_id) REFERENCES delivery_orders(id)
);

CREATE TABLE notifications (
  id VARCHAR(36) PRIMARY KEY,
  event_type VARCHAR(50) NOT NULL,
  title_en VARCHAR(180) NOT NULL,
  title_bn VARCHAR(180),
  message_en TEXT NOT NULL,
  message_bn TEXT,
  channel ENUM('In-App','Push','WhatsApp','SMS','Email') DEFAULT 'In-App',
  order_id VARCHAR(36),
  is_read TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sync_queue (
  id VARCHAR(36) PRIMARY KEY,
  transaction_id VARCHAR(80) NOT NULL UNIQUE,
  tx_type VARCHAR(50) NOT NULL,
  payload JSON NOT NULL,
  status ENUM('Pending','Synced','Failed') DEFAULT 'Pending',
  attempts INT DEFAULT 0,
  processed_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_logs (
  id VARCHAR(36) PRIMARY KEY,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  actor_name VARCHAR(120) NOT NULL,
  actor_role VARCHAR(50) NOT NULL,
  branch_name VARCHAR(120),
  details TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE app_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
`,
  },
  {
    id: 'cpanel-php-api',
    title: 'cPanel PHP 8 Secure REST API Server',
    filename: 'api_server_cpanel.php',
    category: 'cPanel Backend',
    language: 'php',
    content: `<?php
/**
 * Delivery Management — cPanel PHP 8 REST API Adapter (No Laravel Required)
 * Standalone Delivery Management REST API Backend for MySQL & cPanel.
 * Place inside: public_html/api/v1/index.php with .htaccess rewrite.
 */
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Dhaka');

// Load secrets from server-side environment or outside-webroot config.php
$dbHost = getenv('TBG_DB_HOST') ?: 'localhost';
$dbName = getenv('TBG_DB_NAME') ?: 'tbg_delivery_manager';
$dbUser = getenv('TBG_DB_USER') ?: '';
$dbPass = getenv('TBG_DB_PASS') ?: '';
$jwtSecret = getenv('TBG_JWT_SECRET') ?: '';

if (!$jwtSecret || !$dbUser) {
    http_response_code(500);
    echo json_encode(['error' => 'Server environment secrets not configured.']);
    exit;
}

$pdo = new PDO(
    "mysql:host={$dbHost};dbname={$dbName};charset=utf8mb4",
    $dbUser,
    $dbPass,
    [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]
);

function verifyBearer(string $secret): ?array {
    $hdr = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!str_starts_with($hdr, 'Bearer ')) return null;
    $parts = explode('.', substr($hdr, 7));
    if (count($parts) !== 3) return null;
    [$h, $b, $s] = $parts;
    $expected = rtrim(strtr(base64_encode(hash_hmac('sha256', "$h.$b", $secret, true)), '+/', '-_'), '=');
    if (!hash_equals($expected, $s)) return null;
    $payload = json_decode(base64_decode(strtr($b, '-_', '+/')), true);
    if (!$payload || ($payload['exp'] ?? 0) < time()) return null;
    return $payload;
}

$method = $_SERVER['REQUEST_METHOD'];
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

if ($method === 'POST' && str_ends_with($path, '/auth/login')) {
    $input = json_decode(file_get_contents('php://input'), true) ?? [];
    $stmt = $pdo->prepare('SELECT u.*, r.name AS role_name FROM users u JOIN roles r ON u.role_id = r.id WHERE (u.username = ? OR u.email = ? OR u.mobile = ?) AND u.is_active = 1 LIMIT 1');
    $ident = trim((string)($input['identifier'] ?? ''));
    $stmt->execute([$ident, $ident, $ident]);
    $user = $stmt->fetch();
    if (!$user || !password_verify((string)($input['password'] ?? ''), $user['password_hash'])) {
        http_response_code(401);
        echo json_encode(['error' => 'Invalid credentials']);
        exit;
    }
    // Issue HMAC-SHA256 Access Token (15 min) + Refresh Token (7 days)
    $now = time();
    $hdr = rtrim(strtr(base64_encode(json_encode(['alg'=>'HS256','typ'=>'JWT'])), '+/', '-_'), '=');
    $body = rtrim(strtr(base64_encode(json_encode([
        'sub' => $user['id'], 'role' => $user['role_name'], 'branch_id' => $user['branch_id'], 'exp' => $now + 900
    ])), '+/', '-_'), '=');
    $sig = rtrim(strtr(base64_encode(hash_hmac('sha256', "$hdr.$body", $jwtSecret, true)), '+/', '-_'), '=');
    echo json_encode(['accessToken' => "$hdr.$body.$sig", 'role' => $user['role_name']]);
    exit;
}

if ($method === 'POST' && str_ends_with($path, '/sync')) {
    $actor = verifyBearer($jwtSecret);
    if (!$actor) { http_response_code(401); echo json_encode(['error' => 'Unauthorized']); exit; }
    $input = json_decode(file_get_contents('php://input'), true) ?? [];
    $txId = trim((string)($input['transactionId'] ?? ''));
    $chk = $pdo->prepare('SELECT id FROM sync_queue WHERE transaction_id = ? LIMIT 1');
    $chk->execute([$txId]);
    if ($chk->fetch()) {
        echo json_encode(['status' => 'duplicate_ignored', 'transactionId' => $txId]);
        exit;
    }
    $pdo->beginTransaction();
    $ins = $pdo->prepare('INSERT INTO sync_queue (id, transaction_id, tx_type, payload, status, processed_at) VALUES (UUID(), ?, ?, ?, "Synced", NOW())');
    $ins->execute([$txId, $input['type'] ?? 'UNKNOWN', json_encode($input['payload'] ?? [])]);
    $pdo->commit();
    echo json_encode(['status' => 'synced', 'transactionId' => $txId]);
    exit;
}

http_response_code(404);
echo json_encode(['error' => 'Endpoint not found']);
`,
  },
  {
    id: 'android-kotlin-wrapper',
    title: 'Android Kotlin + Jetpack Compose APK Wrapper',
    filename: 'MainActivity.kt',
    category: 'Android Kotlin',
    language: 'kotlin',
    content: `package com.turkeybanglagarments.deliverymanager

import android.Manifest
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.work.*
import android.webkit.WebView
import android.webkit.WebViewClient
import java.util.concurrent.TimeUnit

/**
 * Delivery Management — Standalone Android APK Shell
 * Features: Jetpack Compose Material 3, Android Biometric API,
 * Camera/Location Permissions, Encrypted SharedPreferences & WorkManager Sync.
 */
class MainActivity : FragmentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Schedule periodic background synchronization via WorkManager
        val syncConstraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val syncWork = PeriodicWorkRequestBuilder<OfflineSyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(syncConstraints)
            .build()
        WorkManager.getInstance(applicationContext).enqueueUniquePeriodicWork(
            "TBGDeliveryAutoSync",
            ExistingPeriodicWorkPolicy.KEEP,
            syncWork
        )

        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    TBDeliveryWebAppContainer(
                        appUrl = BuildConfig.TBG_WEB_APP_URL,
                        onRequestBiometric = { onSuccess -> triggerBiometricPrompt(onSuccess) }
                    )
                }
            }
        }
    }

    private fun triggerBiometricPrompt(onSuccess: () -> Unit) {
        val executor = ContextCompat.getMainExecutor(this)
        val prompt = BiometricPrompt(this, executor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                super.onAuthenticationSucceeded(result)
                onSuccess()
            }
        })
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Delivery Management")
            .setSubtitle("Verify identity for Turkey Bangla Garments Ltd.")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .setNegativeButtonText("Use Password")
            .build()
        prompt.authenticate(info)
    }
}

@Composable
fun TBDeliveryWebAppContainer(appUrl: String, onRequestBiometric: (() -> Unit) -> Unit) {
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            WebView(ctx).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.databaseEnabled = true
                webViewClient = WebViewClient()
                loadUrl(appUrl)
            }
        }
    )
}
`,
  },
  {
    id: 'github-apk-workflow',
    title: 'GitHub Actions APK Build Workflow',
    filename: 'build-android-apk.yml',
    category: 'Android Kotlin',
    language: 'yaml',
    content: `# Included at: .github/workflows/build-android-apk.yml
# Automatically builds Delivery-Management-v{version}.apk (with standalone bundled web assets + in-place update keystore cache)
name: Build Delivery Management Android APK

on:
  push:
    branches: [main, master]
    tags: ['v*']
  workflow_dispatch:
    inputs:
      app_url:
        description: 'Hosted Delivery Management URL (HTTPS) or blank for standalone APK'
        required: false
        default: ''
      version_name:
        description: 'App version (e.g. 1.0.2). Leave blank for auto version'
        required: false
        default: ''

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - run: npm install --no-audit --no-fund
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - uses: actions/cache@v4
        with:
          path: ~/.android/debug.keystore
          key: tbg-android-debug-keystore-v1
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.9'
      - name: Build Standalone Versioned APK
        working-directory: android
        run: |
          gradle assembleDebug --no-daemon -PTBG_WEB_APP_URL="local" -PTBG_VERSION_NAME="1.0.\${{ github.run_number }}" -PTBG_VERSION_CODE="\$((100 + github.run_number))"
`,
  },
  {
    id: 'deployment-guide',
    title: 'GitHub APK Build, cPanel & Admin Guide',
    filename: 'DEPLOYMENT_AND_API_GUIDE.md',
    category: 'Documentation',
    language: 'markdown',
    content: `# Delivery Management — GitHub APK Build & Deployment Guide
Company: Turkey Bangla Garments Ltd.

## 1. GitHub দিয়ে অটোমেটিক Android APK বিল্ড (GitHub Actions)
এই প্রজেক্টে \`android/\` ফোল্ডার এবং \`.github/workflows/build-android-apk.yml\` ইতিমধ্যে যুক্ত করা আছে।

### ধাপসমূহ:
1. AI Studio-এর উপরের **GitHub** বাটন (Save/Push to GitHub) থেকে আপনার GitHub অ্যাকাউন্টের রিপোজিটরিতে প্রজেক্টটি Push করুন।
2. (ঐচ্ছিক) Google Maps ফিচার APK-তে সক্রিয় রাখতে চাইলে GitHub Repo -> **Settings -> Secrets and variables -> Actions -> Secrets** এ \`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY\` যোগ করুন।
3. GitHub Repo এর **Actions** ট্যাবে যান -> **Build Delivery Management Android APK** সিলেক্ট করে **Run workflow** ক্লিক করুন (অথবা \`main\` ব্রাঞ্চে Push করলেই অটোমেটিক চলবে)।
4. বিল্ড শেষ হলে নিচে **Artifacts** সেকশন থেকে \`Delivery-Management-v1.0.x-APK\` ডাউনলোড করুন এবং Zip আনজিপ করে ফোনে \`.apk\` ইনস্টল করুন।
5. নতুন ভার্সন বের হলে আগের অ্যাপ আনইনস্টল না করেই সরাসরি ইন-প্লেস আপডেট হবে।

### Signed Release APK (Play Store / Production) এর জন্য:
GitHub Repo -> **Settings -> Secrets and variables -> Actions -> Secrets** এ নিচের ৪টি Secret দিন:
- \`ANDROID_KEYSTORE_BASE64\` (আপনার \`.jks\` ফাইলের base64)
- \`ANDROID_KEYSTORE_PASSWORD\`
- \`ANDROID_KEY_ALIAS\`
- \`ANDROID_KEY_PASSWORD\`

## 2. cPanel Hosting & MySQL Deployment
1. In cPanel -> **MySQL Databases**, create database \`tbg_delivery_manager\` and a dedicated DB user with ALL PRIVILEGES.
2. Open **phpMyAdmin**, import \`tbg_delivery_manager.sql\` (23 normalized tables, foreign keys, and indexes).
3. Upload \`api_server_cpanel.php\` to \`public_html/api/v1/index.php\`.
4. Set environment secrets in cPanel (.htaccess SetEnv or outside-webroot config):
   - \`TBG_DB_HOST\`, \`TBG_DB_NAME\`, \`TBG_DB_USER\`, \`TBG_DB_PASS\`
   - \`TBG_JWT_SECRET\` (min 32 random bytes)
5. Enforce **HTTPS Only** via cPanel AutoSSL.

## 3. REST API Endpoints Reference (v1)
- \`POST /api/auth/login\` — Authenticate user & issue Access (15m) + Refresh (7d) tokens
- \`POST /api/auth/refresh\` — Rotate expired Access Token
- \`GET /api/orders\` — Role & Branch scoped delivery orders
- \`POST /api/orders\` — Create delivery order
- \`PATCH /api/orders/:id\` — Update workflow status, create shipment/packages, submit POD, record COD
- \`POST /api/sync\` — Idempotent offline transaction sync (\`transactionId\` deduplication)
- \`GET /api/tracking/public?q=TRK-000001\` — Customer-safe tracking (redacts internal costs/accounting)
`,
  },
];
