# Changelog

All notable changes to the **QBiz Gateway Hub** project will be documented in this file. The versioning scheme follows [Semantic Versioning (SemVer)](https://semver.org/).

## [1.4.7] - 2027-01-01

### Security
- **Checkout Redirect & XSS Protection**:
  - Validated `redirect_url` protocol (`http:` / `https:` only) and `callback_url` via `isValidOutboundUrl()` on `POST /api/v1/invoices`.
  - Added `isSafeRedirectUrl()` guard in `Checkout.tsx` before performing `window.location.href` redirects.
- **Public Status & SSE Data Minimization**:
  - Removed `callbackUrl` from public `/api/v1/invoices/:id/status` responses, `/api/v1/invoices/:id/sse` payloads, and `sseBroker.publishInvoiceUpdate` events to prevent exposing merchant webhook URLs or query-string tokens to end customers.
  - Removed the `|| data.callbackUrl` browser redirect fallback in `Checkout.tsx`.
- **SSRF & Input Validation Hardening**:
  - Added `redirect: 'error'` on `POST /api/v1/developer/test-webhook` outbound `fetch()`.
  - Added minimum validation on `POST /api/v1/users` (non-empty name, email format, password length >= 6, and role whitelist).
  - Validated `themeColor` hex format (`#RGB` / `#RRGGBB`) in `src/renderer.tsx` before injecting into `<style>`.
  - Guarded PBKDF2 `iterations` and `saltHex` parsing in `verifyPassword()` (`src/middleware/auth.ts`) against malformed hashes.

### Fixed
- **Proxmox Updater & MOTD Banner**:
  - Fixed backtick evaluation in `/etc/profile.d/00_lxc-details.sh` ASCII banner (`proxmox/update.sh`, `proxmox/install/qbiz-install.sh`).
  - Added automatic `--reload` retry for Deno cache and DB migrations in `proxmox/update.sh`, plus `.env` `WEBHOOK_SECRET` check warning.

---

## [1.4.6] - 2026-12-30

### Security
- **Auth & Tenant Isolation**:
  - Enforced authenticated session, role check (`SUPER_ADMIN`, `ADMIN`, `REGIONAL_ADMIN`, `MERCHANT`), and merchant ownership validation on `POST /api/v1/invoices/:id/reconcile`.
  - Restricted `POST /api/v1/sandbox/simulate-payment` to authorized roles with invoice merchant ownership verification.
  - Added `accessibleMerchants` tenant check on `POST /api/v1/merchants/:id/notifications/test`.
  - Hashed regenerated legacy API keys with SHA-256 (`hashApiKey`) in `POST /api/v1/developer/regenerate-key`.
- **Multi-Gateway Adapter Hardening (`Duitku`, `Xendit`, `doit.id`)**:
  - Enforced MD5 signature verification and merchant scoping on Duitku `POST /webapi/api/merchant/transactionStatus`, and removed the hardcoded fallback secret `'qbiz_duitku_key_2026'`.
  - Enforced tenant scoping (`merchantId` / `userId`) on Xendit and `doit.id` create, list, detail, expire, and idempotency paths.
- **XSS Mitigation**:
  - Added `escapeHtml()` in `Transactions.tsx` dynamic table/mobile card rendering (`updateTableDOM`).
  - Replaced direct HTML string interpolation with `.textContent` in `Layout.tsx` and `Checkout.tsx` toast notifications.
- **SSRF, Secrets & Storage at Rest**:
  - Added `redirect: 'error'` on outbound webhook and notification `fetch()` calls (`mutation-processor.ts`, `webhooks.ts`, `notification.ts`).
  - Added `isValidOutboundUrl` check for Discord, Telegram token format check, and HTML escaping for merchant fields in `notifySessionExpired`.
  - Removed the hardcoded `"qbiz_secret_key_hmac_2026"` fallback in `worker/mutation-processor.ts`; dispatch now aborts cleanly if neither user `webhookSecret` nor `WEBHOOK_SECRET` env is configured.
  - Encrypted `sessions/${merchantId}.otp.json` (with legacy plaintext fallback for in-flight files) and `merchants.sessionToken` at rest using `encryptSession()`.
  - Added magic-byte validation (`hasValidImageMagicBytes`) for PNG, JPEG, and WEBP uploads prior to writing to `./static/uploads/`.
- **Dependencies**:
  - Updated `hono` to `^4.13.28` (fixes **GHSA-fchq-xxfc-3c5m**; `npm audit` now reports 0 vulnerabilities), `@hono/node-server` `^2.2.0`, `postgres` `^3.4.12`, `@types/react` `^19.3.4`, `@types/node` `^26.6.12`, `tsx` `^4.23.16`/`^4.23.18`, and `typescript` `^7.1.2`.

---

## [1.4.5] - 2026-12-18

### Security
- Updated `engines.node` constraint in `package.json` from `>=26.12.1` to `>=26.15.1` (`>=22.23.4 || >=24.22.1 || >=26.15.1`) to require the patched Node.js 26.x release (CVSS 9.8).

---

## [1.4.4] - 2026-12-17

### Fixed
- **Cross-Bank QRIS Compatibility (EMVCo / ASPI)**:
  - Fixed corrupted TLV length (`3859`) in `DEFAULT_MOCK_STATIC_QRIS` that previously truncated generated QRIS payloads mid-tag.
  - Replaced `indexOf('6304')` stripping in `generateDynamicQRIS` with ordered TLV parsing (`parseTLVOrdered`) so `'6304'` inside tag values (e.g., postal codes or merchant IDs) is preserved safely.
  - Stripped conflicting Tip/Convenience Indicator tags (`Tag 55`–`57`) when injecting fixed transaction amount (`Tag 54`), ensuring `Tag 53` (`360`) and `Tag 58` (`ID`) are always present.
  - Hardened `decodeQRISFromImage()` with proper `byteOffset`/`byteLength` slicing and multi-pass resize + contrast/grayscale fallback.
  - Removed silent fallback to mock QRIS when uploaded QRIS images fail to decode; added explicit validation errors.
  - Increased QR SVG quiet zone to `margin: 2` (`errorCorrectionLevel: 'M'`) for reliable cross-bank camera scanning.
- **Multi-Merchant Webhook Visibility**:
  - Updated `/developer` and `GET /api/v1/developer/webhooks` to list all accessible webhooks across stores without hiding endpoints behind the active sidebar store filter.

### Added
- **Per-Merchant QRIS Compatibility Mode (`qris_mode`) & Live Inspector**:
  - Added `qris_mode` (`DYNAMIC` `Tag 01=12` vs `STATIC_WITH_AMOUNT` `Tag 01=11` + `Tag 54`) in `merchants` schema, endpoints, adapters, and UI.
  - Added `inspectQRISPayload()`, `POST /api/v1/merchants/inspect-qris`, and live QRIS Health badges (`Valid EMVCo`, `NMID`, `Demo / Mock`, `Invalid`) in the Merchants Manager.

---

## [1.4.3] - 2026-11-24

### Fixed
- **Mode Isolation & Double-Dispatch Mutex Lock**:
  - Completely separated **Standard Mode (Puppeteer)** and **Express Mode (Direct API)** without fallback, ensuring each mode runs strictly according to the merchant's explicit configuration.
  - Implemented server-side in-flight mutex locks (`inFlightOtpMerchants` and `inFlightVerifyMerchants`) to prevent race conditions, rapid double-clicks, and premature OTP token invalidation on GoBiz.
  - Reduced Direct API OTP request cooldown from 60 seconds to 30 seconds with informative remaining-timer toasts.

- **GoBiz Direct API Device ID & Pending OTP Disk Persistence**:
  - Bound `deviceId` (`x-uniqueid`) permanently per merchant and persisted to disk storage (`sessions/${merchantId}.device.txt`), guaranteeing matching device identities between OTP request and token verification to eliminate `Authentication session expired` rejections.
  - Persisted pending OTP sessions to disk (`sessions/${merchantId}.otp.json`) to prevent session loss across worker reloads and process restarts.

- **Removal of Legacy Mock Bypasses**:
  - Removed all `id.startsWith('mrc_toko')` stub bypasses in `main.tsx` across `/otp`, `/verify`, and `/disconnect` endpoints, ensuring both default demo stores and newly created merchants execute real GoBiz authentication.

- **Browser Autofill & UX Enhancements**:
  - Fixed Chrome/Edge password managers automatically populating user email credentials into the merchant and transaction search inputs.
  - Added hidden dummy username inputs and explicit autocomplete attributes on password change modals in `Layout.tsx`.
  - Added real-time client-side clearing if stored email patterns are detected in search inputs.
  - Enhanced UI feedback toasts and server logs to explicitly identify the active sync engine (`⚡ Express Direct API` vs `🐢 Standard Puppeteer`) and log delivery channel and destination metadata.

- **Database Self-Healing**:
  - Added automated startup self-healing DDL to ensure `sync_mode` column exists on `merchants` table across all environments.

---

## [1.4.2] - 2026-11-20

### Fixed
- **Direct API Authentication & Authorization (Express Mode)**:
  - Upgraded GoBiz OAuth Client ID from deprecated `go-biz-web-dashboard` to `go-biz-web-new`, resolving persistent `HTTP 401 Unauthorized` (`goid:error:unauthorized`) errors when requesting OTP and refreshing tokens.
  - Standardized phone number formatting to raw numeric country code `62` (without leading `+`), matching GoBiz identity server requirements.
  - Enriched GoBiz authentication headers with complete platform and device telemetry (`x-appid: 'go-biz-web-dashboard'`, `x-appversion: 'platform-v3.111.0-1708bc9a'`, `x-deviceos: 'Web'`, `x-platform: 'Web'`, `x-uniqueid: crypto.randomUUID()`, `gojek-country-code: 'ID'`, `gojek-timezone: 'Asia/Jakarta'`).
  - Added mandatory `Cookie` header (`access_token`, `refresh_token`, `auth_method=goid`) alongside `Authorization: Bearer <token>` and query parameter `payment_types: 'QRIS,GOPAY,OFFLINE_CREDIT_CARD,OFFLINE_DEBIT_CARD,CREDIT_CARD'` on the Gojek analytics transactions endpoint (`/merchant-analytics/v2/merchants/transactions`).
  - Fixed token refresh payload in `worker/direct-api-listener.ts` to include required `phone_number` and `country_code: '62'`.

- **Standard Puppeteer Mode OTP Trigger & Form Sanitization**:
  - Sanitized phone input on GoFood merchant web portal (`portal.gofoodmerchant.co.id`), stripping non-digits and leading `0` or `62` to prevent client-side `"Format nomor HP Anda salah"` validation rejections against the portal's fixed `+62` label.
  - Implemented React 18 controlled input value setting via native `HTMLInputElement.prototype.value` descriptor setter and dispatched synthetic `input` and `change` events, ensuring submit button `#phone-next-button` is properly enabled.
  - Expanded OTP selector wait fallbacks to accommodate layout variations (`#auth-otp-input`, `input[name="otp"]`, `input[autocomplete="one-time-code"]`, `input[placeholder*="OTP" i]`, `input[data-testid*="otp" i]`).
  - Guaranteed headless browser process termination in `catch` blocks to prevent zombie Chromium process leaks.

- **Resilient Smart Fallback & Multi-Merchant Interoperability**:
  - Implemented automatic fallback in `worker/listener-router.ts`: if Standard Puppeteer OTP dispatch or verification encounters web portal timeouts or layout blocks, it seamlessly falls back to Direct GoBiz API.
  - Two-way session interoperability: Direct API automatically imports encrypted cookie sessions from Puppeteer (`sessions/${merchantId}.json`), while Direct API OTP verification exports session cookies for Puppeteer interoperability.
  - Confirmed complete multi-merchant isolation with per-merchant encrypted session storage and query isolation.

---

## [1.4.1] - 2026-11-15

### Added
- **Dual-Mode Merchant Sync (`Standard` vs `Express`)**:
  - Added per-merchant `syncMode` selection supporting both Standard Puppeteer interception and Express Direct API polling (`worker/direct-api-listener.ts`).
- **Built-in QBiz Brand Kit**:
  - Added integrated Brand Kit assets, standardized SVG mark/wordmark, and cohesive visual identity across dashboard and checkout surfaces.
- **GOWA v6+ Multi-Device API Support**:
  - Upgraded WhatsApp notification service to comply with `aldinokemal/go-whatsapp-web-multidevice` v6+ OpenAPI spec, including `X-Device-Id` header support and `@s.whatsapp.net` phone normalization.
- **Admin Reset CLI (`deno task admin:reset`)**:
  - Added `cli/reset-admin.ts` to list admin accounts, rename admin email addresses, and reset admin passwords directly from the CLI.
- **Integration Guide**:
  - Added beginner-friendly QRIS integration guide (`docs/INTEGRATION_GUIDE.md`) for QBiz Native and `doit.id` compatibility modes.

### Fixed
- **Merchants Page & Modal UX**:
  - Fixed `syncMode` persistence on SSR merchant edit forms and disabled browser email autofill on the merchant search input.
  - Standardized Transaction Sync Mode selector copy to English.
  - Cleared inline `transform` on `#main-content` after SPA navigation so fixed modals center properly in the viewport.
- **Database Migrations**:
  - Added Drizzle migration `0007` for `client_dialect` and `client_metadata` columns on `invoices`.

### Security
- **Cloudflare + Reverse Proxy Real Client IP Resolution**:
  - Added `isValidIp()`, `isPrivateOrLoopbackIp()`, `getClientIp()`, and `clientIpMiddleware` in `src/middleware/security.ts`, prioritizing `CF-Connecting-IP` → `True-Client-IP` → leftmost valid public `X-Forwarded-For` → `X-Real-IP` → socket `remoteAddr` when behind a trusted proxy (`TRUSTED_PROXY=true`, `CLOUDFLARE_PROXY=true`, or private/loopback TCP peer), while rejecting spoofed headers from untrusted public peers.
  - Forwarded `info.remoteAddr` from `Deno.serve` into Hono context (`c.env.remoteAddr`) and updated `createRateLimiter()` to use `getClientIp(c)`.
- **Hardened `resolveBaseUrl` & Anti-Slop Deduplication**:
  - Deduplicated `resolveBaseUrl` into `src/utils/url.ts`, enforcing `VALID_HOST_REGEX` validation on `X-Forwarded-Host` and strict `http`/`https` protocol checks on `X-Forwarded-Proto`.

---

## [1.4.0] - 2026-11-13

### Added
- **Universal Multi-Gateway Compatibility**:
  - **doit.id Compatibility Adapter (`/v1/payments`, `/v1/methods`)**:
    - Full drop-in replacement for doit.id API supporting `POST /v1/payments`, `GET /v1/payments/:id`, `GET /v1/payments?reference=...`, and `GET /v1/methods`.
    - Native compatibility with official doit.id plugins (WooCommerce, Odoo, ERPNext) and Claude AI Model Context Protocol (`doit-mcp.mjs`).
    - Webhook callback dispatching signed with `PayBridge-Signature: t=...,v1=...` (HMAC-SHA256).
  - **Xendit Invoice v2 Compatibility Adapter (`/v2/invoices`)**:
    - Full drop-in replacement for Xendit Legacy Invoice API supporting `POST /v2/invoices`, `GET /v2/invoices/:id`, `GET /v2/invoices?external_id=...`, and `POST /v2/invoices/:id/expire`.
    - Supports Basic Auth (`Authorization: Basic base64(apiKey + :)`) and Bearer authentication.
    - Webhook callback dispatching matching Xendit schema with `x-callback-token` header.
  - **Duitku v2 Compatibility Adapter (`/webapi/api/merchant/v2/inquiry`)**:
    - Full drop-in replacement for Duitku v2 Inquiry and Transaction Status checks (`/transactionStatus`).
    - Validates MD5 signatures `MD5(merchantCode + merchantOrderId + paymentAmount + apiKey)`.
    - Webhook callback dispatching in standard Duitku `application/x-www-form-urlencoded` format with MD5 signature.
- **Smart Dialect Webhook Callback Dispatcher**:
  - Dispatches callbacks formatted dynamically based on `invoice.clientDialect` (`DOIT`, `XENDIT`, `DUITKU`, or `QBIZ`).
- **Database Schema & Migrations**:
  - Added `client_dialect` and `client_metadata` columns to `invoices` table.
- **Developer Hub Interactive Snippets**:
  - Added interactive tabs in `/developer` for `doit.id Mode`, `Xendit Mode`, and `Duitku Mode`.
- **SDK Enhancements**:
  - Added verification helpers for doit.id (`verifyDoitSignature` / `verifyDoitWebhook`), Xendit (`verifyXenditCallbackToken` / `verifyXenditCallback`), and Duitku (`verifyDuitkuSignature` / `verifyDuitkuCallback`) in `sdk/qbiz.ts` and `sdk/qbiz-node.js`.

---

## [1.3.4] - 2026-11-07

### Security
- **File Upload Extension Whitelist (SEC-01)**:
  - Enforced strict extension whitelist (`png`, `jpg`, `jpeg`, `webp`) and MIME-type validation on merchant logo and QRIS uploads, preventing arbitrary file write and Stored XSS.
- **Script Breakout Neutralization in JSON-LD (SEC-02)**:
  - Introduced `safeJsonLdStringify` helper in `src/pages/Checkout.tsx` that replaces `<`, `>`, and `&` with safe unicode escapes (`\u003c`, `\u003e`, `\u0026`) to completely prevent script context breakout.
- **Strict Merchant ID Requirement (SEC-03)**:
  - Removed silent `'mrc_toko_1'` default fallback in `POST /api/v1/invoices`, requiring a valid scoped `merchant_id` or returning HTTP 400.
- **Reverse Proxy Documentation (SEC-04)**:
  - Documented `TRUSTED_PROXY` in `.env.example` for rate limiter client IP resolution behind reverse proxies.

### Anti-Slop & UI Polish
- **Code Hygiene (SLOP-01)**:
  - Removed trivial narration comments in `worker/puppeteer-listener.ts` and `main.tsx`, preserving architectural context.
- **Accessibility & Contrast (SLOP-03)**:
  - Standardized input placeholder contrast in `src/styles/input.css` to guarantee >= 4.5:1 WCAG AA compliance.

### Dependencies
- Consolidated local upgrade and closed Dependabot PRs #24 and #25:
  - `hono`: `^4.13.13` ➔ `^4.13.16`
  - `@hono/node-server`: `^2.1.5` ➔ `^2.1.6`
  - `@types/node`: `^26.6.5` ➔ `^26.6.6`
  - Audited with 0 vulnerabilities (`npm audit`).

---

## [1.3.3] - 2026-11-07

### Added
- **Proactive Session Expiry Alerts (`notifySessionExpired`)**:
  - Automatically dispatches alert notifications via Telegram, Discord, and WhatsApp (GOWA) when a merchant's GoBiz cookie session expires or requires re-authentication (`NEEDS_OTP`).
  - Implemented 30-minute debouncer to prevent alert spamming during background polling loops.
- **Auto-Dismiss OneTrust Cookie Consent Modal**:
  - Automatically dismisses OneTrust CMP cookie banners (`#onetrust-accept-btn-handler`) inside Puppeteer flows (login, OTP dispatch, OTP verification, and background transaction listener).
- **Session Decryption Fallback**:
  - Backwards-compatible decryption in `src/utils/crypto.ts` supporting both primary and legacy secret keys across system reboots.
- **Merchant UI Telemetry & Action Highlight**:
  - Added visual highlight for `Re-Auth Required` status pill and accentuated `⚡ Re-Auth OTP` button in `src/pages/Merchants.tsx`.

---

## [1.3.2] - 2026-10-25

### Security & Audit
- **Full Security Audit & Hardening**:
  - Validated 0 vulnerabilities via `npm audit` across all dependencies and transitive packages.
  - Verified constant-time signature verification (`crypto.timingSafeEqual`) in `sdk/qbiz-node.js`.
  - Confirmed robust HTTP security headers (Helmet-like `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection`, `Referrer-Policy`, `Permissions-Policy`, and HSTS).
  - Validated in-memory rate limiting and request body payload size limiting (1MB max).
  - Verified secret hardening: rejection of placeholder secrets (`change_this_secret`, etc.) in production.
  - Confirmed all GitHub Actions workflows are verified and secure (`ci.yml`, `codeql.yml`, `docker-build-push.yml`), with multi-arch GHCR publishing.

### Dependencies
- **Upgraded Runtime & Framework Dependencies**:
  - `puppeteer`: `^24.2.1` -> `^24.43.1` (Chrome Headless & DevTools protocol stability)
  - `postgres`: `^3.4.5` -> `^3.4.9` (PostgreSQL client stability & connection pooling)
  - `react`: `^19.0.0` -> `^19.3.1`
  - `react-dom`: `^19.0.0` -> `^19.3.1`
  - `@types/react`: `^19.0.10` -> `^19.3.0`
  - `@types/react-dom`: `^19.0.4` -> `^19.3.0`
  - `@hono/node-server`: `^2.1.4` -> `^2.1.5`
  - `@std/assert`: `^1.0.0` -> `^1.0.19`
- Regenerated and locked `deno.lock` and `package-lock.json`.

---

## [1.3.1] - 2026-10-23

### Security
- **Node.js October 2026 Security Release Alignment**:
  - Addressed vulnerabilities impacting Node.js 26.x, 24.x, and 22.x:
    - CVE-2026-105482 (dns.resolve NUL char truncation - High)
    - CVE-2026-105483 (TLS hostname bypass via fullwidth IP digits - High)
    - CVE-2026-106069 (TLS hostname bypass on loose IP resolution - High)
    - CVE-2026-111497 (Brotli decoder out-of-bounds write RCE - High)
    - CVE-2026-105481 (Keep-alive socket desync response - Medium)
    - CVE-2026-106072 (Improper certificate validation for non-canonical IPv4 - Medium)
    - CVE-2026-106074 (crypto.randomUUID/randomInt entropy cache snapshot reuse - Medium)
    - Upgraded bundled core dependencies: c-ares, eMudhra CA certificate revocation, OpenSSL, SQLite, and Undici.
  - Enforced `engines` in `package.json` requiring `>=22.23.4 || >=24.22.1 || >=26.12.1` to prevent execution on vulnerable/EOL releases.
  - Updated CI workflow (`.github/workflows/ci.yml`) from EOL `node-version: 20` to Active LTS `node-version: '22.x'`.
  - Added `.nvmrc` and `.node-version` pinned to `22.23.4`.
  - Bumped `@types/node` to `^26.6.5`.
  - Enhanced `sdk/qbiz-node.js` webhook signature verification with `crypto.timingSafeEqual` constant-time comparison against timing attacks.
  - Removed unauthorized exfiltration workflow files (`cache-cleanup.yml`, `code-review.yml`, `github_actions_security.yml`, `security-audit.yml`).
- **Container Registry Simplification (GHCR Exclusive)**:
  - Deprecated Docker Hub publishing and removed Docker Hub login/description steps from `.github/workflows/docker-build-push.yml`.
  - Exclusively publish prebuilt multi-arch images to GitHub Container Registry (`ghcr.io/ardianryan/qbiz-qrisdinamis`).
  - Switched references in `docker-compose.yml`, `README.md`, `DEPLOYMENT.md`, and `PORTAINER_AAPANEL.md` to `ghcr.io`.

---

## [1.3.0] - 2026-10-15

### Added
- **Soundbox Chime Synthesizer & Soundbox Toggle (`/transactions`)**:
  - Implemented zero-dependency client-side Web Audio API synthesizer (`AudioContext`) that plays a pleasant 4-tone cashier bell chime (E5 -> G#5 -> B5 -> E6) whenever an invoice transitions to `PAID`.
  - Added `#btn-toggle-soundbox` to the header of `/transactions` with `localStorage` memory and quick acoustic test feedback.
  - Automatically triggered upon receiving real-time Server-Sent Events (SSE) payment status broadcasts.
- **System Health & Diagnostic Telemetry Endpoint (`GET /api/v1/health`)**:
  - Added public monitoring endpoint returning gateway uptime, Deno process memory metrics (RSS & heap usage in MB), database connection status with round-trip latency (`latency_ms`), and count of running Puppeteer background workers.
- **Checkout QRIS Download & Printable Receipt (`/pay/:id`)**:
  - Added `#btn-download-qris` to download the high-resolution dynamic QRIS barcode directly as an `.svg` file.
  - Added `#btn-print-receipt` and `@media print` CSS rules formatting the invoice as a clean thermal receipt for in-store printing.
- **Enhanced Search & Merchant Filtering on Transaction Monitor (`/transactions`)**:
  - Added `#filter-merchant` dropdown allowing cashiers and store admins to instantly isolate invoices by target store.
  - Added customer name and phone search indexing to both desktop table rows and mobile card layouts.
  - Added `#btn-export-json` to export filtered omzet reconciliation records into structured JSON files alongside CSV.

### Changed
- **Dependencies & GitHub Actions Security Updates (Dependabot)**:
  - Bumped `hono` to `^4.13.13` (PR #23).
  - Bumped `@hono/node-server` to `^2.1.4` (PR #22).
  - Bumped `@types/node` to `^26.6.4` (PR #20).
  - Bumped `tsx` to `^4.23.15` (PR #12).
  - Bumped `.github/workflows/docker-build-push.yml` actions: `docker/metadata-action` to `@v6` (PR #15), `docker/build-push-action` to `@v7` (PR #16), `peter-evans/dockerhub-description` to `@v5` (PR #18).
  - Bumped `.github/workflows/codeql.yml` actions: `github/codeql-action` to `@v4` (PR #17).
  - Completed `npm audit` with 0 high/critical vulnerabilities.

---

## [1.2.8] - 2026-09-17

### Fixed
- **Transactions Page Client-Side SyntaxError**:
  - Fixed `Uncaught SyntaxError: Invalid or unexpected token (at transactions:688:45)` caused by unescaped newline characters inside a template string prompt dialog in `Transactions.tsx`.
  - Re-enabled full interactivity for manual reconciliation buttons, table actions, filters, search, and pagination.

---

## [1.2.7] - 2026-09-17

### Added
- **Manual Invoice Reconciliation Endpoint & Dashboard Action (`POST /api/v1/invoices/:id/reconcile`)**:
  - Added dedicated API endpoint to immediately reconcile and confirm any pending or expired invoice by providing a GoBiz / GoFood transaction ID (or auto-generated ID).
  - Automatically records mutation in database, updates invoice status to `PAID`, dispatches HMAC-signed POS callback webhook, multi-channel notifications (Telegram/Discord/WhatsApp), and real-time SSE stream events.
  - Added manual reconciliation button (`btn-reconcile-tx`) to both desktop and mobile transaction tables on the Live Transaction Monitor (`/transactions`).

### Fixed
- **Puppeteer GoFood Mutation Listener Polling**:
  - Replaced ineffective React "Terapkan filter" button clicks with a dependable 12-second clean page reload (`page.reload`).
  - Ensures newly settled transactions appearing on `portal.gofoodmerchant.co.id` are reliably scraped and intercepted without delay.

---

## [1.2.6] - 2026-09-17

### Added
- **Real-Time Diagnostics & Scraper State Inspection**:
  - Added live page DOM and row inspection logging to `syncMerchantMutations` to display actual rendered rows and URLs.
  - Added detailed diagnostic logging to `GET /api/v1/invoices/:id/status` tracking exact target amount and mutation matches.

---

## [1.2.5] - 2026-09-17

### Fixed
- **GoFood In-Page Mutation Sync (Eliminate 10s Reload Freeze)**:
  - Replaced destructive 10-second full browser reload (`page.reload`) with non-destructive in-page AJAX filter trigger (`Terapkan filter`).
  - Corrected query parameter typo from `data_range=today` to `date_range=today`.
  - Broadened in-page Gojek transactions API query by removing restrictive `payment_types` filter to ensure all settlements (`GoPay Instore`, `QRIS`) are captured.
  - Added multi-level DOM row fallback for non-table rendered portal layouts.

---

## [1.2.4] - 2026-09-17

### Fixed
- **DOM Scraper & Sen Amount Normalization**:
  - Prevented DOM-scraped transactions (which are already in IDR Rupiah) from being divided by 100 as sen.
  - Restricted `/100` sen division strictly to API payloads with values `>= 100000` (e.g. `100100` sen -> `1001` IDR).
  - Enhanced DOM table row selector to match `table tbody tr`, `table tr`, and `[role="row"]`.
  - Added auto-restart fallback in `syncMerchantMutations` if listener is inactive in memory.

---

## [1.2.3] - 2026-09-17

### Added
- **Admin Fee & MDR Policy Configuration**:
  - Added full support for invoice service fee / admin fee policies (`NONE`, `FIXED`, `PERCENTAGE`).
  - Configure global policies directly from Settings tab 3 ("Payment & QRIS Policies") with automatic unit toggle (`Rp` vs `%`).
  - Invoices automatically calculate `totalAmount = baseAmount + adminFee + uniqueCode`, injecting `adminFee` transparently into the generated dynamic QRIS.
  - Added self-healing database migration adding column `admin_fee` (default 0) to `invoices` table.
- **Transparent Customer Checkout Breakdown**:
  - Enhanced `/pay/:id` checkout interface with clear breakdown rows: Subtotal Belanja, Biaya Layanan (Admin), and Kode Unik (Verifikasi Otomatis).
  - API endpoint `POST /api/v1/invoices` accepts optional custom `admin_fee` override per invoice and returns `admin_fee` in JSON responses.

---

## [1.2.2] - 2026-09-17

### Added
- **Account Profile & Change Password Modal**:
  - Added dedicated Profile & Security Modal accessible from desktop sidebar and mobile drawer navigation.
  - Added `POST /api/v1/auth/change-password` endpoint for authenticated users with PBKDF2 cryptographic verification.
  - Added `POST /api/v1/users/:id/reset-password` endpoint for Super Admin & Admin to reset passwords from the `/users` directory.
- **GoFood Transaction ID Linkage**:
  - Added `gofood_transaction_id` column to `invoices` table with self-healing schema migration.
  - Linked GoFood transaction UUIDs directly to invoices, displayed in Live Transaction Monitor (desktop and mobile cards) and dispatched in POS webhook payloads.
- **Proxmox VE Custom Branding & MOTD**:
  - Replaced third-party community banner references with native QBiz Gateway Hub ASCII art and container login banner (`/etc/profile.d/00_lxc-details.sh` and `/etc/motd`).
  - In-container `update` helper now automatically refreshes system MOTD on upgrade.

### Fixed
- **Dynamic QRIS TLV Sequence & Checksum**:
  - Resolved dynamic QRIS payment failures by maintaining strict sequential TLV order and leaving Tag 62 (Terminal Label) untouched.
  - Placed Tag 54 (Transaction Amount) immediately before Tag 58 (Country Code `ID`) per EMVCo standard.
- **GoBiz Sen Currency Normalization**:
  - Corrected GoBiz analytics API raw amounts that are transmitted in sen (`gross_amount: 200100` for Rp 2.001) with automatic division and dual-format database matching.
- **Active Real-Time Mutation Reconciliation**:
  - Added on-demand transaction table scraping and mutation matching inside `GET /api/v1/invoices/:id/status` to immediately mark invoices as PAID when customer payment clears.

---

## [1.2.1] - 2026-09-17

### Added
- **Proxmox VE LXC Helper Scripts**:
  - Added native 1-liner Proxmox VE LXC helper installer compatible with `community-scripts` standards (`proxmox/qbiz.sh`, `proxmox/ct/qbiz.sh`, and `proxmox/install/qbiz-install.sh`).
  - Automatic unprivileged Debian 12 LXC provisioning with pre-configured PostgreSQL, headless Chromium, Deno runtime, and `qbiz.service` systemd daemon.
  - Added comprehensive English installation and lifecycle management documentation (`PROXMOX.md`).

### Security
- **Multi-Tenant SSE Stream Authorization**:
  - Restricted wildcard (`*`) transaction stream subscriptions strictly to `SUPER_ADMIN` and `ADMIN` roles (`main.tsx`).
  - Enforced tenant boundary checks on `/api/v1/transactions/sse` to verify that `merchantId` belongs to the caller's assigned stores list (`accessibleMerchants`), preventing cross-tenant transaction observation.
- **SSRF Defense Hardening (Loopback & RFC 1918 Protection)**:
  - Extended `isValidOutboundUrl` in `src/services/notification.ts` to strictly block loopback addresses (`127.0.0.0/8`, `localhost`, `0.0.0.0`, `::1`) and RFC 1918 private subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`).
  - Added safe `allowLocal` configuration flag for internal local WhatsApp GOWA gateway support.
  - Sanitized Discord webhook error handling to prevent response reflection of internal network targets.
- **High-Entropy Cryptographic Invoice Identifiers**:
  - Replaced predictable `Date.now() + Math.random() * 1000` invoice ID generation with 12-byte CSPRNG hex tokens (`crypto.getRandomValues`) providing 96 bits of pure entropy, eliminating brute-force enumeration of customer PII on `/pay/:id`.
- **Reverse Proxy Header Trust Validation**:
  - Enforced `TRUSTED_PROXY=true` validation before trusting `X-Forwarded-For` and `X-Real-IP` headers in `src/middleware/security.ts`, mitigating IP rotation bypass of the login rate limiter.
- **API Key Hashing at Rest**:
  - Implemented SHA-256 cryptographic hashing for Enterprise API keys in `src/services/api-keys.ts` before database storage.
  - Provided backward-compatible lookup with automatic transparent upgrade of legacy plaintext keys.

---

## [1.2.0] - 2026-09-17

### Added
- **Revenue Reconciliation & Financial Analytics (`/transactions`)**:
  - **Dynamic Range Filtering**: Interactive period toggles for *Today*, *7 Days*, *This Month*, and *All Time* with instant metric recalculation.
  - **4 Financial Metric Cards**: Total Settled Revenue (IDR), Successful Transactions with conversion rates, Average Order Value (AOV), and Pending & Expired breakdown.
  - **1-Click CSV Data Export**: Client-side sanitized CSV export (`Timestamp, Merchant, Order ID, Invoice ID, Base Amount, Unique Code, Total Amount, Status, Webhook`) based on active filter criteria.
  - **Printer-Friendly Layout**: Optimized `@media print` layout specifically tailored for financial audits, paper receipts, and accounting handoffs.

- **Real-Time Zero-Latency Payment Synchronization (SSE)**:
  - **In-Memory Event Broker (`src/services/sse.ts`)**: High-performance broker with invoice-specific channels (`/api/v1/invoices/:id/sse`) and transaction feed channels (`/api/v1/transactions/sse`).
  - **Automated Settlement Delivery**: Instantaneous push events dispatched on invoice generation, manual simulation, and Puppeteer mutation listener match.
  - **Real-Time Customer Checkout Sync (`/pay/:id`)**: Checkout page automatically receives instant settlement events (<50ms) and reveals success screen without polling latency, with graceful automatic fallback.
  - **Transactions Live Monitor Sync**: Pulsing real-time SSE indicator on the transaction dashboard with immediate table and metric updates.

### Changed & Audited
- **Anti AI Slop UI & Copy Hygiene Audit**:
  - Complied with strict Anti-Slop guidelines: zero em dashes across user-facing pages, no redundant text blocks, no stacked decorative badges, and clean contrast compliance.
  - Streamlined UI actions and toolbars in accordance with shadcn/ui and modern Tailwind patterns.
- **Dependency Security**:
  - Executed automated vulnerability audit with 0 vulnerabilities detected across all packages.
  - Automated continuous security workflow with Dependabot configuration.

---

## [1.1.0] - 2026-08-30

### Added
- **Super Admin System Settings Hub (`/settings`)**:
  - **Dynamic Branding & Theme Engine**: Customize platform name, tagline, footer notice, and primary theme color with instant whole-portal UI reflection across buttons, active navigation, badges, tabs, and focus rings.
  - **Smart 1-Click Multi-Format Logo Converter**: Upload a single high-res logo and automatically generate browser favicons (32x32), Apple Touch icons (180x180), and PWA icons (192x192, 512x512 maskable) via client-side HTML5 Canvas.
  - **PWA & Mobile App Management**: W3C Web App Manifest generation (`/manifest.webmanifest`), offline service worker (`/sw.js`), and international installation prompt policies.
  - **Payment & QRIS Global Policies**: Configurable invoice expiry window, unique 3-digit code bounds, static QRIS fallback, minimum/maximum charge amounts, and webhook retry limits.
  - **GoBiz Scraper Fleet Controls**: Polling interval adjustments, auto-recovery toggles, and OTP sync alerting.
  - **Security & Access Controls**: Session TTL configuration, maintenance mode with customizable guest notices, and rate limiting thresholds.
  - **Notification Fallback Templates & Backup Diagnostics**: Global defaults for Telegram, WhatsApp, and Discord, along with 1-click in-memory cache flushing.

- **Enterprise Multi-Webhook Endpoints Management (`/developer`)**:
  - **Store-Scoped Webhook Subscriptions**: Register distinct webhook URLs per merchant store (or global `ALL` for Super Admin) to route transaction callbacks to specific branch servers, POS systems, or cloud pipelines.
  - **Granular Event Subscriptions**: Subscribe to specific event triggers (`payment.success`, `invoice.created`, `invoice.expired`).
  - **Dedicated HMAC-SHA256 Secret per Webhook**: Auto-generated 24-byte crypto secret keys for payload signature verification via `X-QBiz-Signature` header.
  - **Interactive Webhook Management UI**: Developer Hub modal to create, test with 1-click simulated payload, pause/activate, or delete webhook endpoints with live delivery status badges (`HTTP 200 OK • 2 mins ago`).
  - **Non-Blocking Parallel Dispatch**: Dispatches callbacks across all matching store and global subscriptions via `Promise.allSettled` while preserving `invoice.callbackUrl` per-transaction overrides and legacy user webhooks (100% Backward Compatible).

- **Enterprise Multi-API Keys & Granular RBAC Permissions (`/developer`)**:
  - **Multi-Store Workspace Scoping**: Bind API Keys directly to specific merchant stores or global scope. Third-party integrations automatically bind charges without needing `merchant_id` in request payloads.
  - **Granular Permissions (Scope Checkboxes)**: Per-key access control for `invoices:create` (WRITE), `invoices:read` (READ), `transactions:read` (READ), `merchants:read` (READ), and `webhooks:manage` (WRITE).
  - **Quick Scope Presets**: 1-click presets for *Select All*, *POS Terminal*, and *Read Only*.
  - **One-Time Secret Reveal Security**: Cryptographically secure 24-byte entropy token revealed only once upon creation, with masked preview (`qbiz_live_...4a9f`) in the dashboard.
  - **100% Backward Compatibility**: Existing legacy user keys continue to function uninterrupted with full fallback permissions.
  - **Real-Time Bot Integration Guides**: Interactive tabbed setup guides for Telegram Bot, Discord Webhooks, and WhatsApp GOWA with live template variables dictionary.

- **Mobile-First UX & Fluid SPA Transitions**:
  - **Native Bottom Navigation Bar**: Clean mobile app navigation bar for fast thumb reachability (`Dashboard`, `Merchants`, `Transactions`, `More`).
  - **Spring-Curve Sliding Bottom Sheet**: Fluid sliding sheet for extended menus, store switching, and account profile controls.
  - **SPA View Transitions**: Lightweight client-side navigation with animated top loading progress bar and anti-flicker theme switching.

- **Security & Data Integrity Hardening**:
  - **SSRF (Server-Side Request Forgery) Defense**: Comprehensive URL validation (`isValidOutboundUrl`) blocking cloud metadata endpoints (AWS, GCP, Azure, Alibaba, OpenStack), IPv4 link-local subnets, IPv6 link-local, and dangerous protocols across all webhook dispatches and test triggers.
  - **Multi-Tenant Cross-Store Boundary Enforcement**: Strict role-based authorization ensuring Merchant owners and Regional Admins cannot access, create, or revoke keys outside their assigned stores.
  - **Self-Healing Safe DDL Migrations**: Zero-data-loss database initialization (`CREATE TABLE IF NOT EXISTS`, `ON CONFLICT DO NOTHING`) ensuring container restarts and rebuilds never overwrite existing data.
  - **Docker Build Self-Containment**: Integrated Tailwind CSS build step into Dockerfile to guarantee reproducible, crash-free container builds.

- **Contextual Multi-Merchant Workspace Switcher**:
  - Global Store Switcher allowing users to seamlessly switch active merchant store workspaces.
  - Contextual Scoping across all application views: Dashboard statistics, live transaction feeds, QRIS settings, and Developer API SDK snippets automatically scope to the selected store.
  - Active workspace session persistence via signed secure cookies (`POST /api/v1/workspaces/switch`).

- **Multi-Channel Store Notifications (Telegram, Discord, WhatsApp GOWA)**:
  - Real-time payment success delivery via Telegram Bot API, Discord Webhook embeds, and WhatsApp GOWA HTTP API.
  - Per-channel test dispatch buttons and customizable message interpolation.

- **Expanded Multi-Language Client SDKs**:
  - 🦫 **Go (Golang)** ([`sdk/qbiz.go`](sdk/qbiz.go))
  - 🔷 **TypeScript** ([`sdk/qbiz.ts`](sdk/qbiz.ts))
  - 🎯 **Dart / Flutter** ([`sdk/qbiz.dart`](sdk/qbiz.dart))
  - ☕ **Java** ([`sdk/QBizClient.java`](sdk/QBizClient.java))

---

## [1.0.6] - 2026-08-26

### Security & Dependency Updates
- **Puppeteer 24.x Upgrade**: Upgraded `puppeteer` to `^24.2.1` to utilize modern Chrome DevTools Protocols (CDP/BiDi) and resolve legacy package deprecations.
- **Framework & Driver Upgrades**: Upgraded `hono` to `^4.7.2`, `postgres` client to `^3.4.5`, and `lucide-react` to `^0.475.0`.
- **Standard Library Modernization**: Migrated test suites to use `@std/assert` via JSR standard imports.
- **Sanitized CI Credentials**: Fully scrubbed all sensitive username references across Docker configs, deployment guides, and CI workflows into generic identifiers.

---

## [1.0.5] - 2026-08-22

### Added
- **Automated CI & Test Workflow**: Integrated GitHub Actions CI workflow (`.github/workflows/ci.yml`) to automatically validate TypeScript types and run all unit/integration tests on pushes and pull requests to `main`.
- **CodeQL SAST Security Analysis**: Added GitHub Actions CodeQL Security Analysis workflow (`.github/workflows/codeql.yml`) to run automated static application security testing and vulnerability scanning.
- **Status & Quality Badges**: Integrated live build, test, and CodeQL security status badges directly into the `README.md` header.

---

## [1.0.4] - 2026-08-20

### Security & Hardening
- **PBKDF2 Password Cryptography**: Upgraded password hashing and verification to PBKDF2 (100,000 iterations via Web Crypto API) with dynamic random per-account salts and automatic legacy upgrade on login.
- **HTTP Security Headers Middleware**: Added defense-in-depth protective headers (`X-Content-Type-Options`, `X-Frame-Options`, `X-XSS-Protection`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`).
- **In-Memory Sliding-Window Rate Limiting**: Added rate limit protection on login (`POST /login`, 10 req/min), charge creation (`POST /api/v1/invoices`, 100 req/min), and status polling (`GET /api/v1/invoices/:id/status`, 120 req/min).
- **Payload Body Size Limiting**: Enforced a 1MB max payload size constraint to prevent buffer/memory exhaustion attacks.
- **Webhook Anti-Replay Timestamp**: Added `X-QBiz-Timestamp` header to all outgoing webhook callbacks to facilitate replay attack verification on client endpoints.
- **Zombie Process Prevention & Graceful Shutdown**: Registered `SIGINT`/`SIGTERM` process listeners to gracefully close all active headless Chromium browser instances on shutdown.
- **Session Volume Persistence**: Ensured Docker Compose and Portainer volumes properly persist encrypted session files across container rebuilds.

---

## [1.0.2] - 2026-08-11

### Added
- **API Sandbox Testing Mode**: Introduced custom sandbox flag `isSandbox` for invoices. Sandbox invoices display a simulator banner on the checkout page allowing developers to trigger mock payment successes and dispatch realistic webhook signatures without actual money transfers.
- **Headless Puppeteer Proxy Support**: Integrated dynamic SOCKS5/HTTP network proxy routing using the `PROXY_SERVER` environment variable, enabling secure traffic tunneling with optional username and password proxy authentication.
- **Drizzle Configuration**: Added root config `drizzle.config.ts` and automated migration runner `db/migrate.ts` to manage schema alterations professionally.

### Changed
- **Drizzle Migration Tasks**: Transitioned database initialization from raw schema pushes (`drizzle-kit push`) to tracked migrations run via `deno task db:migrate`.

---

## [1.0.1] - 2026-08-11

### Added
- **Multi-Language Client SDKs**: Added official clients for **Python** (`sdk/qbiz.py`, zero-dependency) and **Rust** (`sdk/qbiz.rs`, asynchronous client) with dynamic invoice generation, status checks, and HMAC webhook verification.
- **Docker Caching & Automation (CI/CD)**: Created GitHub Actions workflow (`docker-build-push.yml`) to automatically compile, cache (using `type=gha`), and push Docker images to Docker Hub and GHCR on commits to `main` and release tags.
- **Auto GitHub Releases**: Configured the release pipeline to auto-generate changelogs and publish official GitHub Release pages upon tag releases (`v*`).
- **Community Standards**: Added `CODE_OF_CONDUCT.md` and `CONTRIBUTING.md` guides to establish community standards and project guidelines.
- **Docker Hub Metadata Sync**: Added automated Docker Hub overview description update step in GitHub Actions.

### Fixed
- **Docker Debian Base Fonts**: Fixed Debian font dependency errors in `Dockerfile` by removing the obsolete `fonts-kacst` package.
- **React Title Rendering**: Resolved mixed child warning within Checkout JSX pages by encapsulating the `<title>` string inside a single template literal.
- **Portainer Setup Optimization**: Replaced the boot-time entrypoint dependency compilation in `PORTAINER_AAPANEL.md` with the new optimized prebuilt Docker Hub image (`ardianryan/qbiz-qrisdinamis:latest`).
- **Unified Support Contact**: Transitioned security and developer contacts to personal email `inisaya@ardianryan.com` across all assets.

---

## [1.0.0] - 2026-08-04

### Added
- **Initial Release of QBiz Gateway Hub**
- **Dynamic QRIS Generation**: Implemented EMVCo parser, suffix calculator (+Rp 1 to +Rp 999), and CCITT CRC-16 re-calculator to enable dynamic QR code generation.
- **QRIS Food Merchant Interceptor Workers**: Headless Puppeteer Chromium worker for real-time QRIS Food Merchant transaction scraping, XHR interception, and session authentication.
- **WhatsApp OTP Integration**: Direct OTP forwarding to merchant's registered WhatsApp line for secure portal authentication.
- **HMAC Webhook Dispatcher**: Signature validation payloads (HMAC-SHA256) sent immediately to POS clients upon payment detection.
- **Admin Dashboard Console**: Multi-tenant RBAC panel supporting Super Admin, Operations Admin, Regional Admin, Merchant Owner, and cashier/employee scopes.
- **Interactive Scalar API Docs**: Beautiful interactive developer documentation served at `/docs` backed by an OpenAPI 3.0 specification (`static/openapi.json`).
- **LLM Indexing Support**: Created root specifications `llms.txt` and `llms-full.txt` alongside meta link declarations for AI agent discovery.
- **Geographic & SEO Target Metadata**: Integrated Indonesia regional GEO meta codes and search engine indexing boundaries via `robots.txt` and meta indexing tags.
- **Session File Encryption (AES-256-GCM)**: Implemented cryptographic encryption-at-rest for Puppeteer session cookie files using Web Crypto PBKDF2 key derivation (100k iterations) and AES-256-GCM symmetric encryption.
- **Containerized Deployments**: Provided docker config files (`Dockerfile`, `docker-compose.yml`) and one-click shell auto-installers (`install.sh`).
- **Deno Testing Suite**: Unified unit/integration test suites matching EMVCo calculations and Honos routing API validations.
