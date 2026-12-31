import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { serveStatic } from 'hono/deno';
import { setSignedCookie, deleteCookie, getSignedCookie } from 'hono/cookie';
import { sseBroker } from './src/services/sse.ts';
import { renderer } from './src/renderer.tsx';
import { LoginPage } from './src/pages/Login.tsx';
import { MerchantsPage } from './src/pages/Merchants.tsx';
import { TransactionsPage } from './src/pages/Transactions.tsx';
import { DeveloperPage } from './src/pages/Developer.tsx';
import { UsersPage } from './src/pages/Users.tsx';
import { CheckoutPage } from './src/pages/Checkout.tsx';
import { DashboardPage } from './src/pages/Dashboard.tsx';
import { SettingsPage } from './src/pages/Settings.tsx';
import QRCode from 'npm:qrcode';
import { renderToString } from 'react-dom/server';
import { db } from './db/db.ts';
import { merchants, invoices, mutations, users, regionalAdminMerchants, merchantNotifications, systemSettings, apiKeys, webhooks } from './db/schema.ts';
import { eq, desc, inArray, and, or, sql } from 'drizzle-orm';
import { triggerGoBizOTP, verifyGoBizOTP, startMerchantListener, stopMerchantListener, syncMerchantMutations, dispatchWebhook, closeAllListeners } from './worker/listener-router.ts';
import { activeListeners } from './worker/puppeteer-listener.ts';
import { activeDirectListeners } from './worker/direct-api-listener.ts';
import { authMiddleware, requireRole, hashPassword, verifyPassword, COOKIE_SECRET, UserSession, MerchantContext } from './src/middleware/auth.ts';
import { securityHeadersMiddleware, clientIpMiddleware, createRateLimiter, bodySizeLimiter } from './src/middleware/security.ts';
import { resolveBaseUrl } from './src/utils/url.ts';
import { generateDynamicQRIS, decodeQRISFromImage, DEFAULT_MOCK_STATIC_QRIS, inspectQRISPayload } from './src/utils/qris.ts';
import { dispatchMerchantNotifications, testChannelNotification, DEFAULT_TEMPLATES, isValidOutboundUrl } from './src/services/notification.ts';
import { getSystemSettings, updateSystemSettings, invalidateSettingsCache, SystemSettingsConfig } from './src/services/settings.ts';
import { createApiKey, listApiKeys, revokeApiKey, deleteApiKey, verifyApiKeyAndScope, hashApiKey, AVAILABLE_SCOPES, ApiKeyRecord } from './src/services/api-keys.ts';
import { createWebhookEndpoint, listWebhookEndpoints, deleteWebhookEndpoint, toggleWebhookStatus, testWebhookEndpoint, AVAILABLE_WEBHOOK_EVENTS, WebhookEndpoint, dispatchWebhooksForInvoice } from './src/services/webhooks.ts';
import { migrate } from 'npm:drizzle-orm/postgres-js/migrator';
import { doitAdapter } from './src/adapters/doit.ts';
import { xenditAdapter } from './src/adapters/xendit.ts';
import { duitkuAdapter } from './src/adapters/duitku.ts';
import { ErrorPage } from './src/pages/ErrorPage.tsx';

function wantsJson(c: any): boolean {
  const path = c.req.path || '';
  if (
    path.startsWith('/api/') ||
    path.startsWith('/v1/') ||
    path.startsWith('/v2/') ||
    path.startsWith('/webapi/')
  ) {
    return true;
  }
  const accept = (c.req.header('accept') || '').toLowerCase();
  return accept.includes('application/json') && !accept.includes('text/html');
}

export const app = new Hono();

// Universal Multi-Gateway Compatibility Adapters (doit.id, Xendit, Duitku)
app.route('/', doitAdapter);
app.route('/', xenditAdapter);
app.route('/', duitkuAdapter);

export { resolveBaseUrl };

// =========================================================================
// AUTO-MIGRATIONS & DEFAULT DATA SEEDING (Run on startup)
// =========================================================================
async function runAutoMigrations() {
  try {
    console.log('[Boot] Checking database schema migrations...');
    await migrate(db, { migrationsFolder: './db/migrations' });
    console.log('[Boot] Database schema is up to date.');
  } catch (err: any) {
    console.warn('[Boot] Auto-migration notice:', err.message);
  }

  try {
    // Safe self-healing DDL checks (ensures tables always exist without dropping or overwriting data)
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "system_settings" (
        "key" text PRIMARY KEY NOT NULL,
        "value" text NOT NULL,
        "updated_at" timestamp with time zone DEFAULT now() NOT NULL
      );
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "api_keys" (
        "id" text PRIMARY KEY NOT NULL,
        "name" text NOT NULL,
        "key" text NOT NULL UNIQUE,
        "key_prefix" text NOT NULL,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "merchant_id" text REFERENCES "merchants"("id") ON DELETE CASCADE,
        "scopes" text NOT NULL,
        "status" text DEFAULT 'ACTIVE' NOT NULL,
        "last_used_at" timestamp with time zone,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
      );
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "webhooks" (
        "id" text PRIMARY KEY NOT NULL,
        "name" text NOT NULL,
        "url" text NOT NULL,
        "secret" text NOT NULL,
        "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "merchant_id" text REFERENCES "merchants"("id") ON DELETE CASCADE,
        "events" text NOT NULL,
        "status" text DEFAULT 'ACTIVE' NOT NULL,
        "last_triggered_at" timestamp with time zone,
        "last_status_code" integer,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
      );
    `);

    // Ensure gofood_transaction_id exists on invoices table
    await db.execute(sql`
      ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "gofood_transaction_id" text;
    `);

    // Ensure admin_fee exists on invoices table
    await db.execute(sql`
      ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "admin_fee" integer DEFAULT 0;
    `);

    // Ensure sync_mode exists on merchants table
    await db.execute(sql`
      ALTER TABLE "merchants" ADD COLUMN IF NOT EXISTS "sync_mode" text DEFAULT 'STANDARD' NOT NULL;
    `);

    // Ensure qris_mode exists on merchants table
    await db.execute(sql`
      ALTER TABLE "merchants" ADD COLUMN IF NOT EXISTS "qris_mode" text DEFAULT 'DYNAMIC' NOT NULL;
    `);
  } catch (err: any) {
    console.warn('[Boot] Self-healing DDL notice:', err.message);
  }
}

async function seedDefaultUsers() {
  try {
    const userList = await db.select().from(users);
    if (userList.length === 0) {
      console.log('[Seed] Seeding default RBAC users into database...');
      
      const seedUsers = [
        {
          id: 'usr_superadmin',
          name: 'Adrian Ryan (SA)',
          email: 'superadmin@qbiz.com',
          password: await hashPassword('SuperQBiz2026'),
          role: 'SUPER_ADMIN' as const,
          merchantId: null,
          apiKey: 'qbiz_api_key_live_2026_w8a2b3d9x7c',
          webhookUrl: 'https://webhook.site/df038cb2-2c6e-4ad3-9ef4-8c813a3028d0',
          webhookSecret: 'my_secret_signing_hmac_key_2026'
        },
        {
          id: 'usr_admin',
          name: 'QBiz Admin Operations',
          email: 'admin@qbiz.com',
          password: await hashPassword('AdminQBiz2026'),
          role: 'ADMIN' as const,
          merchantId: null,
          apiKey: 'qbiz_api_key_live_2026_admin',
          webhookUrl: null,
          webhookSecret: null
        },
        {
          id: 'usr_regional',
          name: 'Budi Regional Manager',
          email: 'regional@qbiz.com',
          password: await hashPassword('RegionalQBiz2026'),
          role: 'REGIONAL_ADMIN' as const,
          merchantId: null,
          apiKey: 'qbiz_api_key_live_2026_regional',
          webhookUrl: null,
          webhookSecret: null
        },
        {
          id: 'usr_merchant',
          name: 'Toko Mojokerto Owner',
          email: 'merchant@qbiz.com',
          password: await hashPassword('MerchantQBiz2026'),
          role: 'MERCHANT' as const,
          merchantId: 'mrc_toko_1', // Associated with mock merchant
          apiKey: 'qbiz_api_key_live_2026_merchant',
          webhookUrl: null,
          webhookSecret: null
        },
        {
          id: 'usr_karyawan',
          name: 'Siti Kasir Toko',
          email: 'karyawan@qbiz.com',
          password: await hashPassword('EmployeeQBiz2026'),
          role: 'MERCHANT_EMPLOYEE' as const,
          merchantId: 'mrc_toko_1',
          apiKey: 'qbiz_api_key_live_2026_karyawan',
          webhookUrl: null,
          webhookSecret: null
        }
      ];

      // Add a mock merchant to anchor seed associations if merchants empty
      const mrcList = await db.select().from(merchants);
      if (mrcList.length === 0) {
        await db.insert(merchants).values({
          id: 'mrc_toko_1',
          name: 'Warung Kopi Mojokerto',
          phoneNumber: '081234567890',
          qrisImageUrl: 'https://picsum.photos/seed/qris1/300/300',
          sessionFilePath: 'sessions/mrc_toko_1.json',
          status: 'ACTIVE'
        });
        
        await db.insert(merchants).values({
          id: 'mrc_toko_2',
          name: 'Resto Ayam Bakar Cobek',
          phoneNumber: '089988776655',
          qrisImageUrl: 'https://picsum.photos/seed/qris2/300/300',
          sessionFilePath: 'sessions/mrc_toko_2.json',
          status: 'NEEDS_OTP'
        });
      }

      for (const u of seedUsers) {
        await db.insert(users).values(u);
      }

      // Link Regional Admin to mrc_toko_1 and mrc_toko_2
      await db.insert(regionalAdminMerchants).values([
        { userId: 'usr_regional', merchantId: 'mrc_toko_1' },
        { userId: 'usr_regional', merchantId: 'mrc_toko_2' }
      ]);

      console.log('[Seed] Seeding completed successfully.');
    }
  } catch (err: any) {
    console.warn('[Seed] Seeding skipped (or database connection not ready):', err.message);
  }
}

// Auto-start active merchant listeners on application boot
async function bootActiveListeners() {
  try {
    const activeMerchants = await db.select().from(merchants).where(
      or(
        eq(merchants.status, 'ACTIVE'),
        eq(merchants.status, 'DISCONNECTED')
      )
    );
    console.log(`[Boot] Found ${activeMerchants.length} active merchant listeners to start.`);
    for (const m of activeMerchants) {
      // Async start in background
      startMerchantListener(m.id).catch(err => {
        console.error(`[Boot] Failed to start listener for merchant ${m.id}:`, err);
      });
    }
  } catch (err: any) {
    console.error(`[Boot] Failed to query active merchants:`, err.message);
  }
}

if (import.meta.main) {
  // 1. Auto-run pending database migrations
  await runAutoMigrations();

  // 2. Auto-seed default RBAC users if empty
  await seedDefaultUsers();

  // 3. Auto-start active merchant listeners
  await bootActiveListeners();
}

// Ensure runtime directories exist
try {
  await Deno.mkdir("sessions", { recursive: true });
  await Deno.mkdir("static/uploads", { recursive: true });
} catch (_e) {}

// Graceful Shutdown Handler (Zombie Process Prevention)
const handleShutdown = async (signal: string) => {
  console.log(`\n[System] Received ${signal}. Initiating graceful shutdown...`);
  await closeAllListeners();
  Deno.exit(0);
};

try {
  Deno.addSignalListener("SIGINT", () => handleShutdown("SIGINT"));
  Deno.addSignalListener("SIGTERM", () => handleShutdown("SIGTERM"));
} catch (_err) {
  // Ignored in unsupported runtime environments
}

// =========================================================================
// MIDDLEWARES & STATIC ROUTES
// =========================================================================

// 1. HTTP Security Headers Middleware (Helmet-like)
app.use('*', clientIpMiddleware);
app.use('*', securityHeadersMiddleware);

// 2. Payload Body Size Limiter (1MB max)
app.use('*', bodySizeLimiter(1024 * 1024));

// 3. In-Memory Rate Limiters
const loginRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 10,
  message: 'Too many login attempts. Please wait 1 minute before trying again.'
});

const invoiceApiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 100,
  message: 'Rate limit exceeded: Maximum 100 invoice requests per minute.'
});

const invoiceStatusRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Rate limit exceeded for invoice status checks.'
});

// Serve static assets (Tailwind compiled CSS)
app.use('/static/*', serveStatic({ root: './' }));

// System Settings Context Middleware
app.use('*', async (c, next) => {
  const settings = await getSystemSettings();
  (c as any).set('systemSettings', settings);
  (c as any).set('appName', settings.appName);
  (c as any).set('appFaviconUrl', settings.appFaviconUrl);
  (c as any).set('appTagline', settings.appTagline);
  (c as any).set('themeColor', settings.themeColor);
  (c as any).set('appleTouchIconUrl', settings.appleTouchIconUrl);
  (c as any).set('pwaEnabled', settings.pwaEnabled);
  await next();
});

// PWA: Web App Manifest Endpoint (W3C compliant)
app.get('/manifest.webmanifest', async (c) => {
  const settings = await getSystemSettings();
  const themeColor = settings.themeColor || '#0284c7';
  const icon192 = settings.pwaIcon192Url || settings.appLogoUrl || '/static/brand/qbiz-mark.svg';
  const icon512 = settings.pwaIcon512Url || settings.appLogoUrl || '/static/brand/qbiz-mark.svg';

  const manifest = {
    name: settings.appName || 'QBiz Gateway',
    short_name: settings.appName || 'QBiz',
    description: settings.appTagline || 'Dynamic QRIS Payment Router and GoBiz Hub',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#09090b',
    theme_color: themeColor,
    icons: [
      {
        src: icon192,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any'
      },
      {
        src: icon512,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable'
      }
    ],
    categories: ['finance', 'business', 'utilities']
  };

  return c.json(manifest, 200, {
    'Content-Type': 'application/manifest+json',
    'Cache-Control': 'public, max-age=3600'
  });
});

// PWA: Service Worker Script Endpoint
app.get('/sw.js', (_c) => {
  const swScript = `
    const CACHE_NAME = 'qbiz-pwa-v1';
    const PRECACHE_ASSETS = [
      '/static/styles.css',
      '/manifest.webmanifest'
    ];

    self.addEventListener('install', (event) => {
      event.waitUntil(
        caches.open(CACHE_NAME)
          .then((cache) => cache.addAll(PRECACHE_ASSETS))
          .then(() => self.skipWaiting())
      );
    });

    self.addEventListener('activate', (event) => {
      event.waitUntil(
        caches.keys().then((keys) => Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )).then(() => self.clients.claim())
      );
    });

    self.addEventListener('fetch', (event) => {
      const url = new URL(event.request.url);
      if (event.request.method !== 'GET') return;

      // Stale-while-revalidate for static files
      if (url.pathname.startsWith('/static/')) {
        event.respondWith(
          caches.match(event.request).then((cached) => {
            const networked = fetch(event.request).then((response) => {
              if (response && response.status === 200) {
                const cacheCopy = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(event.request, cacheCopy));
              }
              return response;
            }).catch(() => cached);
            return cached || networked;
          })
        );
        return;
      }

      // Network-first for pages and APIs
      event.respondWith(
        fetch(event.request).catch(() => caches.match(event.request))
      );
    });
  `;

  return _c.body(swScript, 200, {
    'Content-Type': 'application/javascript; charset=utf-8',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Service-Worker-Allowed': '/'
  });
});

// Scalar API Reference Route
app.get('/docs', (c) => {
  return c.html(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>API Reference - QBiz Gateway</title>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>
          body {
            margin: 0;
          }
        </style>
      </head>
      <body>
        <script
          id="api-reference"
          data-url="/static/openapi.json"
          data-configuration='{"theme":"purple","hideDownloadButton":true}'></script>
        <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
      </body>
    </html>
  `);
});

// Robots.txt route
app.get('/robots.txt', async (c) => {
  try {
    const text = await Deno.readTextFile('./robots.txt');
    c.header('Content-Type', 'text/plain; charset=utf-8');
    return c.text(text);
  } catch (_e) {
    return c.text('Not found', 404);
  }
});

// LLMs Discoverability Files
app.get('/llms.txt', async (c) => {
  try {
    const text = await Deno.readTextFile('./llms.txt');
    c.header('Content-Type', 'text/plain; charset=utf-8');
    return c.text(text);
  } catch (_e) {
    return c.text('Not found', 404);
  }
});

app.get('/llms-full.txt', async (c) => {
  try {
    const text = await Deno.readTextFile('./llms-full.txt');
    c.header('Content-Type', 'text/plain; charset=utf-8');
    return c.text(text);
  } catch (_e) {
    return c.text('Not found', 404);
  }
});

// Apply renderer middleware globally
app.all('*', renderer);

// Apply auth middleware to protect application pages
app.use('*', authMiddleware);

// Global Maintenance Mode Guard (503 Service Unavailable)
app.use('*', async (c, next) => {
  const path = c.req.path || '';
  if (
    path === '/login' ||
    path === '/logout' ||
    path === '/health' ||
    path === '/api/v1/health' ||
    path.startsWith('/static/') ||
    path.startsWith('/settings') ||
    path.startsWith('/api/v1/settings')
  ) {
    return await next();
  }
  const user = (c as any).get('user');
  if (user?.role === 'SUPER_ADMIN') {
    return await next();
  }
  const sysSettings = await getSystemSettings();
  if (sysSettings.maintenanceMode) {
    if (wantsJson(c)) {
      return c.json(
        {
          success: false,
          error: sysSettings.maintenanceMessage || 'Service Unavailable: System is currently undergoing scheduled maintenance.',
          status: 503,
        },
        503
      );
    }
    c.status(503);
    return c.render(
      <ErrorPage
        statusCode={503}
        message={sysSettings.maintenanceMessage || undefined}
        requestPath={path}
      />,
      { title: '503 Service Unavailable' }
    );
  }
  return await next();
});

// =========================================================================
// AUTHENTICATION ROUTES
// =========================================================================

// GET: Login Page
app.get('/login', (c) => {
  const user = (c as any).get('user');
  if (user) {
    // If logged in, redirect to correct starting page
    if (user.role === 'MERCHANT' || user.role === 'MERCHANT_EMPLOYEE') {
      return c.redirect('/transactions');
    }
    return c.redirect('/merchants');
  }
  const error = c.req.query('error');
  (c as any).set('title', 'Login');
  return c.render(<LoginPage error={error} />);
});

// POST: Process Login (Protected with Rate Limiter & PBKDF2)
app.post('/login', loginRateLimiter, async (c) => {
  const body = await c.req.parseBody();
  const email = body.email as string;
  const password = body.password as string;

  try {
    const userList = await db.select().from(users).where(eq(users.email, email));
    if (userList.length > 0) {
      const user = userList[0];
      const isValid = await verifyPassword(password, user.password);
      
      if (isValid) {
        // Transparently upgrade legacy single-round SHA-256 hash to PBKDF2
        if (!user.password.startsWith('pbkdf2$')) {
          try {
            const upgradedHash = await hashPassword(password);
            await db.update(users).set({ password: upgradedHash }).where(eq(users.id, user.id));
          } catch (_upgradeErr) {}
        }

        const isHttps = c.req.url.startsWith('https://') || c.req.header('x-forwarded-proto') === 'https';

        // Set signed session cookie (valid for 1 week)
        await setSignedCookie(c, 'session', user.id, COOKIE_SECRET, {
          path: '/',
          httpOnly: true,
          secure: isHttps,
          sameSite: 'Lax',
          maxAge: 60 * 60 * 24 * 7
        });

        // Dynamic redirect based on Role
        if (user.role === 'MERCHANT' || user.role === 'MERCHANT_EMPLOYEE') {
          return c.redirect('/transactions');
        }
        return c.redirect('/merchants');
      }
    }
  } catch (err: any) {
    console.error('[Login] Database authentication query error:', err.message);
  }

  // Fallback demo mock login credentials strictly guarded behind explicit environment variable
  if (Deno.env.get("ALLOW_DEMO_LOGIN") === "true") {
    if (email === 'superadmin@qbiz.com' && password === 'SuperQBiz2026') {
      await setSignedCookie(c, 'session', 'usr_superadmin', COOKIE_SECRET, {
        path: '/', httpOnly: true, secure: false, sameSite: 'Lax', maxAge: 60 * 60 * 24 * 7
      });
      return c.redirect('/merchants');
    } else if (email === 'merchant@qbiz.com' && password === 'MerchantQBiz2026') {
      await setSignedCookie(c, 'session', 'usr_merchant', COOKIE_SECRET, {
        path: '/', httpOnly: true, secure: false, sameSite: 'Lax', maxAge: 60 * 60 * 24 * 7
      });
      return c.redirect('/transactions');
    }
  }

  (c as any).set('title', 'Login');
  return c.render(<LoginPage error="invalid" />);
});

// GET: Process Logout
app.get('/logout', (c) => {
  deleteCookie(c, 'session', { path: '/' });
  return c.redirect('/login');
});

// =========================================================================
// HTML PAGES ROUTING (With RBAC Row-Level Protection)
// =========================================================================

// Redirect root index to dashboard
app.get('/', (c) => {
  const user = (c as any).get('user') as UserSession | undefined;
  if (user) {
    return c.redirect('/dashboard');
  }
  return c.redirect('/login');
});

// PAGE 0: Dashboard (SUPER_ADMIN, ADMIN, REGIONAL_ADMIN, MERCHANT, MERCHANT_EMPLOYEE)
app.get('/dashboard', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT', 'MERCHANT_EMPLOYEE']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const activeMerchant = (c as any).get('activeMerchant') as MerchantContext | null;
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];

  // Filter queries based on active merchant context or role
  let allowedMerchantIds: string[] | null = null;
  if (activeMerchant) {
    allowedMerchantIds = [activeMerchant.id];
  } else if (user.role === 'REGIONAL_ADMIN') {
    const mappings = await db.select({ id: regionalAdminMerchants.merchantId })
      .from(regionalAdminMerchants)
      .where(eq(regionalAdminMerchants.userId, user.id));
    allowedMerchantIds = mappings.map(m => m.id).filter(Boolean) as string[];
    if (allowedMerchantIds.length === 0) {
      allowedMerchantIds = ['none'];
    }
  } else if (user.role === 'MERCHANT' || user.role === 'MERCHANT_EMPLOYEE') {
    allowedMerchantIds = [user.merchantId || 'none'];
  }

  // 1. Fetch Invoices based on filter
  let filterConditions: any = null;
  if (allowedMerchantIds) {
    filterConditions = inArray(invoices.merchantId, allowedMerchantIds);
  }

  let dbInvoices: any[] = [];
  try {
    if (filterConditions) {
      dbInvoices = await db.select().from(invoices).where(filterConditions);
    } else {
      dbInvoices = await db.select().from(invoices);
    }
  } catch (_e) {}

  // 2. Fetch Active Scrapers (Merchants with ACTIVE status)
  let activeScrapers = 0;
  try {
    if (allowedMerchantIds) {
      const activeMerchantsList = await db.select()
        .from(merchants)
        .where(and(
          eq(merchants.status, 'ACTIVE'),
          inArray(merchants.id, allowedMerchantIds)
        ));
      activeScrapers = activeMerchantsList.length;
    } else {
      const activeMerchantsList = await db.select()
        .from(merchants)
        .where(eq(merchants.status, 'ACTIVE'));
      activeScrapers = activeMerchantsList.length;
    }
  } catch (_e) {}

  // Calculate stats
  let totalVolume = 0;
  let totalInvoices = dbInvoices.length;
  let paidInvoices = 0;
  let pendingInvoices = 0;
  let expiredInvoices = 0;

  for (const inv of dbInvoices) {
    if (inv.status === 'PAID') {
      totalVolume += inv.totalAmount;
      paidInvoices++;
    } else if (inv.status === 'PENDING') {
      pendingInvoices++;
    } else if (inv.status === 'EXPIRED') {
      expiredInvoices++;
    }
  }

  const successRate = totalInvoices > 0 ? Math.round((paidInvoices / totalInvoices) * 100) : 0;

  // 3. Get Recent Activity (5 latest invoices with merchant names mapped)
  let recentInvoices: any[] = [];
  try {
    if (filterConditions) {
      recentInvoices = await db.select()
        .from(invoices)
        .where(filterConditions)
        .orderBy(desc(invoices.createdAt))
        .limit(5);
    } else {
      recentInvoices = await db.select()
        .from(invoices)
        .orderBy(desc(invoices.createdAt))
        .limit(5);
    }
  } catch (_e) {}

  // Map merchant names
  let recentActivities: any[] = [];
  try {
    const merchantNamesList = await db.select({ id: merchants.id, name: merchants.name }).from(merchants);
    const merchantMap = new Map(merchantNamesList.map(m => [m.id, m.name]));

    recentActivities = recentInvoices.map(inv => ({
      id: inv.id,
      merchantName: merchantMap.get(inv.merchantId || '') || 'Unknown Store',
      orderId: inv.orderId,
      totalAmount: inv.totalAmount,
      status: inv.status,
      createdAt: inv.createdAt.toLocaleString('id-ID')
    }));
  } catch (_e) {}

  const settings = await getSystemSettings();

  (c as any).set('title', 'Dashboard Overview');
  return c.render(
    <DashboardPage
      stats={{
        totalVolume,
        totalInvoices,
        paidInvoices,
        pendingInvoices,
        expiredInvoices,
        activeScrapers,
        successRate
      }}
      recentActivities={recentActivities}
      currentUser={user}
      activeMerchant={activeMerchant}
      accessibleMerchants={accessibleMerchants}
      systemSettings={settings}
    />
  );
});

// PAGE 1: Multi-Merchant Manager (SUPER_ADMIN, ADMIN, REGIONAL_ADMIN)
app.get('/merchants', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const activeMerchant = (c as any).get('activeMerchant') as MerchantContext | null;
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  const settings = await getSystemSettings();
  let list: any[] = [];
  
  try {
    if (user.role === 'REGIONAL_ADMIN') {
      const mappedMerchants = await db.select({ merchantId: regionalAdminMerchants.merchantId })
        .from(regionalAdminMerchants)
        .where(eq(regionalAdminMerchants.userId, user.id));
      
      const mrcIds = mappedMerchants.map(mm => mm.merchantId);
      if (mrcIds.length > 0) {
        list = await db.select().from(merchants).where(inArray(merchants.id, mrcIds));
      }
    } else {
      list = await db.select().from(merchants);
    }
  } catch (_e) {
    list = [
      { id: 'mrc_toko_1', name: 'Warung Kopi Mojokerto', phoneNumber: '081234567890', qrisImageUrl: 'https://picsum.photos/seed/qris1/300/300', status: 'ACTIVE' as const, todayTransactions: 12, lastSync: '2026-08-03 10:20:15' },
      { id: 'mrc_toko_2', name: 'Resto Ayam Bakar Cobek', phoneNumber: '089988776655', qrisImageUrl: 'https://picsum.photos/seed/qris2/300/300', status: 'NEEDS_OTP' as const, todayTransactions: 0, lastSync: '2026-08-03 09:12:44' }
    ];
  }

  const formattedMerchants = list.map(m => ({
    id: m.id,
    name: m.name,
    phoneNumber: m.phoneNumber,
    qrisImageUrl: m.qrisImageUrl,
    qrisPayload: m.qrisPayload || '',
    logoUrl: m.logoUrl,
    syncMode: (m.syncMode || 'STANDARD') as 'STANDARD' | 'EXPRESS',
    qrisMode: ((m as any).qrisMode === 'STATIC_WITH_AMOUNT' ? 'STATIC_WITH_AMOUNT' : 'DYNAMIC') as 'DYNAMIC' | 'STATIC_WITH_AMOUNT',
    qrisInspection: inspectQRISPayload(m.qrisPayload || ''),
    status: m.status as any,
    todayTransactions: (m as any).todayTransactions || 0,
    lastSync: (m as any).lastSync || (m.createdAt ? m.createdAt.toISOString().slice(0, 19).replace('T', ' ') : 'N/A')
  }));

  const qrisError = c.req.query('qris_error') || '';

  (c as any).set('title', 'Multi-Merchant Manager');
  return c.render(
    <MerchantsPage merchants={formattedMerchants} currentUser={user} activeMerchant={activeMerchant} accessibleMerchants={accessibleMerchants} systemSettings={settings} qrisError={qrisError} />
  );
});

// PAGE 2: Live Transaction Monitor (All roles, scoped)
app.get('/transactions', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT', 'MERCHANT_EMPLOYEE']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const activeMerchant = (c as any).get('activeMerchant') as MerchantContext | null;
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  const settings = await getSystemSettings();
  
  let txList = [];
  let merchantList = [];

  try {
    const dbMerchants = await db.select().from(merchants);
    
    // 1. Scoping merchant list dropdown
    if (user.role === 'REGIONAL_ADMIN') {
      const mapped = await db.select({ merchantId: regionalAdminMerchants.merchantId })
        .from(regionalAdminMerchants)
        .where(eq(regionalAdminMerchants.userId, user.id));
      const mrcIds = mapped.map(mm => mm.merchantId);
      merchantList = dbMerchants.filter(m => mrcIds.includes(m.id));
    } else if (user.role === 'MERCHANT' || user.role === 'MERCHANT_EMPLOYEE') {
      merchantList = dbMerchants.filter(m => m.id === user.merchantId);
    } else {
      merchantList = dbMerchants;
    }

    // 2. Scoping transactions table query
    let dbInvoices: any[] = [];
    if (activeMerchant) {
      dbInvoices = await db.select().from(invoices).where(eq(invoices.merchantId, activeMerchant.id)).orderBy(desc(invoices.createdAt));
    } else if (user.role === 'REGIONAL_ADMIN') {
      const mapped = await db.select({ merchantId: regionalAdminMerchants.merchantId })
        .from(regionalAdminMerchants)
        .where(eq(regionalAdminMerchants.userId, user.id));
      const mrcIds = mapped.map(mm => mm.merchantId);
      if (mrcIds.length > 0) {
        dbInvoices = await db.select().from(invoices).where(inArray(invoices.merchantId, mrcIds)).orderBy(desc(invoices.createdAt));
      }
    } else if (user.role === 'MERCHANT' || user.role === 'MERCHANT_EMPLOYEE') {
      if (user.merchantId) {
        dbInvoices = await db.select().from(invoices).where(eq(invoices.merchantId, user.merchantId)).orderBy(desc(invoices.createdAt));
      }
    } else {
      dbInvoices = await db.select().from(invoices).orderBy(desc(invoices.createdAt));
    }

    txList = dbInvoices.map(inv => {
      const mrc = dbMerchants.find(m => m.id === inv.merchantId);
      return {
        id: inv.id,
        merchantId: inv.merchantId || '',
        merchantName: mrc ? mrc.name : 'Unknown Merchant',
        orderId: inv.orderId,
        gofoodTransactionId: inv.gofoodTransactionId || '',
        baseAmount: inv.baseAmount,
        uniqueCode: inv.uniqueCode,
        totalAmount: inv.totalAmount,
        status: inv.status as any,
        webhookStatus: inv.status === 'PAID' ? '200 OK' as const : 'N/A' as const,
        timestamp: inv.createdAt.toISOString().slice(0, 19).replace('T', ' '),
        customerName: inv.customerName || '',
        customerPhone: inv.customerPhone || ''
      };
    });
  } catch (_e) {
    merchantList = [
      { id: 'mrc_toko_1', name: 'Warung Kopi Mojokerto' },
      { id: 'mrc_toko_2', name: 'Resto Ayam Bakar Cobek' }
    ];
    txList = [
      { id: 'inv_10923840', merchantId: 'mrc_toko_1', merchantName: 'Warung Kopi Mojokerto', orderId: 'ORDER-100230', baseAmount: 50000, uniqueCode: 123, totalAmount: 50123, status: 'PAID' as const, webhookStatus: '200 OK' as const, timestamp: '2026-08-03 10:28:15' },
      { id: 'inv_10923841', merchantId: 'mrc_toko_1', merchantName: 'Warung Kopi Mojokerto', orderId: 'ORDER-100231', baseAmount: 12000, uniqueCode: 15, totalAmount: 12015, status: 'PENDING' as const, webhookStatus: 'N/A' as const, timestamp: '2026-08-03 10:30:00' }
    ];
  }

  (c as any).set('title', 'Live Transaction Monitor');
  return c.render(
    <TransactionsPage merchants={merchantList} transactions={txList} currentUser={user} activeMerchant={activeMerchant} accessibleMerchants={accessibleMerchants} systemSettings={settings} />
  );
});

// PAGE 3: Developer Hub (All authenticated users)
app.get('/developer', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const activeMerchant = (c as any).get('activeMerchant') as MerchantContext | null;
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  const settings = await getSystemSettings();

  const userList = await db.select().from(users).where(eq(users.id, user.id));
  const dbUser = userList[0] || { apiKey: '', webhookUrl: '', webhookSecret: '' };

  const keyList = await listApiKeys(user, activeMerchant?.id);
  const webhooksList = await listWebhookEndpoints(user.id, user.role, user.merchantId, null);

  const baseUrl = resolveBaseUrl(c);

  (c as any).set('title', 'Developer Hub');
  return c.render(
    <DeveloperPage 
      apiKeys={keyList}
      availableScopes={AVAILABLE_SCOPES}
      webhooksList={webhooksList}
      apiKey={dbUser.apiKey || ''} 
      webhookUrl={dbUser.webhookUrl || ''} 
      webhookSecret={dbUser.webhookSecret || ''} 
      baseUrl={baseUrl}
      currentUser={user}
      activeMerchant={activeMerchant}
      accessibleMerchants={accessibleMerchants}
      systemSettings={settings}
    />
  );
});

// PAGE 4: User & Role Directory (SUPER_ADMIN, ADMIN, REGIONAL_ADMIN, MERCHANT)
app.get('/users', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const currentUser = (c as any).get('user') as UserSession;
  const activeMerchant = (c as any).get('activeMerchant') as MerchantContext | null;
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  const settings = await getSystemSettings();
  let userList: any[] = [];
  let merchantList: any[] = [];

  try {
    if (currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'ADMIN') {
      merchantList = await db.select().from(merchants);
    } else if (currentUser.role === 'REGIONAL_ADMIN') {
      const mappings = await db.select({ merchantId: regionalAdminMerchants.merchantId })
        .from(regionalAdminMerchants)
        .where(eq(regionalAdminMerchants.userId, currentUser.id));
      let allowedIds = mappings.map(m => m.merchantId).filter(Boolean) as string[];
      if (allowedIds.length === 0) allowedIds = ['none'];
      merchantList = await db.select().from(merchants).where(inArray(merchants.id, allowedIds));
    } else if (currentUser.role === 'MERCHANT') {
      merchantList = await db.select().from(merchants).where(eq(merchants.id, currentUser.merchantId || 'none'));
    }

    let dbUsers: any[] = [];
    if (currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'ADMIN') {
      dbUsers = await db.select().from(users);
    } else if (currentUser.role === 'REGIONAL_ADMIN') {
      const mappings = await db.select({ merchantId: regionalAdminMerchants.merchantId })
        .from(regionalAdminMerchants)
        .where(eq(regionalAdminMerchants.userId, currentUser.id));
      let allowedIds = mappings.map(m => m.merchantId).filter(Boolean) as string[];
      if (allowedIds.length === 0) allowedIds = ['none'];
      
      dbUsers = await db.select().from(users).where(
        or(
          eq(users.id, currentUser.id),
          inArray(users.merchantId, allowedIds)
        )
      );
    } else if (currentUser.role === 'MERCHANT') {
      dbUsers = await db.select().from(users).where(
        or(
          eq(users.id, currentUser.id),
          eq(users.merchantId, currentUser.merchantId || 'none')
        )
      );
    }

    const regionalMappings = await db.select().from(regionalAdminMerchants);
    const globalMerchantList = await db.select().from(merchants);

    userList = dbUsers.map(u => {
      const associatedMrc = globalMerchantList.find(m => m.id === u.merchantId);
      const mappedCount = regionalMappings.filter(rm => rm.userId === u.id).length;
      
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role as any,
        merchantName: associatedMrc ? associatedMrc.name : null,
        mappedMerchantsCount: mappedCount
      };
    });
  } catch (_e) {
    merchantList = [
      { id: 'mrc_toko_1', name: 'Warung Kopi Mojokerto' }
    ];
    userList = [
      { id: currentUser.id, name: currentUser.name, email: currentUser.email, role: currentUser.role as any, merchantName: null, mappedMerchantsCount: 0 }
    ];
  }

  (c as any).set('title', 'User Directory');
  return c.render(
    <UsersPage users={userList} merchants={merchantList} currentUser={currentUser} activeMerchant={activeMerchant} accessibleMerchants={accessibleMerchants} systemSettings={settings} />
  );
});

// PAGE 5: Admin System Settings (SUPER_ADMIN only)
app.get('/settings', requireRole(['SUPER_ADMIN']), async (c) => {
  const currentUser = (c as any).get('user') as UserSession;
  const activeMerchant = (c as any).get('activeMerchant') as MerchantContext | null;
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  const settings = await getSystemSettings();

  (c as any).set('title', 'Admin System Settings');
  return c.render(
    <SettingsPage
      currentUser={currentUser}
      activeMerchant={activeMerchant}
      accessibleMerchants={accessibleMerchants}
      settings={settings}
    />
  );
});

// API: Get System Settings (SUPER_ADMIN only)
app.get('/api/v1/settings', requireRole(['SUPER_ADMIN']), async (c) => {
  const settings = await getSystemSettings();
  return c.json({ success: true, settings });
});

// API: Update System Settings (SUPER_ADMIN only)
app.post('/api/v1/settings', requireRole(['SUPER_ADMIN']), async (c) => {
  try {
    const body = await c.req.json();
    const updated = await updateSystemSettings(body);
    return c.json({ success: true, settings: updated });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// API: Flush System Settings In-Memory Cache (SUPER_ADMIN only)
app.post('/api/v1/settings/cache-flush', requireRole(['SUPER_ADMIN']), (c) => {
  invalidateSettingsCache();
  return c.json({ success: true, message: 'Settings cache invalidated successfully' });
});

// API: Create User Account
app.post('/api/v1/users', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const currentUser = (c as any).get('user') as UserSession;
  const body = await c.req.parseBody();
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const role = String(body.role || '').trim() as any;
  const merchantId = (body.merchantId as string) || null;

  const allowedRoles = new Set(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT', 'MERCHANT_EMPLOYEE']);
  if (!name || !email || !email.includes('@')) {
    return c.text('Invalid user name or email address', 400);
  }
  if (password.length < 6) {
    return c.text('Password must be at least 6 characters long', 400);
  }
  if (!allowedRoles.has(role)) {
    return c.text('Invalid user role', 400);
  }

  // 1. Validate role mapping security
  if (currentUser.role === 'ADMIN') {
    if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
      return c.text('Forbidden: Admins cannot create Admin or Super Admin accounts', 403);
    }
  } else if (currentUser.role === 'REGIONAL_ADMIN') {
    if (role !== 'MERCHANT' && role !== 'MERCHANT_EMPLOYEE') {
      return c.text('Forbidden: Regional Admins can only create Merchant Owners or Employees', 403);
    }
    const mappings = await db.select({ merchantId: regionalAdminMerchants.merchantId })
      .from(regionalAdminMerchants)
      .where(eq(regionalAdminMerchants.userId, currentUser.id));
    const allowedIds = mappings.map(m => m.merchantId).filter(Boolean) as string[];
    if (!allowedIds.includes(merchantId || '')) {
      return c.text('Forbidden: You do not manage this merchant store', 403);
    }
  } else if (currentUser.role === 'MERCHANT') {
    if (role !== 'MERCHANT_EMPLOYEE') {
      return c.text('Forbidden: Merchant Owners can only create Cashiers', 403);
    }
    if (merchantId !== currentUser.merchantId) {
      return c.text('Forbidden: You can only create cashiers for your own store', 403);
    }
  }

  const newId = `usr_${Date.now()}`;
  const hashedPassword = await hashPassword(password);

  try {
    await db.insert(users).values({
      id: newId,
      name,
      email,
      password: hashedPassword,
      role,
      merchantId
    });
    console.log(`[DB] Created user: ${newId} (${email})`);
  } catch (err: any) {
    console.error(`[DB] User creation failed: ${err.message}`);
    return c.text('Failed to create user: ' + err.message, 500);
  }

  return c.redirect('/users');
});

// API: Delete User Account
app.post('/api/v1/users/:id/delete', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const currentUser = (c as any).get('user') as UserSession;
  const id = c.req.param('id');
  
  if (id === 'usr_superadmin') {
    return c.json({ success: false, error: 'Cannot delete primary Super Admin account.' }, 400);
  }

  try {
    const targetUserList = await db.select().from(users).where(eq(users.id, id));
    if (targetUserList.length === 0) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }
    const targetUser = targetUserList[0];

    // Validate permission to delete
    if (currentUser.role === 'ADMIN') {
      if (targetUser.role === 'SUPER_ADMIN' || targetUser.role === 'ADMIN') {
        return c.json({ success: false, error: 'Forbidden: Admins cannot delete Admin or Super Admin accounts' }, 403);
      }
    } else if (currentUser.role === 'REGIONAL_ADMIN') {
      const mappings = await db.select({ merchantId: regionalAdminMerchants.merchantId })
        .from(regionalAdminMerchants)
        .where(eq(regionalAdminMerchants.userId, currentUser.id));
      const allowedIds = mappings.map(m => m.merchantId).filter(Boolean) as string[];
      if (!allowedIds.includes(targetUser.merchantId || '')) {
        return c.json({ success: false, error: 'Forbidden: You do not manage the merchant store of this user' }, 403);
      }
    } else if (currentUser.role === 'MERCHANT') {
      if (targetUser.role !== 'MERCHANT_EMPLOYEE') {
        return c.json({ success: false, error: 'Forbidden: Merchant Owners can only delete Cashiers' }, 403);
      }
      if (targetUser.merchantId !== currentUser.merchantId) {
        return c.json({ success: false, error: 'Forbidden: You can only delete cashiers from your own store' }, 403);
      }
    }

    await db.delete(users).where(eq(users.id, id));
    console.log(`[DB] Deleted user: ${id}`);
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// API: Change Current User Password
app.post('/api/v1/auth/change-password', async (c) => {
  const currentUser = (c as any).get('user') as UserSession;
  if (!currentUser) {
    return c.json({ success: false, error: 'Unauthorized: Harap login terlebih dahulu' }, 401);
  }

  try {
    const body = await c.req.json().catch(() => ({}));
    const currentPassword = String(body.currentPassword || '').trim();
    const newPassword = String(body.newPassword || '').trim();
    const confirmPassword = String(body.confirmPassword || '').trim();

    if (!currentPassword || !newPassword) {
      return c.json({ success: false, error: 'Password saat ini dan password baru wajib diisi' }, 400);
    }

    if (newPassword.length < 6) {
      return c.json({ success: false, error: 'Password baru minimal 6 karakter' }, 400);
    }

    if (confirmPassword && newPassword !== confirmPassword) {
      return c.json({ success: false, error: 'Konfirmasi password baru tidak cocok' }, 400);
    }

    const userList = await db.select().from(users).where(eq(users.id, currentUser.id));
    if (userList.length === 0) {
      return c.json({ success: false, error: 'User tidak ditemukan' }, 404);
    }

    const targetUser = userList[0];
    const isMatch = await verifyPassword(currentPassword, targetUser.password);
    if (!isMatch) {
      return c.json({ success: false, error: 'Password saat ini tidak cocok' }, 400);
    }

    const newHashed = await hashPassword(newPassword);
    await db.update(users).set({ password: newHashed }).where(eq(users.id, targetUser.id));

    console.log(`[Auth] User ${targetUser.email} successfully updated their password.`);
    return c.json({ success: true, message: 'Password berhasil diperbarui! Silakan gunakan password baru pada sesi berikutnya.' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// API: Reset Password for Specific User (Admin / Super Admin)
app.post('/api/v1/users/:id/reset-password', requireRole(['SUPER_ADMIN', 'ADMIN']), async (c) => {
  const id = c.req.param('id');
  try {
    const body = await c.req.json().catch(() => ({}));
    const newPassword = String(body.newPassword || '').trim();

    if (!newPassword || newPassword.length < 6) {
      return c.json({ success: false, error: 'Password baru minimal 6 karakter' }, 400);
    }

    const userList = await db.select().from(users).where(eq(users.id, id));
    if (userList.length === 0) {
      return c.json({ success: false, error: 'User tidak ditemukan' }, 404);
    }

    const newHashed = await hashPassword(newPassword);
    await db.update(users).set({ password: newHashed }).where(eq(users.id, id));

    console.log(`[Admin] Reset password for user ${id}`);
    return c.json({ success: true, message: 'Password pengguna berhasil direset!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// =========================================================================
// API ACTIONS ROUTING (Protected by session checks)
// =========================================================================

// API: List Transactions (JSON Polling Endpoint)
app.get('/api/v1/transactions', async (c) => {
  const user = (c as any).get('user') as UserSession;
  const activeMerchant = (c as any).get('activeMerchant') as MerchantContext | null;
  let txList = [];
  
  try {
    const dbMerchants = await db.select().from(merchants);
    let dbInvoices: any[] = [];
    
    // Role & active workspace-based transaction filtering
    if (activeMerchant) {
      dbInvoices = await db.select().from(invoices).where(eq(invoices.merchantId, activeMerchant.id)).orderBy(desc(invoices.createdAt));
    } else if (user.role === 'REGIONAL_ADMIN') {
      const mapped = await db.select({ merchantId: regionalAdminMerchants.merchantId })
        .from(regionalAdminMerchants)
        .where(eq(regionalAdminMerchants.userId, user.id));
      const mrcIds = mapped.map(mm => mm.merchantId);
      if (mrcIds.length > 0) {
        dbInvoices = await db.select().from(invoices).where(inArray(invoices.merchantId, mrcIds)).orderBy(desc(invoices.createdAt));
      }
    } else if (user.role === 'MERCHANT' || user.role === 'MERCHANT_EMPLOYEE') {
      if (user.merchantId) {
        dbInvoices = await db.select().from(invoices).where(eq(invoices.merchantId, user.merchantId)).orderBy(desc(invoices.createdAt));
      }
    } else {
      dbInvoices = await db.select().from(invoices).orderBy(desc(invoices.createdAt));
    }
    
    txList = dbInvoices.map(inv => {
      const mrc = dbMerchants.find(m => m.id === inv.merchantId);
      return {
        id: inv.id,
        merchantId: inv.merchantId || '',
        merchantName: mrc ? mrc.name : 'Unknown Merchant',
        orderId: inv.orderId,
        gofoodTransactionId: inv.gofoodTransactionId || '',
        baseAmount: inv.baseAmount,
        uniqueCode: inv.uniqueCode,
        totalAmount: inv.totalAmount,
        status: inv.status as any,
        webhookStatus: inv.status === 'PAID' ? '200 OK' as const : 'N/A' as const,
        timestamp: inv.createdAt.toISOString().slice(0, 19).replace('T', ' '),
        customerName: inv.customerName || '',
        customerPhone: inv.customerPhone || ''
      };
    });
  } catch (_e) {
    // Mock polling data
    txList = [
      { id: 'inv_10923840', merchantId: 'mrc_toko_1', merchantName: 'Warung Kopi Mojokerto', orderId: 'ORDER-100230', baseAmount: 50000, uniqueCode: 123, totalAmount: 50123, status: 'PAID' as const, webhookStatus: '200 OK' as const, timestamp: '2026-08-03 10:28:15' },
      { id: 'inv_10923841', merchantId: 'mrc_toko_1', merchantName: 'Warung Kopi Mojokerto', orderId: 'ORDER-100231', baseAmount: 12000, uniqueCode: 15, totalAmount: 12015, status: 'PENDING' as const, webhookStatus: 'N/A' as const, timestamp: '2026-08-03 10:30:00' }
    ];
    if (user.role === 'MERCHANT' || user.role === 'MERCHANT_EMPLOYEE') {
      txList = txList.filter(tx => tx.merchantId === 'mrc_toko_1');
    }
  }

  return c.json({ success: true, transactions: txList });
});

// API: Trigger GoBiz WhatsApp OTP (supports both /otp and /otp/request)
const handleOtpRequest = async (c: any) => {
  const id = c.req.param('id');
  console.log(`[API /otp] Received OTP trigger request for merchantId=${id}`);
  const result = await triggerGoBizOTP(id);
  return c.json(result);
};
app.post('/api/v1/merchants/:id/otp', requireRole(['SUPER_ADMIN', 'ADMIN']), handleOtpRequest);
app.post('/api/v1/merchants/:id/otp/request', requireRole(['SUPER_ADMIN', 'ADMIN']), handleOtpRequest);

// API: Verify GoBiz OTP & Save Cookie Session (supports both /verify and /otp/verify)
const handleOtpVerify = async (c: any) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const otpCode = body.otp;
  console.log(`[API /verify] Received OTP verification for merchantId=${id}`);
  const result = await verifyGoBizOTP(id, otpCode);
  return c.json(result);
};
app.post('/api/v1/merchants/:id/verify', requireRole(['SUPER_ADMIN', 'ADMIN']), handleOtpVerify);
app.post('/api/v1/merchants/:id/otp/verify', requireRole(['SUPER_ADMIN', 'ADMIN']), handleOtpVerify);

// API: Start Listener Worker
app.post('/api/v1/merchants/:id/start', requireRole(['SUPER_ADMIN', 'ADMIN']), async (c) => {
  const id = c.req.param('id');
  try {
    await startMerchantListener(id);
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ success: false, error: err.message });
  }
});

// API: Stop Listener Worker
app.post('/api/v1/merchants/:id/stop', requireRole(['SUPER_ADMIN', 'ADMIN']), async (c) => {
  const id = c.req.param('id');
  try {
    await stopMerchantListener(id);
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ success: false, error: err.message });
  }
});

// API: Toggle Listener Worker (Pause/Resume)
app.post('/api/v1/merchants/:id/toggle', requireRole(['SUPER_ADMIN', 'ADMIN']), async (c) => {
  const id = c.req.param('id');
  try {
    const list = await db.select().from(merchants).where(eq(merchants.id, id));
    if (list.length > 0) {
      const merchant = list[0];
      if (merchant.status === 'ACTIVE') {
        await stopMerchantListener(id);
      } else {
        await startMerchantListener(id);
      }
    }
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ success: false, error: err.message });
  }
});

// API: Disconnect Merchant (Stop listener, remove session file, update status to NEEDS_OTP)
app.post('/api/v1/merchants/:id/disconnect', requireRole(['SUPER_ADMIN', 'ADMIN']), async (c) => {
  const id = c.req.param('id');
  console.log(`[API] Disconnecting merchant account: ${id}`);

  try {
    // 1. Stop the listener
    await stopMerchantListener(id);

    // 2. Query and delete session cookies JSON file
    const mrcList = await db.select().from(merchants).where(eq(merchants.id, id));
    if (mrcList.length > 0) {
      const merchant = mrcList[0];
      try {
        await Deno.remove(merchant.sessionFilePath);
        console.log(`[Worker ${id}] Session file removed successfully.`);
      } catch (_err) {
        console.log(`[Worker ${id}] Session file already deleted or not found.`);
      }
    }

    // 3. Update DB status to NEEDS_OTP
    await db.update(merchants)
      .set({ status: 'NEEDS_OTP' })
      .where(eq(merchants.id, id));

    return c.json({ success: true });
  } catch (err: any) {
    console.error(`[API] Disconnect failed for ${id}:`, err);
    return c.json({ success: false, error: err.message });
  }
});

// =========================================================================
// ACTIVE WORKSPACE SWITCHER (v1.1.0)
// =========================================================================
app.post('/api/v1/workspaces/switch', async (c) => {
  const user = (c as any).get('user') as UserSession | undefined;
  if (!user) {
    return c.json({ success: false, error: 'Unauthorized' }, 401);
  }

  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  const body = await c.req.json().catch(() => ({}));
  const merchantId = body.merchantId || c.req.query('merchantId');

  if (!merchantId) {
    return c.json({ success: false, error: 'Merchant ID is required.' }, 400);
  }

  const isAllowed = accessibleMerchants.some((m) => m.id === merchantId);
  if (!isAllowed) {
    return c.json({ success: false, error: 'Forbidden: You do not have permission to switch to this store workspace.' }, 403);
  }

  const isHttps = c.req.url.startsWith('https://') || c.req.header('x-forwarded-proto') === 'https';
  await setSignedCookie(c, 'active_merchant_id', merchantId, COOKIE_SECRET, {
    path: '/',
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Lax',
    maxAge: 60 * 60 * 24 * 30 // 30 days
  });

  return c.json({ success: true, activeMerchantId: merchantId });
});

// =========================================================================
// MULTI-CHANNEL STORE NOTIFICATIONS API (v1.1.0)
// =========================================================================
// 1. Get Notification Configuration for a Merchant
app.get('/api/v1/merchants/:id/notifications', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN']), async (c) => {
  const id = c.req.param('id');
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  if (!accessibleMerchants.some(m => m.id === id)) {
    return c.json({ success: false, error: 'Access denied to merchant store.' }, 403);
  }

  try {
    const list = await db.select().from(merchantNotifications).where(eq(merchantNotifications.merchantId, id));
    if (list.length === 0) {
      return c.json({
        success: true,
        config: {
          merchantId: id,
          telegramEnabled: false,
          telegramBotToken: '',
          telegramChatId: '',
          telegramTemplate: DEFAULT_TEMPLATES.telegram,
          discordEnabled: false,
          discordWebhookUrl: '',
          discordTemplate: DEFAULT_TEMPLATES.discord,
          whatsappEnabled: false,
          whatsappApiUrl: '',
          whatsappDeviceId: '',
          whatsappAuthType: 'NONE',
          whatsappAuthKey: '',
          whatsappRecipient: '',
          whatsappTemplate: DEFAULT_TEMPLATES.whatsapp,
        }
      });
    }

    return c.json({ success: true, config: list[0] });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// 2. Save / Update Notification Configuration for a Merchant
app.post('/api/v1/merchants/:id/notifications', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN']), async (c) => {
  const id = c.req.param('id');
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  if (!accessibleMerchants.some(m => m.id === id)) {
    return c.json({ success: false, error: 'Access denied to merchant store.' }, 403);
  }

  try {
    const body = await c.req.json();
    const existing = await db.select().from(merchantNotifications).where(eq(merchantNotifications.merchantId, id));

    const payload = {
      telegramEnabled: !!body.telegramEnabled,
      telegramBotToken: body.telegramBotToken ? body.telegramBotToken.trim() : null,
      telegramChatId: body.telegramChatId ? body.telegramChatId.trim() : null,
      telegramTemplate: body.telegramTemplate ? body.telegramTemplate.trim() : null,

      discordEnabled: !!body.discordEnabled,
      discordWebhookUrl: body.discordWebhookUrl ? body.discordWebhookUrl.trim() : null,
      discordTemplate: body.discordTemplate ? body.discordTemplate.trim() : null,

      whatsappEnabled: !!body.whatsappEnabled,
      whatsappApiUrl: body.whatsappApiUrl ? body.whatsappApiUrl.trim() : null,
      whatsappDeviceId: body.whatsappDeviceId ? body.whatsappDeviceId.trim() : null,
      whatsappAuthType: (['NONE', 'BEARER', 'BASIC'].includes(body.whatsappAuthType) ? body.whatsappAuthType : 'NONE') as 'NONE' | 'BEARER' | 'BASIC',
      whatsappAuthKey: body.whatsappAuthKey ? body.whatsappAuthKey.trim() : null,
      whatsappRecipient: body.whatsappRecipient ? body.whatsappRecipient.trim() : null,
      whatsappTemplate: body.whatsappTemplate ? body.whatsappTemplate.trim() : null,
      updatedAt: new Date(),
    };

    if (existing.length > 0) {
      await db.update(merchantNotifications)
        .set(payload)
        .where(eq(merchantNotifications.merchantId, id));
    } else {
      await db.insert(merchantNotifications).values({
        id: `notif_${id}_${Date.now()}`,
        merchantId: id,
        ...payload,
        createdAt: new Date(),
      });
    }

    return c.json({ success: true, message: 'Notification settings saved successfully.' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// 3. Test Channel Notification
app.post('/api/v1/merchants/:id/notifications/test', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN']), async (c) => {
  const id = c.req.param('id');
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  if (!accessibleMerchants.some(m => m.id === id)) {
    return c.json({ success: false, error: 'Access denied to merchant store.' }, 403);
  }
  const body = await c.req.json();
  const channel = body.channel as 'telegram' | 'discord' | 'whatsapp';
  const config = body.config || {};
  const merchantName = body.merchantName || 'QRIS Merchant Store';

  if (!channel || !['telegram', 'discord', 'whatsapp'].includes(channel)) {
    return c.json({ success: false, error: 'Valid channel (telegram, discord, whatsapp) is required.' }, 400);
  }

  const result = await testChannelNotification(merchantName, channel, config);
  return c.json(result);
});

// API: Delete Merchant permanently from database (stops listener, deletes session, deletes DB row)
app.delete('/api/v1/merchants/:id', requireRole(['SUPER_ADMIN', 'ADMIN']), async (c) => {
  const id = c.req.param('id');
  console.log(`[API] Deleting merchant: ${id}`);

  try {
    // 1. Stop active listener
    await stopMerchantListener(id);

    // 2. Query and delete session cookies JSON file
    const mrcList = await db.select().from(merchants).where(eq(merchants.id, id));
    if (mrcList.length > 0) {
      const merchant = mrcList[0];
      try {
        await Deno.remove(merchant.sessionFilePath);
        console.log(`[Worker ${id}] Session file removed successfully.`);
      } catch (_err) {
        console.log(`[Worker ${id}] Session file already deleted or not found.`);
      }

      // Also try to delete uploaded QRIS image file if it exists in uploads folder
      if (merchant.qrisImageUrl && merchant.qrisImageUrl.startsWith('/static/uploads/')) {
        try {
          const localImagePath = `.${merchant.qrisImageUrl}`;
          await Deno.remove(localImagePath);
          console.log(`[API] Uploaded QRIS image file deleted: ${localImagePath}`);
        } catch (_err) {
          console.log(`[API] QRIS image file not found or already deleted.`);
        }
      }
    }

    // 3. Delete merchant row from database (Cascades invoices/mutations automatically)
    await db.delete(merchants).where(eq(merchants.id, id));

    return c.json({ success: true });
  } catch (err: any) {
    console.error(`[API] Delete failed for ${id}:`, err);
    return c.json({ success: false, error: err.message });
  }
});

// Allowed image file extensions for uploads
const ALLOWED_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp']);

function validateAndGetImageExt(file?: File): string | null {
  if (!file || typeof file !== 'object' || typeof file.name !== 'string' || file.size <= 0) {
    return null;
  }
  const parts = file.name.split('.');
  if (parts.length < 2) return null;
  const ext = parts.pop()?.toLowerCase() || '';
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) return null;
  if (file.type && !file.type.startsWith('image/')) return null;
  return ext;
}

function hasValidImageMagicBytes(bytes: Uint8Array, ext: string): boolean {
  if (bytes.length < 12) return false;
  if (ext === 'png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
      && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (ext === 'webp') {
    return bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  }
  return false;
}

// API: Inspect & Validate QRIS Payload or Uploaded Image
app.post('/api/v1/merchants/inspect-qris', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN']), async (c) => {
  try {
    const contentType = c.req.header('content-type') || '';
    let payload = '';
    if (contentType.includes('application/json')) {
      const body = await c.req.json().catch(() => ({}));
      payload = String(body.payload || '').trim();
    } else {
      const body = await c.req.parseBody();
      payload = body.payload ? String(body.payload).trim() : '';
      const qrisImage = (body.qrisImage || body.qris_image) as File | undefined;
      if (!payload && qrisImage && typeof qrisImage === 'object' && typeof qrisImage.name === 'string' && qrisImage.size > 0) {
        const inspectExt = validateAndGetImageExt(qrisImage);
        if (!inspectExt) {
          return c.json({ success: false, error: 'Format gambar tidak didukung. Gunakan PNG, JPG, JPEG, atau WEBP.' }, 400);
        }
        const inspectBytes = new Uint8Array(await qrisImage.arrayBuffer());
        if (!hasValidImageMagicBytes(inspectBytes, inspectExt)) {
          return c.json({ success: false, error: 'Konten file gambar tidak valid.' }, 400);
        }
        const tempPath = `./static/uploads/_inspect_${Date.now()}.tmp`;
        await Deno.mkdir('./static/uploads', { recursive: true });
        await Deno.writeFile(tempPath, inspectBytes);
        try {
          payload = (await decodeQRISFromImage(tempPath)) || '';
        } finally {
          try { await Deno.remove(tempPath); } catch (_) {}
        }
        if (!payload) {
          return c.json({ success: false, error: 'Gambar QRIS tidak dapat terbaca. Pastikan gambar jelas atau tempelkan string Static QRIS Payload.' }, 400);
        }
      }
    }
    const inspection = inspectQRISPayload(payload);
    return c.json({ success: inspection.valid, payload, inspection });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Gagal memeriksa QRIS.' }, 400);
  }
});

// API: Edit Merchant
app.post('/api/v1/merchants/:id/edit', requireRole(['SUPER_ADMIN', 'ADMIN']), async (c) => {
  const id = c.req.param('id');
  const body = await c.req.parseBody();
  const name = body.name ? String(body.name).trim() : '';
  const phoneNumber = ((body.phoneNumber || body.phone_number) ? String(body.phoneNumber || body.phone_number).trim() : '');
  const qrisImage = (body.qrisImage || body.qris_image) as File | undefined;
  const qrisPayload = ((body.qrisPayload || body.qris_payload) ? String(body.qrisPayload || body.qris_payload).trim() : '');
  const logoImage = (body.logoImage || body.logo_image) as File | undefined;

  // Validate uploaded files against allowed image extensions & MIME types
  if (logoImage && typeof logoImage === 'object' && typeof logoImage.name === 'string' && logoImage.size > 0) {
    if (!validateAndGetImageExt(logoImage)) {
      return c.text('Invalid logo image format. Allowed formats: PNG, JPG, JPEG, WEBP', 400);
    }
  }
  if (qrisImage && typeof qrisImage === 'object' && typeof qrisImage.name === 'string' && qrisImage.size > 0) {
    if (!validateAndGetImageExt(qrisImage)) {
      return c.text('Invalid QRIS image format. Allowed formats: PNG, JPG, JPEG, WEBP', 400);
    }
  }

  try {
    const mList = await db.select().from(merchants).where(eq(merchants.id, id));
    if (mList.length === 0) {
      return c.text('Merchant not found', 404);
    }
    const currentMerchant = mList[0];

    let fileUrl = currentMerchant.qrisImageUrl;
    let finalQrisPayload = qrisPayload || currentMerchant.qrisPayload;
    let finalLogoUrl = currentMerchant.logoUrl;

    if (logoImage && typeof logoImage === 'object' && typeof logoImage.name === 'string' && logoImage.size > 0) {
      const tempDir = './static/uploads';
      await Deno.mkdir(tempDir, { recursive: true });
      const logoExt = validateAndGetImageExt(logoImage)!;
      const logoFilePath = `${tempDir}/logo_${id}.${logoExt}`;
      finalLogoUrl = `/static/uploads/logo_${id}.${logoExt}`;
      const logoBytes = new Uint8Array(await logoImage.arrayBuffer());
      if (!hasValidImageMagicBytes(logoBytes, logoExt)) {
        return c.text('Invalid logo image content.', 400);
      }
      await Deno.writeFile(logoFilePath, logoBytes);
      console.log(`[Logo Edit] Successfully updated logo to ${logoFilePath}`);
    }

    if (qrisImage && typeof qrisImage === 'object' && typeof qrisImage.name === 'string' && qrisImage.size > 0) {
      const tempDir = './static/uploads';
      await Deno.mkdir(tempDir, { recursive: true });
      const ext = validateAndGetImageExt(qrisImage)!;
      const filePath = `${tempDir}/${id}.${ext}`;
      fileUrl = `/static/uploads/${id}.${ext}`;

      const qrisBytes = new Uint8Array(await qrisImage.arrayBuffer());
      if (!hasValidImageMagicBytes(qrisBytes, ext)) {
        return c.text('Invalid QRIS image content.', 400);
      }
      await Deno.writeFile(filePath, qrisBytes);

      // Decode QRIS payload automatically if payload wasn't manually typed
      if (!qrisPayload) {
        let decoded: string | null = null;
        try {
          decoded = await decodeQRISFromImage(filePath);
        } catch (err: any) {
          console.error(`[QRIS Decoder] Failed decoding edited image:`, err);
        }
        if (!decoded) {
          return c.redirect('/merchants?qris_error=' + encodeURIComponent('Gambar QRIS gagal dibaca. Mohon upload gambar QRIS yang lebih jelas/tanpa crop berlebih, atau tempelkan string Static QRIS Payload secara manual.'));
        }
        finalQrisPayload = decoded;
        console.log(`[QRIS Decoder] Successfully extracted QRIS payload from edited image: ${decoded}`);
      }
    } else if (qrisPayload && qrisPayload !== currentMerchant.qrisPayload) {
      finalQrisPayload = qrisPayload;
    }

    if (finalQrisPayload && finalQrisPayload !== currentMerchant.qrisPayload) {
      const inspection = inspectQRISPayload(finalQrisPayload);
      if (!inspection.valid) {
        return c.redirect('/merchants?qris_error=' + encodeURIComponent(`Payload QRIS tidak valid: ${inspection.errors.join(' ')}`));
      }
    }

    const rawSyncMode = String(body.syncMode || body.sync_mode || currentMerchant.syncMode || 'STANDARD').trim().toUpperCase();
    const nextSyncMode: 'STANDARD' | 'EXPRESS' = rawSyncMode === 'EXPRESS' ? 'EXPRESS' : 'STANDARD';
    const rawQrisMode = String(body.qrisMode || body.qris_mode || (currentMerchant as any).qrisMode || 'DYNAMIC').trim().toUpperCase();
    const nextQrisMode: 'DYNAMIC' | 'STATIC_WITH_AMOUNT' = rawQrisMode === 'STATIC_WITH_AMOUNT' ? 'STATIC_WITH_AMOUNT' : 'DYNAMIC';
    const modeChanged = nextSyncMode !== currentMerchant.syncMode;

    if (modeChanged) {
      await stopMerchantListener(id);
    }

    await db.update(merchants).set({
      name: name || currentMerchant.name,
      phoneNumber: phoneNumber || currentMerchant.phoneNumber,
      qrisImageUrl: fileUrl,
      qrisPayload: finalQrisPayload,
      logoUrl: finalLogoUrl,
      syncMode: nextSyncMode,
      qrisMode: nextQrisMode,
      ...(modeChanged ? { status: 'NEEDS_OTP' as const } : {}),
    }).where(eq(merchants.id, id));

  } catch (err: any) {
    console.error(`[API] Edit merchant failed for ${id}:`, err);
  }

  return c.redirect('/merchants');
});

// API: Add Merchant
app.post('/api/v1/merchants', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN']), async (c) => {
  const currentUser = (c as any).get('user') as UserSession;
  const body = await c.req.parseBody();
  const name = body.name ? String(body.name).trim() : '';
  const phoneNumber = ((body.phoneNumber || body.phone_number) ? String(body.phoneNumber || body.phone_number).trim() : '');
  const qrisImage = (body.qrisImage || body.qris_image) as File | undefined;
  const qrisPayload = ((body.qrisPayload || body.qris_payload) ? String(body.qrisPayload || body.qris_payload).trim() : '');
  const logoImage = (body.logoImage || body.logo_image) as File | undefined;

  if (!name) {
    return c.text('Merchant name is required', 400);
  }

  // Validate uploaded files against allowed image extensions & MIME types
  if (logoImage && typeof logoImage === 'object' && typeof logoImage.name === 'string' && logoImage.size > 0) {
    if (!validateAndGetImageExt(logoImage)) {
      return c.text('Invalid logo image format. Allowed formats: PNG, JPG, JPEG, WEBP', 400);
    }
  }
  if (qrisImage && typeof qrisImage === 'object' && typeof qrisImage.name === 'string' && qrisImage.size > 0) {
    if (!validateAndGetImageExt(qrisImage)) {
      return c.text('Invalid QRIS image format. Allowed formats: PNG, JPG, JPEG, WEBP', 400);
    }
  }

  const newId = `mrc_${name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString().slice(-4)}`;
  
  const tempDir = './static/uploads';
  await Deno.mkdir(tempDir, { recursive: true });

  let fileUrl: string = DEFAULT_MOCK_STATIC_QRIS;
  let finalQrisPayload = qrisPayload;

  if (qrisImage && typeof qrisImage === 'object' && typeof qrisImage.name === 'string' && qrisImage.size > 0) {
    const ext = validateAndGetImageExt(qrisImage)!;
    const filePath = `${tempDir}/${newId}.${ext}`;
    fileUrl = `/static/uploads/${newId}.${ext}`;

    const qrisBytes = new Uint8Array(await qrisImage.arrayBuffer());
    if (!hasValidImageMagicBytes(qrisBytes, ext)) {
      return c.text('Invalid QRIS image content.', 400);
    }
    await Deno.writeFile(filePath, qrisBytes);

    if (!finalQrisPayload) {
      let decoded: string | null = null;
      try {
        decoded = await decodeQRISFromImage(filePath);
      } catch (err: any) {
        console.error(`[QRIS Decoder] Failed decoding uploaded image:`, err);
      }
      if (!decoded) {
        return c.redirect('/merchants?qris_error=' + encodeURIComponent('Gambar QRIS gagal dibaca oleh sistem. Mohon upload gambar QRIS yang jelas atau tempelkan Static QRIS Payload secara manual.'));
      }
      finalQrisPayload = decoded;
      console.log(`[QRIS Decoder] Successfully extracted QRIS payload from image: ${decoded}`);
    }
  }

  // Fallback to default static QRIS only when neither image nor payload was supplied (e.g. API/test creation)
  if (!finalQrisPayload) {
    finalQrisPayload = DEFAULT_MOCK_STATIC_QRIS;
  } else {
    const inspection = inspectQRISPayload(finalQrisPayload);
    if (!inspection.valid) {
      return c.redirect('/merchants?qris_error=' + encodeURIComponent(`Payload QRIS tidak valid: ${inspection.errors.join(' ')}`));
    }
  }

  let logoUrl: string | null = null;
  if (logoImage && typeof logoImage === 'object' && typeof logoImage.name === 'string' && logoImage.size > 0) {
    const logoExt = validateAndGetImageExt(logoImage)!;
    const logoFilePath = `${tempDir}/logo_${newId}.${logoExt}`;
    logoUrl = `/static/uploads/logo_${newId}.${logoExt}`;
    const logoBytes = new Uint8Array(await logoImage.arrayBuffer());
    if (!hasValidImageMagicBytes(logoBytes, logoExt)) {
      return c.text('Invalid logo image content.', 400);
    }
    await Deno.writeFile(logoFilePath, logoBytes);
    console.log(`[Logo Upload] Successfully saved logo to ${logoFilePath}`);
  }

  const rawSyncMode = String(body.syncMode || body.sync_mode || 'STANDARD').trim().toUpperCase();
  const syncMode: 'STANDARD' | 'EXPRESS' = rawSyncMode === 'EXPRESS' ? 'EXPRESS' : 'STANDARD';
  const rawQrisMode = String(body.qrisMode || body.qris_mode || 'DYNAMIC').trim().toUpperCase();
  const qrisMode: 'DYNAMIC' | 'STATIC_WITH_AMOUNT' = rawQrisMode === 'STATIC_WITH_AMOUNT' ? 'STATIC_WITH_AMOUNT' : 'DYNAMIC';

  try {
    await db.insert(merchants).values({
      id: newId,
      name,
      phoneNumber,
      qrisImageUrl: fileUrl,
      qrisPayload: finalQrisPayload,
      logoUrl: logoUrl,
      sessionFilePath: `sessions/${newId}.json`,
      syncMode,
      qrisMode,
      status: 'NEEDS_OTP'
    });

    // If the creator is a REGIONAL_ADMIN, automatically map this new merchant to them!
    if (currentUser && currentUser.role === 'REGIONAL_ADMIN') {
      await db.insert(regionalAdminMerchants).values({
        userId: currentUser.id,
        merchantId: newId
      });
      console.log(`[DB] Auto-mapped merchant ${newId} to Regional Admin ${currentUser.id}`);
    }
  } catch (err: any) {
    console.error(`[DB] Failed to insert merchant ${newId}:`, err);
    return c.text(`Failed to create merchant: ${err.message}`, 500);
  }

  return c.redirect('/merchants');
});

// API: Resend Webhook success callback
app.post('/api/v1/transactions/:id/resend-webhook', requireRole(['SUPER_ADMIN', 'ADMIN']), async (c) => {
  await new Promise(resolve => setTimeout(resolve, 800));
  return c.json({ success: true });
});

// API: Clear all transaction invoices and mutations (SUPER_ADMIN ONLY)
app.delete('/api/v1/transactions/clear-all', requireRole(['SUPER_ADMIN']), async (c) => {
  try {
    await db.delete(invoices);
    await db.delete(mutations);
    console.log('[API] Super Admin cleared all transaction history (invoices and mutations).');
    return c.json({ success: true });
  } catch (err: any) {
    console.error('[API] Clear all transactions failed:', err);
    return c.json({ success: false, error: err.message });
  }
});

// API: Test Webhook dispatch trigger (with SSRF Guard and HMAC signature)
app.post('/api/v1/developer/test-webhook', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const body = await c.req.json();
  const url = body.url ? String(body.url).trim() : '';
  const secret = body.secret ? String(body.secret).trim() : '';
  
  if (!url || !isValidOutboundUrl(url)) {
    return c.json({ success: false, error: 'Invalid or prohibited outbound target webhook URL.' }, 400);
  }

  try {
    const payload = { event: 'webhook.test', timestamp: new Date().toISOString(), echo: 'QBiz Gateway Test Event' };
    const payloadStr = JSON.stringify(payload);
    
    // Optional HMAC signing for test payload if secret provided
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (secret) {
      const encoder = new TextEncoder();
      const cryptoKey = await crypto.subtle.importKey(
        "raw", 
        encoder.encode(secret), 
        { name: "HMAC", hash: "SHA-256" }, 
        false, 
        ["sign"]
      );
      const sigBuf = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(payloadStr));
      headers['X-QBiz-Signature'] = Array.from(new Uint8Array(sigBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
      headers['X-QBiz-Timestamp'] = Math.floor(Date.now() / 1000).toString();
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: payloadStr,
      redirect: 'error',
      signal: AbortSignal.timeout(5000)
    });
    return c.json({ success: true, status: res.status });
  } catch (err: any) {
    return c.json({ success: false, error: err.message });
  }
});

// API: Save Webhook Settings
app.post('/api/v1/developer/webhook', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const body = await c.req.parseBody();
  const webhookUrl = body.webhookUrl ? String(body.webhookUrl).trim() : '';
  const webhookSecret = body.webhookSecret ? String(body.webhookSecret).trim() : '';
  
  if (webhookUrl && !isValidOutboundUrl(webhookUrl)) {
    return c.text('Invalid or prohibited webhook destination URL.', 400);
  }

  try {
    await db.update(users).set({ webhookUrl: webhookUrl || null, webhookSecret: webhookSecret || null }).where(eq(users.id, user.id));
    return c.redirect('/developer');
  } catch (err: any) {
    return c.text(`Failed to save webhook settings: ${err.message}`, 500);
  }
});

// API: Regenerate Legacy API Key (Backward Compatibility)
app.post('/api/v1/developer/regenerate-key', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const randomBytes = new Uint8Array(16);
  crypto.getRandomValues(randomBytes);
  const hex = Array.from(randomBytes).map(b => b.toString(16).padStart(2, '0')).join('');
  const newKey = `qbiz_api_key_live_2026_${hex}`;
  
  try {
    const hashedKey = await hashApiKey(newKey);
    await db.update(users).set({ apiKey: hashedKey }).where(eq(users.id, user.id));
    return c.json({ success: true, apiKey: newKey });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// =========================================================================
// ENTERPRISE MULTI-API KEYS MANAGEMENT ENDPOINTS
// =========================================================================

// API: List Enterprise API Keys (JSON endpoint)
app.get('/api/v1/developer/keys', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const activeMerchant = (c as any).get('activeMerchant') as MerchantContext | null;
  const keys = await listApiKeys(user, activeMerchant?.id);
  return c.json({ success: true, keys, availableScopes: AVAILABLE_SCOPES });
});

// API: Create new Enterprise API Key
app.post('/api/v1/developer/keys', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const body = await c.req.json();
  const name = body.name as string;
  const merchantId = body.merchantId as string | null;
  const scopes = (body.scopes as string[]) || [];

  // Validate merchant scoping permission for merchant & regional admin users
  if (user.role === 'MERCHANT' || user.role === 'MERCHANT_EMPLOYEE') {
    if (merchantId === 'ALL' || (merchantId && merchantId !== user.merchantId)) {
      return c.json({ success: false, error: 'Cannot create API key for other merchant stores or global scope.' }, 403);
    }
  } else if (user.role === 'REGIONAL_ADMIN') {
    if (merchantId === 'ALL') {
      return c.json({ success: false, error: 'Regional Admins cannot create global (ALL) scoped API keys.' }, 403);
    }
    if (merchantId) {
      const allowed = await db.select().from(regionalAdminMerchants).where(
        and(
          eq(regionalAdminMerchants.userId, user.id),
          eq(regionalAdminMerchants.merchantId, merchantId)
        )
      );
      if (allowed.length === 0) {
        return c.json({ success: false, error: 'Forbidden: You do not manage this merchant store.' }, 403);
      }
    }
  }

  const result = await createApiKey({
    name,
    userId: user.id,
    merchantId: (merchantId === 'ALL' || !merchantId) ? null : merchantId,
    scopes
  });

  return c.json(result, result.success ? 200 : 400);
});

// API: Revoke Enterprise API Key
app.post('/api/v1/developer/keys/:id/revoke', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const id = c.req.param('id');
  const result = await revokeApiKey(id, user);
  return c.json(result, result.success ? 200 : 400);
});

// API: Delete Enterprise API Key
app.delete('/api/v1/developer/keys/:id', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const id = c.req.param('id');
  const result = await deleteApiKey(id, user);
  return c.json(result, result.success ? 200 : 400);
});

// =========================================================================
// ENTERPRISE MULTI-WEBHOOK REST API ENDPOINTS
// =========================================================================

// API: List Webhooks (JSON endpoint)
app.get('/api/v1/developer/webhooks', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const filterMerchantId = c.req.query('merchantId') || null;
  const list = await listWebhookEndpoints(user.id, user.role, user.merchantId, filterMerchantId);
  return c.json({ success: true, webhooks: list, availableEvents: AVAILABLE_WEBHOOK_EVENTS });
});

// API: Create new Webhook endpoint
app.post('/api/v1/developer/webhooks', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  try {
    const body = await c.req.json();
    const created = await createWebhookEndpoint({
      name: body.name,
      url: body.url,
      secret: body.secret,
      userId: user.id,
      userRole: user.role,
      userMerchantId: user.merchantId,
      merchantId: body.merchantId === 'ALL' || !body.merchantId ? null : body.merchantId,
      events: Array.isArray(body.events) ? body.events : ['payment.success'],
    });
    return c.json({ success: true, webhook: created });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

// API: Test Webhook Endpoint Dispatch
app.post('/api/v1/developer/webhooks/:id/test', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const webhookId = c.req.param('id');
  try {
    const result = await testWebhookEndpoint(webhookId, user.id, user.role, user.merchantId);
    return c.json(result);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

// API: Toggle Webhook Status (ACTIVE / PAUSED)
app.patch('/api/v1/developer/webhooks/:id', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const webhookId = c.req.param('id');
  try {
    const body = await c.req.json();
    const status = body.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE';
    const updated = await toggleWebhookStatus(webhookId, status, user.id, user.role, user.merchantId);
    return c.json({ success: true, webhook: updated });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

// API: Delete Webhook Endpoint
app.delete('/api/v1/developer/webhooks/:id', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const user = (c as any).get('user') as UserSession;
  const webhookId = c.req.param('id');
  try {
    await deleteWebhookEndpoint(webhookId, user.id, user.role, user.merchantId);
    return c.json({ success: true, message: 'Webhook deleted successfully' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

// =========================================================================
// API: Create dynamic invoices (REST call from POS client - uses API Bearer Key)
// =========================================================================
app.post('/api/v1/invoices', invoiceApiRateLimiter, async (c) => {
  const authHeader = c.req.header('Authorization');
  let isAuthorized = false;
  let authenticatedUserId: string | null = null;
  let authenticatedRole: string | null = null;
  let boundApiKeyMerchantId: string | null = null;
  let authenticatedMerchantId: string | null = null;
  
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const key = authHeader.substring(7);
    const keyVerify = await verifyApiKeyAndScope(key, 'invoices:create');
    
    if (keyVerify.isValid) {
      isAuthorized = true;
      authenticatedUserId = keyVerify.userId || null;
      authenticatedRole = keyVerify.userRole || null;
      boundApiKeyMerchantId = keyVerify.merchantId || null;
      authenticatedMerchantId = keyVerify.merchantId || null;
    } else {
      return c.json({ error: keyVerify.error || 'Unauthorized: Invalid API Key' }, 401);
    }
  } else {
    let session = (c as any).get('user');
    if (!session) {
      try {
        const sessionUserId = await getSignedCookie(c, COOKIE_SECRET, 'session');
        if (sessionUserId) {
          const userList = await db.select().from(users).where(eq(users.id, sessionUserId));
          if (userList.length > 0) {
            session = {
              id: userList[0].id,
              name: userList[0].name,
              email: userList[0].email,
              role: userList[0].role,
              merchantId: userList[0].merchantId
            };
          }
        }
      } catch (_e) {}
    }

    if (session) {
      isAuthorized = true;
      authenticatedUserId = session.id;
      authenticatedRole = session.role;
      authenticatedMerchantId = session.merchantId;
    }
  }

  if (!isAuthorized || !authenticatedUserId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const sysSettings = await getSystemSettings();
  if (sysSettings.maintenanceMode) {
    return c.json({ error: 'Service Unavailable: System is currently undergoing scheduled maintenance.' }, 503);
  }

  const body = await c.req.json();
  const orderId = body.order_id;
  const amount = Number(body.amount);
  const rawCallbackUrl = body.callback_url ? String(body.callback_url).trim() : null;
  const rawRedirectUrl = (body.redirect_url || body.redirectUrl) ? String(body.redirect_url || body.redirectUrl).trim() : null;

  if (rawCallbackUrl && !isValidOutboundUrl(rawCallbackUrl)) {
    return c.json({ error: 'Invalid or prohibited callback_url. Must be a valid public HTTP/HTTPS URL.' }, 400);
  }
  let redirectUrl: string | null = null;
  if (rawRedirectUrl) {
    try {
      const parsedRedirect = new URL(rawRedirectUrl);
      if (parsedRedirect.protocol !== 'http:' && parsedRedirect.protocol !== 'https:') {
        return c.json({ error: 'Invalid redirect_url protocol. Only http and https are allowed.' }, 400);
      }
      redirectUrl = rawRedirectUrl;
    } catch (_) {
      return c.json({ error: 'Invalid redirect_url format.' }, 400);
    }
  }
  const callbackUrl = rawCallbackUrl;
  
  // Scoped Merchant Resolution: If key is strictly bound to a merchant, auto-assign it!
  const rawMerchantId = body.merchant_id;
  const merchantId = boundApiKeyMerchantId || rawMerchantId;
  if (!merchantId) {
    return c.json({ error: 'merchant_id is required' }, 400);
  }

  // If the API Key was bound to a specific merchant, verify that the caller didn't pass a conflicting merchant_id
  if (boundApiKeyMerchantId && rawMerchantId && rawMerchantId !== boundApiKeyMerchantId) {
    return c.json({ 
      error: `Forbidden: This API Key is strictly scoped to merchant '${boundApiKeyMerchantId}' and cannot create invoices for '${rawMerchantId}'.` 
    }, 403);
  }

  // Role-based access validation for target merchant
  if (authenticatedRole === 'MERCHANT' || authenticatedRole === 'MERCHANT_EMPLOYEE') {
    if (merchantId !== authenticatedMerchantId && !boundApiKeyMerchantId) {
      return c.json({ error: 'Forbidden: You can only create invoices for your own merchant account' }, 403);
    }
  } else if (authenticatedRole === 'REGIONAL_ADMIN') {
    const mapping = await db.select()
      .from(regionalAdminMerchants)
      .where(and(
        eq(regionalAdminMerchants.userId, authenticatedUserId),
        eq(regionalAdminMerchants.merchantId, merchantId)
      ));
    if (mapping.length === 0) {
      return c.json({ error: 'Forbidden: You do not manage this merchant account' }, 403);
    }
  }

  let suffix = 1;
  try {
    const activePending = await db.select()
      .from(invoices)
      .where(and(
        eq(invoices.baseAmount, amount),
        eq(invoices.merchantId, merchantId),
        eq(invoices.status, 'PENDING')
      ));
    
    const usedSuffixes = new Set(activePending.map(inv => inv.uniqueCode));
    while (usedSuffixes.has(suffix)) {
      suffix++;
    }
  } catch (_e) {
    suffix = Math.floor(Math.random() * 999) + 1;
  }

  // Calculate Admin Fee if configured
  let adminFee = 0;
  if (body.admin_fee !== undefined && !isNaN(Number(body.admin_fee))) {
    adminFee = Math.max(0, Math.round(Number(body.admin_fee)));
  } else if (sysSettings.adminFeeType === 'FIXED') {
    adminFee = Math.max(0, Math.round(Number(sysSettings.adminFeeAmount) || 0));
  } else if (sysSettings.adminFeeType === 'PERCENTAGE') {
    adminFee = Math.max(0, Math.round((amount * (Number(sysSettings.adminFeeAmount) || 0)) / 100));
  }

  const totalAmount = amount + adminFee + suffix;
  const randomSuffix = Array.from(crypto.getRandomValues(new Uint8Array(12)))
    .map(b => b.toString(16).padStart(2, '0')).join('');
  const newInvoiceId = `inv_${Date.now()}_${randomSuffix}`;

  let dynamicQrisString = '';
  try {
    const expiryMinutes = body.expiry_minutes ? Number(body.expiry_minutes) : (sysSettings.invoiceExpiryMinutes || 15);
    const expiredAt = new Date(Date.now() + expiryMinutes * 60 * 1000);
    const isSandbox = (body.sandbox === true || body.isSandbox === true || Deno.env.get("SANDBOX_MODE") === "true");

    await db.insert(invoices).values({
      id: newInvoiceId,
      merchantId,
      userId: authenticatedUserId, // Save invoice creator
      orderId,
      baseAmount: amount,
      uniqueCode: suffix,
      adminFee,
      totalAmount,
      status: 'PENDING',
      callbackUrl,
      redirectUrl,
      customerName: body.customer_name || body.customerName || null,
      customerEmail: body.customer_email || body.customerEmail || null,
      customerPhone: body.customer_phone || body.customerPhone || null,
      items: body.items ? JSON.stringify(body.items) : null,
      expiredAt,
      isSandbox,
      clientDialect: 'QBIZ'
    });

    // Fetch the merchant to get their static QRIS payload
    const mList = await db.select().from(merchants).where(eq(merchants.id, merchantId));
    const staticPayload = (mList.length > 0 && mList[0].qrisPayload) 
      ? mList[0].qrisPayload 
      : DEFAULT_MOCK_STATIC_QRIS;
    const qrisMode = (mList.length > 0 && (mList[0] as any).qrisMode === 'STATIC_WITH_AMOUNT') ? 'STATIC_WITH_AMOUNT' : 'DYNAMIC';
    dynamicQrisString = generateDynamicQRIS(staticPayload, totalAmount, newInvoiceId, qrisMode);
  } catch (_e) {}

  if (dynamicQrisString) {
    sseBroker.publishTransactionUpdate({
      merchantId,
      invoiceId: newInvoiceId,
      orderId,
      amount: totalAmount,
      status: 'PENDING',
      timestamp: new Date().toISOString()
    });
  }

  const baseUrl = resolveBaseUrl(c);

  return c.json({
    success: true,
    invoice: {
      id: newInvoiceId,
      order_id: orderId,
      base_amount: amount,
      admin_fee: adminFee,
      unique_code: suffix,
      total_amount: totalAmount,
      status: 'PENDING',
      qris_payload: dynamicQrisString,
      checkout_url: `${baseUrl}/pay/${newInvoiceId}`,
      redirect_url: redirectUrl
    }
  });
});

// View: Secure Checkout Page
// API Sandbox simulation endpoint
app.post('/api/v1/sandbox/simulate-payment', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const currentUser = (c as any).get('user') as UserSession;
  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  try {
    const body = await c.req.json();
    const invoiceId = body.invoiceId;
    if (!invoiceId) {
      return c.json({ success: false, error: 'Invoice ID is required' }, 400);
    }

    const invList = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
    if (invList.length === 0) {
      return c.json({ success: false, error: 'Invoice not found' }, 404);
    }
    const invoice = invList[0];

    if (currentUser.role !== 'SUPER_ADMIN' && currentUser.role !== 'ADMIN') {
      const isAllowed = invoice.merchantId && (
        accessibleMerchants.some(m => m.id === invoice.merchantId) ||
        currentUser.merchantId === invoice.merchantId
      );
      if (!isAllowed) {
        return c.json({ success: false, error: 'Forbidden: Access denied to this invoice.' }, 403);
      }
    }

    const isSandboxGlobally = Deno.env.get("SANDBOX_MODE") === "true";
    if (!invoice.isSandbox && !isSandboxGlobally) {
      return c.json({ success: false, error: 'Payment simulation is only allowed for Sandbox invoices.' }, 400);
    }

    if (invoice.status !== 'PENDING') {
      return c.json({ success: false, error: `Invoice is already ${invoice.status}` }, 400);
    }

    const paidAt = new Date();
    await db.update(invoices)
      .set({
        status: 'PAID',
        paidAt
      })
      .where(eq(invoices.id, invoiceId));

    console.log(`[Sandbox] Invoice ${invoiceId} marked as PAID. Dispatching webhook...`);

    // 1. Dispatch webhook in the background
    dispatchWebhook(invoice, paidAt.toISOString()).catch(err => {
      console.error(`[Sandbox] Webhook dispatch error for invoice ${invoiceId}:`, err);
    });

    // 2. Dispatch Multi-Channel Notifications (Telegram, Discord, WhatsApp GOWA)
    if (invoice.merchantId) {
      dispatchMerchantNotifications(invoice.merchantId, invoice, paidAt.toISOString()).catch(err => {
        console.error(`[Sandbox] Notification dispatch error for invoice ${invoiceId}:`, err);
      });
    }

    // 3. Publish Real-time SSE Events (<50ms zero-latency sync)
    sseBroker.publishInvoiceUpdate({
      invoiceId: invoice.id,
      orderId: invoice.orderId,
      status: 'PAID',
      paidAt: paidAt.toISOString(),
      amount: invoice.totalAmount,
      redirectUrl: invoice.redirectUrl || null
    });

    if (invoice.merchantId) {
      sseBroker.publishTransactionUpdate({
        merchantId: invoice.merchantId,
        invoiceId: invoice.id,
        orderId: invoice.orderId,
        amount: invoice.totalAmount,
        status: 'PAID',
        timestamp: paidAt.toISOString()
      });
    }

    return c.json({ success: true, message: 'Simulated payment processed successfully.' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

app.get('/pay/:id', async (c) => {
  const id = c.req.param('id');
  try {
    const invList = await db.select().from(invoices).where(eq(invoices.id, id));
    if (invList.length === 0) {
      c.status(404);
      return c.render(
        <ErrorPage
          statusCode={404}
          title="Invoice Not Found"
          message="The requested payment invoice does not exist or has been removed."
          requestPath={c.req.path}
        />,
        { title: '404 Invoice Not Found' }
      );
    }
    const invoice = invList[0];
    
    const mrcList = await db.select().from(merchants).where(eq(merchants.id, invoice.merchantId || ''));
    if (mrcList.length === 0) {
      c.status(404);
      return c.render(
        <ErrorPage
          statusCode={404}
          title="Merchant Not Found"
          message="The merchant store associated with this invoice could not be found."
          requestPath={c.req.path}
        />,
        { title: '404 Merchant Not Found' }
      );
    }
    const merchant = mrcList[0];

    // Generate Dynamic QRIS payload
    const staticPayload = merchant.qrisPayload ? merchant.qrisPayload : DEFAULT_MOCK_STATIC_QRIS;
    const qrisMode = (merchant as any).qrisMode === 'STATIC_WITH_AMOUNT' ? 'STATIC_WITH_AMOUNT' : 'DYNAMIC';
    const dynamicQrisString = generateDynamicQRIS(staticPayload, invoice.totalAmount, invoice.id, qrisMode);

    // Generate QR code SVG with standard 2-module quiet zone for cross-bank scanner reliability
    const qrSvgHtml = await QRCode.toString(dynamicQrisString, { 
      type: 'svg', 
      margin: 2,
      errorCorrectionLevel: 'M'
    });

    // Render Checkout Page with standard HTML5 DOCTYPE
    return c.html(
      "<!DOCTYPE html>\n" +
      renderToString(
        <CheckoutPage 
          invoice={{
            id: invoice.id,
            orderId: invoice.orderId,
            baseAmount: invoice.baseAmount,
            uniqueCode: invoice.uniqueCode,
            adminFee: (invoice as any).adminFee || 0,
            totalAmount: invoice.totalAmount,
            status: invoice.status,
            expiredAt: invoice.expiredAt.toISOString(),
            customerName: invoice.customerName || '',
            customerEmail: invoice.customerEmail || '',
            customerPhone: invoice.customerPhone || '',
            items: invoice.items || '[]',
            isSandbox: invoice.isSandbox
          }}
          merchant={{
            name: merchant.name,
            logoUrl: merchant.logoUrl
          }}
          qrSvgHtml={qrSvgHtml}
        />
      )
    );
  } catch (err: any) {
    console.error('[PAY_ROUTE_ERROR]', err);
    return c.text('Internal Server Error: ' + err.message, 500);
  }
});

// API: Get Invoice Status (For Checkout Polling)
app.get('/api/v1/invoices/:id/status', invoiceStatusRateLimiter, async (c) => {
  const id = c.req.param('id');
  if (!id) {
    return c.json({ error: 'Invoice ID is required' }, 400);
  }
  try {
    const invList = await db.select().from(invoices).where(eq(invoices.id, id));
    if (invList.length === 0) {
      return c.json({ error: 'Invoice not found' }, 404);
    }
    const invoice = invList[0];
    
    // Check if expired and update database dynamically
    let status = invoice.status;
    let matchedGofoodTxId: string | null = (invoice as any).gofoodTransactionId || null;

    // Active Reconciliation: If invoice is still PENDING, check if a matching mutation has arrived in DB
    if (status === 'PENDING' && invoice.merchantId) {
      console.log(`[Status Check] Polling invoice ${invoice.id} for Rp ${invoice.totalAmount} (merchant: ${invoice.merchantId})`);
      // Trigger instant active scraping of transactions DOM table before checking
      try {
        await syncMerchantMutations(invoice.merchantId);
      } catch (_syncErr) {}

      const matchedMutations = await db.select()
        .from(mutations)
        .where(
          and(
            eq(mutations.merchantId, invoice.merchantId),
            or(
              eq(mutations.rawAmount, invoice.totalAmount),
              eq(mutations.rawAmount, invoice.totalAmount * 100),
              // Support recovering from historical /100 division bug (e.g. 5001 saved as 50)
              eq(mutations.rawAmount, Math.round(invoice.totalAmount / 100))
            ),
            eq(mutations.isMatched, false)
          )
        );

      console.log(`[Status Check] Result: ${matchedMutations.length} matching mutations found in DB.`);

      if (matchedMutations.length > 0) {
        const mut = matchedMutations[0];
        matchedGofoodTxId = mut.id;
        console.log(`[Status Reconciliation] Matched mutation ${mut.id} for invoice ${invoice.id}! Marking as PAID.`);
        
        status = 'PAID';
        const paidAt = new Date();
        await db.update(invoices).set({ status: 'PAID', paidAt, gofoodTransactionId: mut.id }).where(eq(invoices.id, id));
        await db.update(mutations).set({ isMatched: true, invoiceId: id, rawAmount: invoice.totalAmount }).where(eq(mutations.id, mut.id));

        // 1. Dispatch POS Webhook
        if (invoice.callbackUrl) {
          dispatchWebhook({ ...invoice, gofoodTransactionId: mut.id }, mut.transactionTime).catch(() => {});
        }

        // 2. Dispatch Enterprise Webhooks
        dispatchWebhooksForInvoice({ ...invoice, gofoodTransactionId: mut.id }, 'payment.success', mut.transactionTime).catch(err => {
          console.error('[Status Reconciliation] Webhooks error:', err);
        });

        // 3. Dispatch Multi-Channel Notifications
        dispatchMerchantNotifications(invoice.merchantId, { ...invoice, gofoodTransactionId: mut.id }, mut.transactionTime).catch(err => {
          console.error('[Status Reconciliation] Notif error:', err);
        });

        // 4. Publish Real-time SSE Events
        sseBroker.publishInvoiceUpdate({
          invoiceId: invoice.id,
          orderId: invoice.orderId,
          status: 'PAID',
          paidAt: paidAt.toISOString(),
          amount: invoice.totalAmount,
          redirectUrl: invoice.redirectUrl || null
        });

        sseBroker.publishTransactionUpdate({
          merchantId: invoice.merchantId,
          invoiceId: invoice.id,
          orderId: invoice.orderId,
          amount: invoice.totalAmount,
          status: 'PAID',
          timestamp: mut.transactionTime
        });
      }
    }

    if (status === 'PENDING' && new Date() > invoice.expiredAt) {
      status = 'EXPIRED';
      await db.update(invoices).set({ status: 'EXPIRED' }).where(eq(invoices.id, id));
    }

    return c.json({ 
      status, 
      gofoodTransactionId: matchedGofoodTxId,
      redirectUrl: invoice.redirectUrl || null
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// API: Manual Invoice Reconciliation (Force Match via GoBiz Transaction ID or Instant Confirm)
app.post('/api/v1/invoices/:id/reconcile', async (c) => {
  const id = c.req.param('id');

  // authMiddleware skips /api/v1/invoices/*, so explicitly enforce session & role authorization here
  let currentUser = (c as any).get('user') as UserSession | undefined;
  if (!currentUser) {
    try {
      const sessionUserId = await getSignedCookie(c, COOKIE_SECRET, 'session');
      if (sessionUserId) {
        const userList = await db.select().from(users).where(eq(users.id, sessionUserId));
        if (userList.length > 0) {
          currentUser = {
            id: userList[0].id,
            name: userList[0].name,
            email: userList[0].email,
            role: userList[0].role as UserSession['role'],
            merchantId: userList[0].merchantId
          };
        }
      }
    } catch (_e) {}
  }

  if (!currentUser) {
    return c.json({ success: false, error: 'Unauthorized' }, 401);
  }

  if (!['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT'].includes(currentUser.role)) {
    return c.json({ success: false, error: 'Forbidden' }, 403);
  }

  try {
    const invList = await db.select().from(invoices).where(eq(invoices.id, id));
    if (invList.length === 0) {
      return c.json({ success: false, error: 'Invoice not found' }, 404);
    }
    const invoice = invList[0];

    if (currentUser.role === 'MERCHANT') {
      if (!invoice.merchantId || invoice.merchantId !== currentUser.merchantId) {
        return c.json({ success: false, error: 'Forbidden: Access denied to this invoice.' }, 403);
      }
    } else if (currentUser.role === 'REGIONAL_ADMIN') {
      if (!invoice.merchantId) {
        return c.json({ success: false, error: 'Forbidden: Access denied to this invoice.' }, 403);
      }
      const mapping = await db.select()
        .from(regionalAdminMerchants)
        .where(and(
          eq(regionalAdminMerchants.userId, currentUser.id),
          eq(regionalAdminMerchants.merchantId, invoice.merchantId)
        ));
      if (mapping.length === 0) {
        return c.json({ success: false, error: 'Forbidden: Access denied to this invoice.' }, 403);
      }
    }

    if (invoice.status === 'PAID') {
      return c.json({ success: true, message: 'Invoice already PAID', invoice });
    }

    let body: any = {};
    try {
      body = await c.req.json();
    } catch (_) {}

    const rawGofoodId = body.gofood_transaction_id || body.transaction_id || body.id;
    let txId = rawGofoodId ? String(rawGofoodId).trim() : `manual_${invoice.id}_${Date.now()}`;
    if (rawGofoodId && !txId.startsWith('QRIS-') && !txId.startsWith('mut_') && !txId.startsWith('manual_')) {
      txId = `QRIS-${txId}`;
    }

    const paidAt = new Date();
    const txTime = paidAt.toISOString();

    // 1. Record or update mutation
    const existingMut = await db.select().from(mutations).where(eq(mutations.id, txId));
    if (existingMut.length > 0) {
      await db.update(mutations).set({
        isMatched: true,
        invoiceId: invoice.id,
        rawAmount: invoice.totalAmount
      }).where(eq(mutations.id, txId));
    } else {
      await db.insert(mutations).values({
        id: txId,
        merchantId: invoice.merchantId,
        rawAmount: invoice.totalAmount,
        transactionTime: txTime,
        isMatched: true,
        invoiceId: invoice.id
      });
    }

    // 2. Mark invoice as PAID
    await db.update(invoices).set({
      status: 'PAID',
      paidAt,
      gofoodTransactionId: txId
    }).where(eq(invoices.id, invoice.id));

    const updatedInvoice = {
      ...invoice,
      status: 'PAID' as const,
      paidAt,
      gofoodTransactionId: txId
    };

    // 3. Dispatch POS Webhook
    if (invoice.callbackUrl) {
      dispatchWebhook(updatedInvoice, txTime).catch(err => {
        console.error(`[Manual Reconcile] Webhook dispatch error:`, err);
      });
    }

    // 4. Dispatch Multi-Webhooks
    dispatchWebhooksForInvoice(updatedInvoice, 'payment.success', txTime).catch(err => {
      console.error(`[Manual Reconcile] Multi-webhook error:`, err);
    });

    // 5. Dispatch Notifications
    if (invoice.merchantId) {
      dispatchMerchantNotifications(invoice.merchantId, updatedInvoice, txTime).catch(err => {
        console.error(`[Manual Reconcile] Notification error:`, err);
      });
    }

    // 6. SSE Realtime Broadcast
    sseBroker.publishInvoiceUpdate({
      invoiceId: invoice.id,
      orderId: invoice.orderId,
      status: 'PAID',
      paidAt: txTime,
      amount: invoice.totalAmount,
      redirectUrl: invoice.redirectUrl || null
    });

    if (invoice.merchantId) {
      sseBroker.publishTransactionUpdate({
        merchantId: invoice.merchantId,
        invoiceId: invoice.id,
        orderId: invoice.orderId,
        amount: invoice.totalAmount,
        status: 'PAID',
        timestamp: txTime
      });
    }

    console.log(`[Manual Reconcile] Invoice ${invoice.id} successfully reconciled with GoFood ID ${txId}.`);
    return c.json({
      success: true,
      message: 'Invoice successfully reconciled and marked as PAID.',
      invoice: updatedInvoice
    });
  } catch (err: any) {
    console.error(`[Manual Reconcile] Error:`, err);
    return c.json({ success: false, error: err.message }, 500);
  }
});

// API: SSE Live Invoice Status Stream (Real-Time Zero-Polling for /pay/:id)
app.get('/api/v1/invoices/:id/sse', async (c) => {
  const id = c.req.param('id');
  if (!id) {
    return c.text('Invoice ID is required', 400);
  }

  const invList = await db.select().from(invoices).where(eq(invoices.id, id));
  if (invList.length === 0) {
    return c.text('Invoice not found', 404);
  }
  const invoice = invList[0];

  return streamSSE(c, async (stream) => {
    // 1. Immediately emit current status
    let currentStatus = invoice.status;
    if (currentStatus === 'PENDING' && new Date() > invoice.expiredAt) {
      currentStatus = 'EXPIRED';
      await db.update(invoices).set({ status: 'EXPIRED' }).where(eq(invoices.id, id));
    }

    await stream.writeSSE({
      event: 'status',
      data: JSON.stringify({
        invoiceId: invoice.id,
        orderId: invoice.orderId,
        status: currentStatus,
        paidAt: invoice.paidAt ? invoice.paidAt.toISOString() : null,
        totalAmount: invoice.totalAmount,
        redirectUrl: invoice.redirectUrl || null
      })
    });

    if (currentStatus === 'PAID' || currentStatus === 'EXPIRED') {
      return;
    }

    // 2. Subscribe to SSE broker for real-time payment updates
    const unsubscribe = sseBroker.subscribeInvoice(id, async (event) => {
      try {
        await stream.writeSSE({
          event: 'status',
          data: JSON.stringify(event)
        });
      } catch (_e) {
        unsubscribe();
      }
    });

    // 3. Keep-alive heartbeat every 15s to keep connection open through proxies
    const heartbeat = setInterval(async () => {
      try {
        await stream.writeSSE({ event: 'ping', data: 'heartbeat' });
      } catch (_e) {
        clearInterval(heartbeat);
        unsubscribe();
      }
    }, 15000);

    stream.onAbort(() => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
});

// API: SSE Live Store Transactions Stream (For Cashier / Transactions Page)
app.get('/api/v1/transactions/sse', async (c) => {
  const user = (c as any).get('user') as UserSession | undefined;
  if (!user) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const accessibleMerchants = ((c as any).get('accessibleMerchants') as MerchantContext[]) || [];
  let merchantId = c.req.query('merchantId');

  // Enforce Tenant Boundaries & Wildcard Authorization
  if (!merchantId || merchantId === '*') {
    if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
      const active = (c as any).get('activeMerchant') as MerchantContext | null;
      merchantId = active?.id || user.merchantId || undefined;
      if (!merchantId) {
        return c.json({ error: 'Forbidden: No assigned merchant store found' }, 403);
      }
    } else {
      merchantId = '*';
    }
  } else if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    const isAllowed = accessibleMerchants.some(m => m.id === merchantId) || (user.merchantId === merchantId);
    if (!isAllowed) {
      return c.json({ error: 'Forbidden: Access denied to merchant store transactions' }, 403);
    }
  }

  return streamSSE(c, async (stream) => {
    // Subscribe to SSE broker for transactions
    const unsubscribe = sseBroker.subscribeTransactions(merchantId!, async (event) => {
      try {
        await stream.writeSSE({
          event: 'transaction',
          data: JSON.stringify(event)
        });
      } catch (_e) {
        unsubscribe();
      }
    });

    // Keep-alive heartbeat
    const heartbeat = setInterval(async () => {
      try {
        await stream.writeSSE({ event: 'ping', data: 'heartbeat' });
      } catch (_e) {
        clearInterval(heartbeat);
        unsubscribe();
      }
    }, 15000);

    stream.onAbort(() => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
});

// Server Uptime Tracker
const SERVER_START_TIME = Date.now();

// API: System Health & Diagnostics (Observability for Proxmox, Docker, Uptime Kuma)
const handleHealthCheck = async (c: any) => {
  const uptimeSeconds = Math.floor((Date.now() - SERVER_START_TIME) / 1000);
  
  // Test Database connectivity & measure latency
  let dbStatus = 'disconnected';
  let dbLatencyMs = -1;
  try {
    const dbStart = Date.now();
    await db.execute(sql`SELECT 1`);
    dbLatencyMs = Date.now() - dbStart;
    dbStatus = 'connected';
  } catch (err: any) {
    dbStatus = 'error: ' + (err.message || 'connection failed');
  }

  // Active listener workers status (Standard Puppeteer + Express Direct API)
  const activeWorkerIds: string[] = [];
  try {
    for (const [key, val] of activeListeners.entries()) {
      if (!key.startsWith('auth_') && (val?.status === 'ACTIVE' || val?.browser)) {
        activeWorkerIds.push(key);
      }
    }
    for (const key of activeDirectListeners.keys()) {
      if (!activeWorkerIds.includes(key)) {
        activeWorkerIds.push(`${key}:express`);
      }
    }
  } catch (_) {}

  // Memory usage metrics
  let memoryStats: Record<string, any> = {};
  try {
    if (typeof Deno !== 'undefined' && Deno.memoryUsage) {
      const mem = Deno.memoryUsage();
      memoryStats = {
        rss_mb: Math.round(mem.rss / (1024 * 1024)),
        heap_total_mb: Math.round(mem.heapTotal / (1024 * 1024)),
        heap_used_mb: Math.round(mem.heapUsed / (1024 * 1024)),
      };
    }
  } catch (_) {}

  const isHealthy = dbStatus === 'connected';

  return c.json({
    status: isHealthy ? 'healthy' : 'degraded',
    version: 'v1.4.7',
    timestamp: new Date().toISOString(),
    uptime_seconds: uptimeSeconds,
    database: {
      status: dbStatus,
      latency_ms: dbLatencyMs
    },
    listeners: {
      active_count: activeWorkerIds.length,
      merchants: activeWorkerIds
    },
    memory: memoryStats
  }, isHealthy ? 200 : 503);
};

app.get('/api/v1/health', handleHealthCheck);
app.get('/health', handleHealthCheck);

const ALLOWED_SDK_FILES = new Set([
  'qbiz.go',
  'qbiz.ts',
  'qbiz.php',
  'qbiz-node.js',
  'qbiz.py',
  'qbiz.dart',
  'QBizClient.java',
  'qbiz.rs',
]);

app.get('/developer/sdk/:filename', requireRole(['SUPER_ADMIN', 'ADMIN', 'REGIONAL_ADMIN', 'MERCHANT']), async (c) => {
  const filename = c.req.param('filename');
  if (!ALLOWED_SDK_FILES.has(filename)) {
    c.status(404);
    return c.render(
      <ErrorPage statusCode={404} title="SDK File Not Found" requestPath={c.req.path} />,
      { title: '404 Not Found' }
    );
  }
  const content = await Deno.readTextFile(`./sdk/${filename}`);
  c.header('Content-Type', 'text/plain; charset=utf-8');
  c.header('Content-Disposition', `attachment; filename="${filename}"`);
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Cache-Control', 'private, max-age=300');
  return c.body(content);
});

// Global 404 Not Found Handler
app.notFound((c) => {
  if (wantsJson(c)) {
    return c.json({ success: false, error: 'Not Found', status: 404 }, 404);
  }
  c.status(404);
  return c.render(
    <ErrorPage statusCode={404} requestPath={c.req.path} />,
    { title: '404 Not Found' }
  );
});

// Global Unhandled Error Handler (500 / 503 / HTTP status)
app.onError((err, c) => {
  console.error('[App Error]', err);
  const rawStatus = (err as any)?.status;
  const statusCode = typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  if (wantsJson(c)) {
    return c.json(
      {
        success: false,
        error: statusCode >= 500 ? 'Internal Server Error' : (err.message || 'Request Error'),
        status: statusCode,
      },
      statusCode as any
    );
  }
  c.status(statusCode as any);
  return c.render(
    <ErrorPage
      statusCode={statusCode}
      message={statusCode >= 500 ? undefined : err.message}
      requestPath={c.req.path}
    />,
    { title: `${statusCode} Error` }
  );
});

// Start Deno Serve (Only when run directly as main script)
if (import.meta.main) {
  Deno.serve({ port: 8000 }, (req, info) => app.fetch(req, { remoteAddr: info.remoteAddr }));
}
