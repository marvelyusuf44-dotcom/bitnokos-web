import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import {
  addActivity,
  addNotification,
  computeOrderPricing,
  creditDepositAtomically,
  debitWalletForOrderAtomically,
  generateId,
  generateReferralCode,
  loadStore,
  refundOrderAtomically,
  saveStore,
  toPublicUser,
} from './server/store.ts';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAdmin,
  requireAuth,
  signAuthToken,
  verifyAdminPasscode,
  verifyPassword,
} from './server/auth.ts';
import { supplierAdapter } from './server/suppliers/buynokos.adapter.ts';
import {
  checkBuyNokosDepositStatus,
  createBuyNokosDeposit,
  fetchBuyNokosDepositInfo,
  getPaymentGatewayStatus,
  verifyBuyNokosWebhookSignature,
} from './server/payments/qris.adapter.ts';
import {
  getTelegramBotStatus,
  notifyAdminDepositConfirmed,
  notifyAdminDepositCreated,
  notifyChannelDepositCompleted,
  notifyChannelOrderCompleted,
  sendTelegramTest,
  startTelegramCallbackPolling,
} from './server/telegram.ts';
import type { OrderStatus, TicketStatus } from './server/types.ts';

const PORT = Number(process.env.PORT ?? 3000);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ORDER_STATUSES = new Set<OrderStatus>(['active', 'completed', 'cancelled', 'expired']);
const TICKET_STATUSES = new Set<TicketStatus>(['open', 'answered', 'closed']);
const TICKET_CATEGORIES = new Set(['order', 'deposit', 'referral', 'account', 'other']);

const authAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests = 20, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    authAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

function safeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const visible = local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, Math.min(6, local.length - 2)))}@${domain}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Capture raw body strictly for payment webhook HMAC verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf-8');
      },
    }),
  );

  // Basic security headers (no X-Frame-Options so AI Studio iframe works cleanly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/public/config', (_req, res) => {
    const store = loadStore();
    const hasAdmin = store.users.some((u) => u.role === 'admin');
    const adminPasscodeRequired = Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE ?? '').trim());
    const supplier = supplierAdapter.getStatus();
    const payment = getPaymentGatewayStatus();
    const depositMode = store.settings.depositMode === 'auto' ? 'auto' : 'manual';
    const manualDepositReady = Boolean(
      (store.settings.manualDanaNumber && store.settings.manualDanaNumber.trim()) ||
        (store.settings.manualQrisImage && store.settings.manualQrisImage.trim()),
    );
    res.json({
      brandName: store.settings.brandName,
      announcement: store.settings.announcement,
      telegramSupport: store.settings.telegramSupport,
      maintenanceMode: store.settings.maintenanceMode,
      referralEnabled: store.settings.referralEnabled,
      referralBonusType: store.settings.referralBonusType,
      referralBonusValue: store.settings.referralBonusValue,
      referralMinDeposit: store.settings.referralMinDeposit,
      adminInitialized: hasAdmin,
      adminPasscodeRequired,
      catalogReady: Boolean(supplier.connected),
      orderLiveEnabled: Boolean(supplier.orderLiveEnabled),
      paymentLiveEnabled:
        depositMode === 'manual'
          ? manualDepositReady
          : Boolean(payment.apiKeyConfigured && payment.liveEnabled),
      depositMode,
      manualDepositReady,
    });
  });

  // ---- Authentication ----
  app.post('/api/auth/register', (req, res) => {
    const ip = req.ip ?? 'unknown';
    if (!checkRateLimit(`reg:${ip}`, 15)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan pendaftaran. Coba beberapa saat lagi.' });
      return;
    }
    const name = safeString(req.body?.name, 80);
    const email = safeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const referralCodeInput = safeString(req.body?.referralCode, 32).toUpperCase();

    if (name.length < 2) {
      res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Format email tidak valid.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password minimal 8 karakter dan maksimal 128 karakter.' });
      return;
    }

    const store = loadStore();
    if (store.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk.' });
      return;
    }

    let referredBy: string | null = null;
    if (referralCodeInput) {
      const referrer = store.users.find((u) => u.referralCode === referralCodeInput);
      if (referrer) {
        referredBy = referrer.id;
      } else {
        res.status(400).json({ error: 'Kode referral tidak ditemukan.' });
        return;
      }
    }

    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    let referralCode = generateReferralCode(name);
    while (store.users.some((u) => u.referralCode === referralCode)) {
      referralCode = generateReferralCode(name);
    }

    const newUser = {
      id: generateId('usr'),
      name,
      email,
      role: 'customer' as const,
      status: 'active' as const,
      passwordSalt: salt,
      passwordHash: hash,
      balance: 0,
      bonusBalance: 0,
      referralCode,
      referredBy,
      language: 'id' as const,
      createdAt: now,
      lastLoginAt: now,
    };

    store.users.push(newUser);
    addActivity(store, newUser.id, 'Pendaftaran Akun', `Akun dibuat dengan email ${email}`);
    addNotification(
      store,
      newUser.id,
      'Selamat datang di BitNokos',
      'Akun Anda aktif. Konfigurasikan integrasi supplier dan payment gateway untuk mulai bertransaksi.',
    );

    if (referredBy) {
      addNotification(
        store,
        referredBy,
        'Pengguna Referral Baru',
        `${name} bergabung menggunakan kode referral Anda. Bonus akan tercatat otomatis setelah deposit terverifikasi.`,
      );
    }

    saveStore(store);
    const token = signAuthToken(newUser.id, newUser.role);
    res.status(201).json({ token, user: toPublicUser(newUser) });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip ?? 'unknown';
    if (!checkRateLimit(`login:${ip}`, 25)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Tunggu 1 menit.' });
      return;
    }
    const email = safeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!EMAIL_REGEX.test(email) || !password) {
      res.status(400).json({ error: 'Email dan password wajib diisi.' });
      return;
    }

    const store = loadStore();
    const user = store.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Email atau password salah.' });
      return;
    }
    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh administrator.' });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    addActivity(store, user.id, 'Masuk ke Akun', 'Login berhasil ke dashboard BitNokos');
    saveStore(store);

    const token = signAuthToken(user.id, user.role);
    res.json({ token, user: toPublicUser(user) });
  });

  app.post('/api/auth/bootstrap-admin', (req, res) => {
    const ip = req.ip ?? 'unknown';
    if (!checkRateLimit(`bootstrap:${ip}`, 10)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan.' });
      return;
    }
    const store = loadStore();
    const existingAdmin = store.users.some((u) => u.role === 'admin');
    if (existingAdmin) {
      res.status(403).json({ error: 'Akun administrator sudah diinisialisasi dan tidak dapat diklaim ulang.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE ?? '').trim();
    if (envPasscode) {
      const provided = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      if (!verifyAdminPasscode(provided)) {
        res.status(403).json({ error: 'Passcode bootstrap administrator tidak valid.' });
        return;
      }
    }

    const name = safeString(req.body?.name, 80);
    const email = safeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Nama administrator minimal 2 karakter.' });
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Format email tidak valid.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password administrator minimal 8 karakter.' });
      return;
    }
    if (store.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar sebagai pelanggan.' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    const adminUser = {
      id: generateId('adm'),
      name,
      email,
      role: 'admin' as const,
      status: 'active' as const,
      passwordSalt: salt,
      passwordHash: hash,
      balance: 0,
      bonusBalance: 0,
      referralCode: generateReferralCode('ADMIN'),
      referredBy: null,
      language: 'id' as const,
      createdAt: now,
      lastLoginAt: now,
    };

    store.users.push(adminUser);
    addActivity(store, adminUser.id, 'Inisialisasi Admin', 'Akun administrator pertama diklaim');
    addNotification(
      store,
      adminUser.id,
      'Panel Admin BitNokos Aktif',
      'Anda dapat mengatur markup, referral, tiket bantuan, dan memantau transaksi secara read-only.',
    );
    saveStore(store);

    const token = signAuthToken(adminUser.id, adminUser.role);
    res.status(201).json({ token, user: toPublicUser(adminUser) });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const email = safeString(req.body?.email, 160).toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
      return;
    }
    res.status(501).json({
      configured: false,
      error:
        'Layanan pengiriman email reset password (SMTP / Firebase Auth) belum dikonfigurasi pada server ini. Silakan hubungi administrator melalui kontak Telegram resmi.',
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const user = req.authUser!;
    const unreadNotifications = store.notifications.filter((n) => n.userId === user.id && !n.read).length;
    res.json({
      user: toPublicUser(user),
      unreadNotifications,
    });
  });

  // ---- Profile & Settings ----
  app.patch('/api/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const user = store.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const name = safeString(req.body?.name, 80);
    const language = req.body?.language === 'en' ? 'en' : req.body?.language === 'id' ? 'id' : user.language;

    if (req.body?.name !== undefined) {
      if (name.length < 2) {
        res.status(400).json({ error: 'Nama minimal 2 karakter.' });
        return;
      }
      user.name = name;
    }
    user.language = language;
    addActivity(store, user.id, 'Perbarui Profil', `Profil diperbarui (bahasa: ${language.toUpperCase()})`);
    saveStore(store);

    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/profile/password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword || newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
      return;
    }

    const store = loadStore();
    const user = store.users.find((u) => u.id === req.authUser!.id);
    if (!user || !verifyPassword(currentPassword, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Password saat ini tidak sesuai.' });
      return;
    }

    const { salt, hash } = hashPassword(newPassword);
    user.passwordSalt = salt;
    user.passwordHash = hash;
    addActivity(store, user.id, 'Ubah Password', 'Password akun berhasil diperbarui');
    addNotification(store, user.id, 'Password diperbarui', 'Password akun Anda baru saja diubah.');
    saveStore(store);

    res.json({ ok: true });
  });

  // ---- Dashboard Summary ----
  app.get('/api/dashboard/summary', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const user = req.authUser!;
    const userOrders = store.orders.filter((o) => o.userId === user.id);
    const userDeposits = store.deposits.filter((d) => d.userId === user.id);
    const notifications = store.notifications.filter((n) => n.userId === user.id).slice(0, 15);

    const activeOrders = userOrders.filter((o) => o.status === 'active').length;
    const completedOrders = userOrders.filter((o) => o.status === 'completed').length;
    const cancelledOrders = userOrders.filter((o) => o.status === 'cancelled').length;
    const expiredOrders = userOrders.filter((o) => o.status === 'expired').length;
    const totalDepositPaid = userDeposits
      .filter((d) => d.status === 'completed' && d.credited)
      .reduce((sum, d) => sum + d.amount, 0);

    // Last 7 days transaction trend computed strictly from actual orders
    const days: { date: string; label: string; orders: number; spend: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date();
      dt.setHours(0, 0, 0, 0);
      dt.setDate(dt.getDate() - i);
      const isoPrefix = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('id-ID', { weekday: 'short' });
      const matching = userOrders.filter((o) => o.createdAt.startsWith(isoPrefix));
      days.push({
        date: isoPrefix,
        label,
        orders: matching.length,
        spend: matching.reduce((sum, o) => sum + o.totalPrice, 0),
      });
    }

    res.json({
      user: toPublicUser(user),
      stats: {
        balance: user.balance,
        bonusBalance: user.bonusBalance,
        activeOrders,
        completedOrders,
        cancelledOrders,
        expiredOrders,
        totalOrders: userOrders.length,
        totalDepositPaid,
        unreadNotifications: store.notifications.filter((n) => n.userId === user.id && !n.read).length,
      },
      trend: days,
      recentOrders: userOrders.slice(0, 5),
      notifications,
      supplierStatus: supplierAdapter.getStatus(),
      paymentStatus: getPaymentGatewayStatus(),
      settings: {
        announcement: store.settings.announcement,
        telegramSupport: store.settings.telegramSupport,
        markupType: store.settings.markupType,
        markupValue: store.settings.markupValue,
      },
    });
  });

  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const list = store.notifications.filter((n) => n.userId === req.authUser!.id).slice(0, 50);
    res.json({ notifications: list });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    for (const n of store.notifications) {
      if (n.userId === req.authUser!.id) {
        n.read = true;
      }
    }
    saveStore(store);
    res.json({ ok: true });
  });

  app.get('/api/activities', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const list = store.activities.filter((a) => a.userId === req.authUser!.id).slice(0, 50);
    res.json({ activities: list });
  });

  // ---- Supplier Adapter Routes (BuyNokos Server 2) ----
  app.get('/api/supplier/status', requireAuth, (_req, res) => {
    res.json(supplierAdapter.getStatus());
  });

  app.get('/api/supplier/services', requireAuth, async (req, res) => {
    const countryId = safeString(req.query.country_id ?? req.query.countryId, 32);
    const platformId = safeString(req.query.platform_id ?? req.query.platformId, 32);
    if (countryId && platformId) {
      const products = await supplierAdapter.getProducts(countryId, platformId);
      res.status(products.ok ? 200 : 502).json(products);
      return;
    }
    const search = safeString(req.query.search, 64);
    const result = await supplierAdapter.getServices(search || undefined);
    res.status(result.ok ? 200 : 502).json(result);
  });

  app.get('/api/supplier/countries', requireAuth, async (req, res) => {
    const serviceCode = safeString(req.query.serviceCode, 64);
    const result = await supplierAdapter.getCountries(serviceCode || undefined);
    res.status(result.ok ? 200 : 502).json(result);
  });

  app.get('/api/supplier/operators', requireAuth, async (req, res) => {
    const countryId = safeString(req.query.country_id ?? req.query.countryId ?? req.query.countryCode, 32);
    const platformId = safeString(req.query.platform_id ?? req.query.platformId ?? req.query.serviceCode, 32);
    const result = await supplierAdapter.getOperators(countryId, platformId);
    res.status(result.ok ? 200 : 502).json(result);
  });

  app.get('/api/supplier/products', requireAuth, async (req, res) => {
    const countryId = safeString(req.query.country_id ?? req.query.countryId ?? req.query.countryCode, 32);
    const platformId = safeString(req.query.platform_id ?? req.query.platformId ?? req.query.serviceCode, 32);
    const result = await supplierAdapter.getProducts(countryId, platformId);
    res.status(result.ok ? 200 : 502).json(result);
  });

  // ---- Orders ----
  app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const statusParam = safeString(req.query.status, 24);
    let orders = store.orders.filter((o) => o.userId === req.authUser!.id);
    if (statusParam && statusParam !== 'all' && ORDER_STATUSES.has(statusParam as OrderStatus)) {
      orders = orders.filter((o) => o.status === statusParam);
    }
    res.json({
      orders,
      supplierStatus: supplierAdapter.getStatus(),
    });
  });

  app.get('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find(
      (o) => o.id === req.params.id && (o.userId === req.authUser!.id || req.authUser!.role === 'admin'),
    );
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }
    res.json({ order });
  });

  app.post('/api/orders', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};

    const toPosInt = (v: unknown): number | undefined => {
      const n = Number(v);
      return Number.isInteger(n) && n > 0 ? n : undefined;
    };

    const countryId = toPosInt(body.country_id ?? body.countryId);
    const platformId = toPosInt(body.platform_id ?? body.platformId);
    const operatorId = toPosInt(body.operator_id ?? body.operatorId);
    const productId = toPosInt(body.product_id ?? body.productId);
    const priceVal = Number(body.price);
    const price = Number.isFinite(priceVal) && priceVal > 0 ? Math.round(priceVal) : undefined;

    const serviceName = safeString(body.service_name ?? body.serviceName, 100);
    const countryName = safeString(body.country_name ?? body.countryName, 80);
    const serviceCode = safeString(body.serviceCode ?? (platformId ? String(platformId) : ''), 64);
    const countryCode = safeString(body.countryCode ?? (countryId ? String(countryId) : ''), 64);
    const operatorCode = safeString(body.operatorCode ?? (operatorId ? String(operatorId) : ''), 64);
    const quantity = body.quantity === undefined ? 1 : Number(body.quantity);

    if (!productId && !(countryId && (platformId || serviceName))) {
      res.status(400).json({
        error:
          'Wajib mengirim country_id beserta platform_id atau service_name (atau product_id yang valid dari /services).',
      });
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      res.status(400).json({ error: 'Jumlah nomor harus bilangan bulat antara 1 hingga 10.' });
      return;
    }

    // Pre-check customer internal wallet balance before creating a live order
    const preStore = loadStore();
    const preUser = preStore.users.find((u) => u.id === req.authUser!.id);
    const liveOrderEnabled = Boolean(supplierAdapter.getStatus().orderLiveEnabled);
    if (liveOrderEnabled) {
      const currentBalance = preUser?.balance ?? 0;
      if (price) {
        const expected = computeOrderPricing(
          price,
          preStore.settings.markupType,
          preStore.settings.markupValue,
        );
        if (currentBalance < expected.totalPrice) {
          res.status(402).json({
            error: `Saldo BitNokos tidak mencukupi. Dibutuhkan Rp ${expected.totalPrice.toLocaleString('id-ID')}, saldo Anda Rp ${currentBalance.toLocaleString('id-ID')}. Silakan deposit terlebih dahulu.`,
            code: 'INSUFFICIENT_BALANCE',
          });
          return;
        }
      } else if (currentBalance <= 0) {
        res.status(402).json({
          error: 'Saldo BitNokos Anda Rp 0. Silakan deposit terlebih dahulu sebelum memesan nomor.',
          code: 'INSUFFICIENT_BALANCE',
        });
        return;
      }
    }

    const result = await supplierAdapter.createOrder({
      serviceCode: serviceCode || serviceName,
      countryCode: countryCode || countryName,
      operatorCode,
      quantity: 1,
      countryId,
      platformId,
      operatorId,
      productId,
      serviceName: serviceName || undefined,
      countryName: countryName || undefined,
      price,
    });

    if (!result.ok || !result.data) {
      const httpStatus =
        result.code === 'ORDER_LIVE_DISABLED'
          ? 403
          : result.code === 'SUPPLIER_NOT_CONNECTED'
            ? 503
            : 502;
      res.status(httpStatus).json({
        error: result.message,
        code: result.code,
        connected: result.connected,
      });
      return;
    }

    const internalOrderId = generateId('ord');
    const now = new Date().toISOString();
    const pricingStore = loadStore();
    const pricing = computeOrderPricing(
      result.data.price,
      pricingStore.settings.markupType,
      pricingStore.settings.markupValue,
    );

    // Atomically debit the customer's internal BitNokos wallet for the final order total
    const debitRes = debitWalletForOrderAtomically({
      userId: req.authUser!.id,
      orderRef: result.data.orderId,
      internalOrderId,
      amount: pricing.totalPrice,
    });

    const store = loadStore();
    const orderRecord = {
      id: internalOrderId,
      userId: req.authUser!.id,
      supplierOrderId: result.data.orderId,
      provider: 'buynokos',
      serviceCode: serviceCode || String(platformId ?? productId ?? ''),
      serviceName: serviceName || 'Layanan BitNokos',
      countryCode: countryCode || String(countryId ?? ''),
      countryName: countryName || 'Negara Pilihan',
      operatorCode: operatorCode || String(operatorId ?? ''),
      operatorName: operatorId ? `Operator #${operatorId}` : 'Auto Termurah',
      phoneNumber: result.data.phone,
      otpCode: null,
      basePrice: pricing.basePrice,
      markupAmount: pricing.markupAmount,
      totalPrice: pricing.totalPrice,
      status: 'active' as OrderStatus,
      canResend: false,
      canCancel: true,
      charged: debitRes.ok,
      chargedAmount: debitRes.ok ? pricing.totalPrice : 0,
      refunded: false,
      refundedAt: null,
      expiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
      createdAt: now,
      updatedAt: now,
    };

    if (!debitRes.ok) {
      // Price exceeded customer balance mid-flight: attempt immediate cancel & keep audit record
      orderRecord.status = 'cancelled';
      orderRecord.canCancel = false;
      store.orders.unshift(orderRecord);
      saveStore(store);
      await supplierAdapter.cancelOrder(result.data.orderId).catch(() => null);
      res.status(402).json({
        error: debitRes.error || 'Saldo BitNokos tidak mencukupi untuk harga akhir pesanan ini.',
        code: 'INSUFFICIENT_BALANCE',
      });
      return;
    }

    store.orders.unshift(orderRecord);
    addActivity(
      store,
      req.authUser!.id,
      'Pesanan Nomor Dibuat',
      `Order ${orderRecord.supplierOrderId} · ${orderRecord.serviceName} · ${orderRecord.phoneNumber} · -Rp ${pricing.totalPrice.toLocaleString('id-ID')}`,
    );
    saveStore(store);

    // Return the customer's internal BitNokos balance (never leak admin upstream wallet balance)
    res.status(201).json({
      success: true,
      order: orderRecord,
      order_id: result.data.orderId,
      phone: result.data.phone,
      price: pricing.totalPrice,
      balance: debitRes.balanceAfter,
    });
  });

  const resendCooldownMap = new Map<string, number>();
  const cancelCooldownUntilMap = new Map<string, number>();

  app.post('/api/orders/:id/check-otp', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.id && o.userId === req.authUser!.id);
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }
    const result = await supplierAdapter.checkOtp(order.supplierOrderId);
    if (result.ok && result.data) {
      let changed = false;
      let justCompleted = false;
      if (result.data.otpCode && result.data.otpCode !== order.otpCode) {
        order.otpCode = result.data.otpCode;
        changed = true;
      }
      if (
        (result.data.status === 'completed' || result.data.status === 'cancelled' || result.data.status === 'expired') &&
        order.status !== result.data.status
      ) {
        if (result.data.status === 'completed') {
          justCompleted = true;
        }
        order.status = result.data.status;
        order.canResend = false;
        order.canCancel = false;
        changed = true;
      } else if (order.status === 'active' && order.otpCode) {
        const notExpired = Date.now() < new Date(order.expiresAt).getTime();
        if (order.canResend !== notExpired) {
          order.canResend = notExpired;
          changed = true;
        }
        if (order.canCancel) {
          order.canCancel = false;
          changed = true;
        }
      } else if (order.status === 'active' && !order.otpCode) {
        const notExpired = Date.now() < new Date(order.expiresAt).getTime();
        if (order.canCancel !== notExpired) {
          order.canCancel = notExpired;
          changed = true;
        }
      }
      if (changed) {
        order.updatedAt = new Date().toISOString();
        saveStore(store);
        if (justCompleted) {
          notifyChannelOrderCompleted(store.settings, order, {
            name: req.authUser!.name,
            email: req.authUser!.email,
          });
        }
      }
      if ((order.status === 'cancelled' || order.status === 'expired') && !order.otpCode) {
        const refundRes = refundOrderAtomically({
          orderId: order.id,
          reason: order.status,
        });
        if (refundRes.refunded) {
          const freshStore = loadStore();
          const freshOrder = freshStore.orders.find((o) => o.id === order.id) ?? order;
          res.status(200).json({
            ...result,
            order: freshOrder,
            refunded: true,
            refundAmount: refundRes.refundAmount,
            balance: refundRes.balanceAfter,
          });
          return;
        }
      }
    }
    res.status(result.ok ? 200 : 502).json({ ...result, order });
  });

  app.post('/api/orders/:id/resend-otp', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.id && o.userId === req.authUser!.id);
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    if (order.status !== 'active') {
      res.status(410).json({
        ok: false,
        message: 'Pesanan sudah tidak aktif. Silakan buat pesanan baru.',
        data: { orderId: order.supplierOrderId, expired: true },
        order,
      });
      return;
    }

    if (Date.now() >= new Date(order.expiresAt).getTime()) {
      order.status = 'expired';
      order.canResend = false;
      order.canCancel = false;
      order.updatedAt = new Date().toISOString();
      saveStore(store);
      if (!order.otpCode) {
        refundOrderAtomically({ orderId: order.id, reason: 'expired' });
      }
      res.status(410).json({
        ok: false,
        message: 'Masa aktif nomor sudah lewat 20 menit. Silakan buat pesanan baru.',
        data: { orderId: order.supplierOrderId, expired: true },
        order,
      });
      return;
    }

    if (!order.otpCode) {
      res.status(400).json({
        ok: false,
        message: 'Kirim ulang hanya bisa dipakai setelah OTP pertama masuk.',
        data: { orderId: order.supplierOrderId, noOtp: true },
        order,
      });
      return;
    }

    const lastSent = resendCooldownMap.get(order.id) ?? 0;
    const elapsedMs = Date.now() - lastSent;
    if (elapsedMs < 10_000) {
      const waitSeconds = Math.max(1, Math.ceil((10_000 - elapsedMs) / 1000));
      res.status(429).json({
        ok: false,
        message: `Mohon tunggu ${waitSeconds} detik sebelum mengirim ulang OTP lagi.`,
        data: { orderId: order.supplierOrderId, cooldown: true, waitSeconds },
        order,
      });
      return;
    }

    const result = await supplierAdapter.resendOtp(order.supplierOrderId);
    if (result.ok) {
      resendCooldownMap.set(order.id, Date.now());
      res.status(200).json({ ...result, order, waitSeconds: 10 });
      return;
    }

    if (result.data?.expired) {
      order.status = 'expired';
      order.canResend = false;
      order.canCancel = false;
      order.updatedAt = new Date().toISOString();
      saveStore(store);
      if (!order.otpCode) {
        refundOrderAtomically({ orderId: order.id, reason: 'expired' });
      }
      res.status(410).json({ ...result, order });
      return;
    }

    if (result.data?.cooldown) {
      const wait = result.data.waitSeconds ?? 10;
      resendCooldownMap.set(order.id, Date.now() - (10_000 - wait * 1000));
      res.status(429).json({ ...result, order });
      return;
    }

    if (result.data?.noOtp) {
      res.status(400).json({ ...result, order });
      return;
    }

    res.status(502).json({ ...result, order });
  });

  app.post('/api/orders/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.id && o.userId === req.authUser!.id);
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    if (order.status !== 'active') {
      res.status(410).json({
        ok: false,
        message: 'Pesanan sudah tidak aktif sehingga tidak perlu dibatalkan lagi.',
        order,
      });
      return;
    }

    if (order.otpCode) {
      order.canCancel = false;
      order.updatedAt = new Date().toISOString();
      saveStore(store);
      res.status(400).json({
        ok: false,
        message: 'Pesanan tidak dapat dibatalkan karena kode OTP sudah masuk. Silakan gunakan kode OTP yang tersedia.',
        data: { orderId: order.supplierOrderId, hasOtp: true },
        order,
      });
      return;
    }

    const cooldownUntil = cancelCooldownUntilMap.get(order.id) ?? 0;
    if (Date.now() < cooldownUntil) {
      const waitSeconds = Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000));
      res.status(429).json({
        ok: false,
        message: `Pembatalan terlalu cepat. Mohon tunggu ${waitSeconds} detik lalu coba batalkan kembali.`,
        data: { orderId: order.supplierOrderId, cooldown: true, waitSeconds },
        order,
      });
      return;
    }

    const result = await supplierAdapter.cancelOrder(order.supplierOrderId);
    if (result.ok) {
      const now = new Date().toISOString();
      order.status = 'cancelled';
      order.canCancel = false;
      order.canResend = false;
      order.updatedAt = now;
      cancelCooldownUntilMap.delete(order.id);
      addActivity(
        store,
        req.authUser!.id,
        'Pesanan Dibatalkan',
        `Order ${order.supplierOrderId} dibatalkan sebelum OTP masuk`,
      );
      addNotification(
        store,
        req.authUser!.id,
        'Pesanan Dibatalkan',
        `Pesanan ${order.serviceName} (${order.phoneNumber}) berhasil dibatalkan.`,
      );
      saveStore(store);
      const refundRes = refundOrderAtomically({ orderId: order.id, reason: 'cancelled' });
      const freshStore = loadStore();
      const freshOrder = freshStore.orders.find((o) => o.id === order.id) ?? order;
      const freshOwner = freshStore.users.find((u) => u.id === req.authUser!.id);
      const message =
        refundRes.refunded && refundRes.refundAmount > 0
          ? `Pesanan berhasil dibatalkan. Saldo Rp ${refundRes.refundAmount.toLocaleString('id-ID')} telah dikembalikan ke akun BitNokos Anda.`
          : 'Pesanan berhasil dibatalkan.';
      // Do not expose internal merchant wallet balance from upstream API response
      res.status(200).json({
        ok: true,
        connected: result.connected,
        code: result.code,
        message,
        refunded: refundRes.refunded,
        refundAmount: refundRes.refundAmount,
        balance: freshOwner?.balance,
        data: { orderId: order.supplierOrderId },
        order: freshOrder,
      });
      return;
    }

    if (result.data?.cooldown) {
      const waitSeconds = Math.max(1, result.data.waitSeconds ?? 10);
      cancelCooldownUntilMap.set(order.id, Date.now() + waitSeconds * 1000);
      res.status(429).json({
        ok: false,
        connected: result.connected,
        code: result.code,
        message: result.message,
        data: { orderId: order.supplierOrderId, cooldown: true, waitSeconds },
        order,
      });
      return;
    }

    if (result.data?.hasOtp) {
      order.canCancel = false;
      order.updatedAt = new Date().toISOString();
      saveStore(store);
      res.status(400).json({
        ok: false,
        connected: result.connected,
        code: result.code,
        message: result.message,
        data: { orderId: order.supplierOrderId, hasOtp: true },
        order,
      });
      return;
    }

    res.status(502).json({
      ok: false,
      connected: result.connected,
      code: result.code,
      message: result.message,
      data: { orderId: order.supplierOrderId },
      order,
    });
  });

  function buildManualConfig(settings: ReturnType<typeof loadStore>['settings']) {
    const danaNumber = (settings.manualDanaNumber ?? '').trim();
    const danaName = (settings.manualDanaName ?? '').trim();
    const qrisImage = (settings.manualQrisImage ?? '').trim();
    const feeType: 'percentage' | 'fixed' = settings.manualFeeType === 'fixed' ? 'fixed' : 'percentage';
    const feeValueRaw = Number(settings.manualFeeValue);
    const feeValue = Number.isFinite(feeValueRaw) && feeValueRaw > 0 ? feeValueRaw : 0;
    const rawInstructions = (settings.manualInstructions ?? '').trim();
    const cleanInstructions =
      !rawInstructions || /3 digit kode unik|dikonfirmasi admin|verifikasi admin/i.test(rawInstructions)
        ? 'Transfer sesuai total tagihan yang tertera lalu klik "Saya Sudah Transfer" dan cek status pembayaran.'
        : rawInstructions;
    return {
      configured: Boolean(danaNumber || qrisImage),
      danaNumber,
      danaName,
      qrisImage,
      minAmount: Number(settings.manualMinDeposit) > 0 ? Number(settings.manualMinDeposit) : 10000,
      maxAmount: Number(settings.manualMaxDeposit) > 0 ? Number(settings.manualMaxDeposit) : 5000000,
      expiryMinutes: Number(settings.manualExpiryMinutes) > 0 ? Number(settings.manualExpiryMinutes) : 60,
      feeType,
      feeValue,
      instructions: cleanInstructions,
    };
  }

  function computeManualFee(amount: number, feeType: 'percentage' | 'fixed', feeValue: number): number {
    if (!Number.isFinite(feeValue) || feeValue <= 0 || !Number.isFinite(amount) || amount <= 0) return 0;
    if (feeType === 'fixed') return Math.round(feeValue);
    return Math.round((amount * feeValue) / 100);
  }

  // ---- Deposits (Manual DANA/QRIS + Optional Automated Gateway) ----
  app.get('/api/deposits/info', requireAuth, async (_req, res) => {
    const store = loadStore();
    const depositMode = store.settings.depositMode === 'auto' ? 'auto' : 'manual';
    const manualConfig = buildManualConfig(store.settings);
    const paymentStatus = getPaymentGatewayStatus();

    if (depositMode === 'manual') {
      res.json({
        depositMode,
        manualConfig,
        paymentStatus,
        info: null,
      });
      return;
    }

    if (!paymentStatus.apiKeyConfigured) {
      res.json({
        depositMode,
        manualConfig,
        paymentStatus,
        info: null,
      });
      return;
    }

    const result = await fetchBuyNokosDepositInfo();
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        depositMode,
        manualConfig,
        paymentStatus,
        info: null,
      });
      return;
    }

    res.json({
      depositMode,
      manualConfig,
      paymentStatus,
      info: result.info,
    });
  });

  function expireOverdueDeposits(store: ReturnType<typeof loadStore>): boolean {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let changed = false;
    for (const d of store.deposits) {
      if (d.status !== 'pending' || d.credited) continue;
      if (!d.expiredAt) continue;
      const expMs = new Date(d.expiredAt).getTime();
      if (!Number.isNaN(expMs) && nowMs >= expMs) {
        d.status = 'expired';
        d.updatedAt = nowIso;
        changed = true;
      }
    }
    return changed;
  }

  app.get('/api/deposits', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    if (expireOverdueDeposits(store)) {
      saveStore(store);
    }
    const deposits = store.deposits
      .filter((d) => d.userId === req.authUser!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const ledger = store.walletLedger
      .filter((l) => l.userId === req.authUser!.id)
      .slice(0, 50);
    res.json({
      deposits,
      ledger,
      balance: req.authUser!.balance,
      paymentStatus: getPaymentGatewayStatus(),
    });
  });

  app.post('/api/deposits', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const rawAmount = Number(req.body?.amount);
    if (!Number.isInteger(rawAmount) || rawAmount <= 0 || rawAmount > 50_000_000) {
      res.status(400).json({ error: 'Nominal deposit harus bilangan bulat positif (maksimal Rp 50.000.000).' });
      return;
    }

    const initialStore = loadStore();
    const depositMode = initialStore.settings.depositMode === 'auto' ? 'auto' : 'manual';

    if (depositMode === 'manual') {
      const manualConfig = buildManualConfig(initialStore.settings);
      if (!manualConfig.configured) {
        res.status(503).json({
          error: 'Akun DANA / QRIS admin belum dikonfigurasi. Silakan hubungi admin terlebih dahulu.',
        });
        return;
      }
      if (rawAmount < manualConfig.minAmount) {
        res.status(400).json({
          error: `Nominal deposit minimal Rp ${manualConfig.minAmount.toLocaleString('id-ID')}.`,
        });
        return;
      }
      if (rawAmount > manualConfig.maxAmount) {
        res.status(400).json({
          error: `Nominal deposit maksimal Rp ${manualConfig.maxAmount.toLocaleString('id-ID')}.`,
        });
        return;
      }

      const requestedChannel = safeString(req.body?.channel, 16).toUpperCase();
      const canUseDana = Boolean(manualConfig.danaNumber);
      const canUseQris = Boolean(manualConfig.qrisImage);
      const method: 'DANA' | 'QRIS' =
        requestedChannel === 'QRIS' && canUseQris
          ? 'QRIS'
          : requestedChannel === 'DANA' && canUseDana
            ? 'DANA'
            : canUseDana
              ? 'DANA'
              : 'QRIS';

      expireOverdueDeposits(initialStore);
      const feeAmount = computeManualFee(rawAmount, manualConfig.feeType, manualConfig.feeValue);
      const nowMs = Date.now();
      const now = new Date(nowMs).toISOString();
      const orderId = `BNKM-${nowMs.toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
      const expiredAt = new Date(nowMs + manualConfig.expiryMinutes * 60_000).toISOString();

      const record = {
        id: generateId('dep'),
        userId: req.authUser!.id,
        orderId,
        referenceId: orderId,
        amount: rawAmount,
        feeAmount,
        payAmount: rawAmount + feeAmount,
        uniqueCode: 0,
        qrImage: method === 'QRIS' ? manualConfig.qrisImage : null,
        method,
        provider: 'manual' as const,
        status: 'pending' as const,
        expiredAt,
        credited: false,
        creditedAt: null,
        creditedSource: null,
        verifiedByWebhook: false,
        webhookDeliveryId: null,
        senderNote: safeString(req.body?.senderNote, 160) || null,
        customerConfirmedAt: null,
        adminNote: null,
        reviewedBy: null,
        reviewedAt: null,
        lastCheckedAt: now,
        createdAt: now,
        updatedAt: now,
      };

      initialStore.deposits.unshift(record);
      addActivity(
        initialStore,
        req.authUser!.id,
        `Tagihan ${method} Manual Dibuat`,
        `Order ${record.orderId} · saldo Rp ${record.amount.toLocaleString('id-ID')} · transfer tepat Rp ${record.payAmount.toLocaleString('id-ID')}`,
      );
      saveStore(initialStore);
      notifyAdminDepositCreated(initialStore.settings, record, {
        name: req.authUser!.name,
        email: req.authUser!.email,
      });
      res.status(201).json({ deposit: record });
      return;
    }

    const paymentStatus = getPaymentGatewayStatus();
    if (!paymentStatus.apiKeyConfigured) {
      res.status(503).json({
        error: paymentStatus.message,
        paymentStatus,
      });
      return;
    }

    if (!paymentStatus.liveEnabled) {
      res.status(403).json({
        error: paymentStatus.message,
        paymentStatus,
      });
      return;
    }

    // Validate against live BuyNokos min/max rules when available
    const infoCheck = await fetchBuyNokosDepositInfo();
    if (infoCheck.ok) {
      if (!infoCheck.info.active) {
        res.status(503).json({ error: 'Metode pembayaran QRIS sedang tidak aktif sementara.' });
        return;
      }
      if (infoCheck.info.minAmount !== null && rawAmount < infoCheck.info.minAmount) {
        res.status(400).json({
          error: `Nominal deposit minimal Rp ${infoCheck.info.minAmount.toLocaleString('id-ID')}.`,
        });
        return;
      }
      if (infoCheck.info.maxAmount !== null && rawAmount > infoCheck.info.maxAmount) {
        res.status(400).json({
          error: `Nominal deposit maksimal Rp ${infoCheck.info.maxAmount.toLocaleString('id-ID')}.`,
        });
        return;
      }
    }

    const created = await createBuyNokosDeposit(rawAmount);
    if (!created.ok) {
      res.status(created.status).json({
        error: created.error,
        paymentStatus,
      });
      return;
    }

    const store = loadStore();
    const existing = store.deposits.find((d) => d.orderId === created.deposit.orderId);
    if (existing) {
      res.status(409).json({ error: 'Order deposit duplikat terdeteksi. Silakan muat ulang halaman.' });
      return;
    }

    const now = new Date().toISOString();
    const defaultExpiryMin =
      infoCheck.ok && infoCheck.info.expiryMinutes && infoCheck.info.expiryMinutes > 0
        ? infoCheck.info.expiryMinutes
        : 15;
    const resolvedExpiredAt =
      created.deposit.expiredAt ??
      new Date(Date.now() + defaultExpiryMin * 60_000).toISOString();

    const record = {
      id: generateId('dep'),
      userId: req.authUser!.id,
      orderId: created.deposit.orderId,
      referenceId: created.deposit.orderId,
      amount: created.deposit.amount,
      feeAmount: created.deposit.feeAmount,
      payAmount: created.deposit.payAmount,
      qrImage: created.deposit.qrImage,
      method: 'QRIS' as const,
      provider: 'buynokos' as const,
      status: 'pending' as const,
      expiredAt: resolvedExpiredAt,
      credited: false,
      creditedAt: null,
      creditedSource: null,
      verifiedByWebhook: false,
      webhookDeliveryId: null,
      lastCheckedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    store.deposits.unshift(record);
    addActivity(
      store,
      req.authUser!.id,
      'Tagihan QRIS Dibuat',
      `Order ${record.orderId} · nominal saldo Rp ${record.amount.toLocaleString('id-ID')} · bayar Rp ${record.payAmount.toLocaleString('id-ID')}`,
    );
    saveStore(store);

    res.status(201).json({ deposit: record });
  });

  app.get('/api/deposits/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const orderId = safeString(req.query.order_id, 128);
    if (!orderId) {
      res.status(400).json({ error: 'Parameter order_id wajib diisi.' });
      return;
    }

    const store = loadStore();
    const deposit = store.deposits.find((d) => d.orderId === orderId);
    if (!deposit) {
      res.status(404).json({ error: 'Transaksi deposit tidak ditemukan.' });
      return;
    }

    // Strict ownership enforcement: users may only view their own deposits
    if (deposit.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke transaksi deposit ini.' });
      return;
    }

    // If already terminal locally, return immediately without extra upstream calls
    if (deposit.status === 'completed' || deposit.status === 'expired' || deposit.status === 'cancelled') {
      const owner = store.users.find((u) => u.id === deposit.userId);
      res.json({ deposit, balance: owner?.balance ?? req.authUser!.balance });
      return;
    }

    // Manual DANA/QRIS deposits are verified by admin, never polled to BuyNokos
    if (deposit.provider === 'manual') {
      const nowMs = Date.now();
      const localExpMs = deposit.expiredAt ? new Date(deposit.expiredAt).getTime() : NaN;
      if (!Number.isNaN(localExpMs) && nowMs >= localExpMs && !deposit.credited && !deposit.customerConfirmedAt) {
        deposit.status = 'expired';
        deposit.updatedAt = new Date(nowMs).toISOString();
        saveStore(store);
      }
      const owner = store.users.find((u) => u.id === deposit.userId);
      res.json({ deposit, balance: owner?.balance ?? req.authUser!.balance });
      return;
    }

    const statusRes = await checkBuyNokosDepositStatus(orderId);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const localExpMs = deposit.expiredAt ? new Date(deposit.expiredAt).getTime() : NaN;
    const isPastExpiry = !Number.isNaN(localExpMs) && nowMs >= localExpMs;

    if (!statusRes.ok) {
      if (isPastExpiry && !deposit.credited) {
        deposit.status = 'expired';
        deposit.lastCheckedAt = now;
        deposit.updatedAt = now;
        saveStore(store);
        const owner = store.users.find((u) => u.id === deposit.userId);
        res.json({ deposit, balance: owner?.balance ?? req.authUser!.balance });
        return;
      }
      res.status(statusRes.status).json({ error: statusRes.error, deposit });
      return;
    }

    const official = statusRes.result;

    if (official.orderId !== deposit.orderId) {
      res.status(502).json({ error: 'ID tagihan pembayaran tidak sesuai.' });
      return;
    }

    if (official.status === 'completed') {
      const creditAmount = official.amount ?? deposit.amount;
      const creditResult = creditDepositAtomically({
        orderId: deposit.orderId,
        verifiedAmount: creditAmount,
        source: 'status_poll',
      });
      if (!creditResult.ok) {
        res.status(500).json({ error: creditResult.error ?? 'Gagal mengkreditkan saldo internal.' });
        return;
      }
      const freshStore = loadStore();
      const freshDeposit = freshStore.deposits.find((d) => d.orderId === deposit.orderId)!;
      const freshOwner = freshStore.users.find((u) => u.id === deposit.userId);
      res.json({
        deposit: freshDeposit,
        balance: freshOwner?.balance ?? req.authUser!.balance,
        alreadyCredited: creditResult.alreadyCredited,
      });
      return;
    }

    // Update non-crediting status transitions atomically (enforce local expiry if overdue)
    deposit.lastCheckedAt = now;
    if (official.expiredAt) {
      deposit.expiredAt = official.expiredAt;
    }
    const updatedExpMs = deposit.expiredAt ? new Date(deposit.expiredAt).getTime() : NaN;
    const overdue = !Number.isNaN(updatedExpMs) && nowMs >= updatedExpMs;

    if (official.status === 'expired' || official.status === 'cancelled') {
      deposit.status = official.status;
      deposit.updatedAt = now;
    } else if (overdue && !deposit.credited) {
      deposit.status = 'expired';
      deposit.updatedAt = now;
    }
    saveStore(store);

    const owner = store.users.find((u) => u.id === deposit.userId);
    res.json({
      deposit,
      balance: owner?.balance ?? req.authUser!.balance,
    });
  });

  app.post('/api/deposits/:orderId/confirm-transfer', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderId = safeString(req.params.orderId, 128);
    const senderNote = safeString(req.body?.senderNote, 160);
    const store = loadStore();
    const deposit = store.deposits.find((d) => d.orderId === orderId);
    if (!deposit) {
      res.status(404).json({ error: 'Transaksi deposit tidak ditemukan.' });
      return;
    }
    if (deposit.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke transaksi deposit ini.' });
      return;
    }
    if (deposit.provider !== 'manual') {
      res.status(400).json({ error: 'Konfirmasi manual hanya untuk deposit transfer DANA/QRIS.' });
      return;
    }
    if (deposit.credited || deposit.status === 'completed') {
      res.json({ deposit });
      return;
    }
    if (deposit.status === 'cancelled') {
      res.status(400).json({ error: 'Tagihan ini sudah dibatalkan. Silakan buat tagihan baru.' });
      return;
    }

    const now = new Date().toISOString();
    deposit.customerConfirmedAt = now;
    if (senderNote) {
      deposit.senderNote = senderNote;
    }
    deposit.status = 'pending';
    deposit.updatedAt = now;

    // Notify all admin accounts about pending transfer verification
    for (const u of store.users) {
      if (u.role === 'admin') {
        addNotification(
          store,
          u.id,
          'Konfirmasi Transfer Deposit',
          `${req.authUser!.name} mengonfirmasi transfer Rp ${deposit.payAmount.toLocaleString('id-ID')} (${deposit.method} · ${deposit.orderId}).`,
        );
      }
    }
    addActivity(
      store,
      req.authUser!.id,
      'Konfirmasi Transfer Deposit',
      `Order ${deposit.orderId} · pembayaran sedang diproses${senderNote ? ` · catatan: ${senderNote}` : ''}`,
    );
    saveStore(store);
    notifyAdminDepositConfirmed(store.settings, deposit, {
      name: req.authUser!.name,
      email: req.authUser!.email,
    });
    res.json({ deposit });
  });

  app.post('/api/deposits/:orderId/cancel', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const orderId = safeString(req.params.orderId, 128);
    const store = loadStore();
    const deposit = store.deposits.find((d) => d.orderId === orderId);
    if (!deposit) {
      res.status(404).json({ error: 'Transaksi deposit tidak ditemukan.' });
      return;
    }
    if (deposit.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke transaksi deposit ini.' });
      return;
    }
    if (deposit.provider !== 'manual') {
      res.status(400).json({ error: 'Hanya tagihan manual yang dapat dibatalkan langsung.' });
      return;
    }
    if (deposit.credited || deposit.status === 'completed') {
      res.status(400).json({ error: 'Tagihan yang sudah lunas tidak dapat dibatalkan.' });
      return;
    }
    deposit.status = 'cancelled';
    deposit.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ deposit });
  });

  // Official public BuyNokos webhook for deposit.completed
  app.post('/api/webhooks/buynokos', (req, res) => {
    const paymentStatus = getPaymentGatewayStatus();
    if (!paymentStatus.webhookReady) {
      res.status(503).json({ error: 'HOOK_SECRET belum dikonfigurasi pada server.' });
      return;
    }

    const rawBody = (req as Request & { rawBody?: string }).rawBody ?? '';
    const signatureHeader =
      typeof req.headers['x-buynokos-signature'] === 'string'
        ? req.headers['x-buynokos-signature']
        : undefined;
    const deliveryId =
      typeof req.headers['x-buynokos-delivery'] === 'string'
        ? req.headers['x-buynokos-delivery'].trim().slice(0, 160)
        : '';

    if (!verifyBuyNokosWebhookSignature(rawBody, signatureHeader)) {
      res.status(401).json({ error: 'Tanda tangan X-BuyNokos-Signature tidak valid.' });
      return;
    }

    const store = loadStore();
    if (deliveryId && store.processedWebhookDeliveries.includes(deliveryId)) {
      res.status(200).json({ ok: true, deduplicated: true });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const event = safeString(body.event, 64).toLowerCase();
    const dataObj =
      body.data && typeof body.data === 'object' && !Array.isArray(body.data)
        ? (body.data as Record<string, unknown>)
        : body;

    if (event !== 'deposit.completed') {
      if (deliveryId) {
        store.processedWebhookDeliveries.unshift(deliveryId);
        saveStore(store);
      }
      res.status(200).json({ ok: true, ignored: true });
      return;
    }

    const orderId = safeString(dataObj.order_id, 128);
    const status = safeString(dataObj.status, 32).toLowerCase();
    const webhookAmount = Number(dataObj.amount);

    if (!orderId) {
      res.status(400).json({ error: 'order_id wajib ada pada payload deposit.completed.' });
      return;
    }

    const deposit = store.deposits.find((d) => d.orderId === orderId);
    if (!deposit) {
      res.status(404).json({ error: 'order_id deposit tidak ditemukan.' });
      return;
    }

    if (status && status !== 'completed' && status !== 'paid') {
      res.status(400).json({ error: 'Status event deposit tidak valid.' });
      return;
    }

    const verifiedAmount = Number.isFinite(webhookAmount) && webhookAmount > 0 ? webhookAmount : deposit.amount;
    const creditResult = creditDepositAtomically({
      orderId,
      verifiedAmount,
      source: 'webhook',
      deliveryId: deliveryId || null,
    });

    if (!creditResult.ok) {
      res.status(500).json({ error: creditResult.error ?? 'Gagal memproses kredit webhook.' });
      return;
    }

    if (!creditResult.alreadyCredited) {
      const freshStore = loadStore();
      const freshDeposit = freshStore.deposits.find((d) => d.orderId === orderId);
      const owner = freshDeposit ? freshStore.users.find((u) => u.id === freshDeposit.userId) : undefined;
      if (freshDeposit) {
        notifyChannelDepositCompleted(freshStore.settings, freshDeposit, {
          name: owner?.name,
          email: owner?.email,
        });
      }
    }

    res.status(200).json({ ok: true, alreadyCredited: creditResult.alreadyCredited });
  });

  // ---- Referral ----
  app.get('/api/referral', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const user = req.authUser!;
    const joinedUsers = store.users
      .filter((u) => u.referredBy === user.id)
      .map((u) => ({
        id: u.id,
        name: u.name,
        emailMasked: maskEmail(u.email),
        joinedAt: u.createdAt,
      }));
    const bonuses = store.referralBonuses.filter((b) => b.referrerUserId === user.id);

    res.json({
      referralCode: user.referralCode,
      bonusBalance: user.bonusBalance,
      joinedCount: joinedUsers.length,
      joinedUsers,
      bonuses,
      config: {
        enabled: store.settings.referralEnabled,
        bonusType: store.settings.referralBonusType,
        bonusValue: store.settings.referralBonusValue,
        minDeposit: store.settings.referralMinDeposit,
      },
    });
  });

  // ---- Support Tickets ----
  app.get('/api/tickets', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const tickets = store.tickets.filter((t) => t.userId === req.authUser!.id);
    res.json({ tickets });
  });

  app.post('/api/tickets', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const subject = safeString(req.body?.subject, 120);
    const category = safeString(req.body?.category, 24);
    const message = safeString(req.body?.message, 1500);

    if (subject.length < 4) {
      res.status(400).json({ error: 'Judul tiket minimal 4 karakter.' });
      return;
    }
    if (!TICKET_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Kategori tiket tidak valid.' });
      return;
    }
    if (message.length < 10) {
      res.status(400).json({ error: 'Deskripsi kendala minimal 10 karakter.' });
      return;
    }

    const store = loadStore();
    const user = req.authUser!;
    const now = new Date().toISOString();
    const ticket = {
      id: generateId('tkt'),
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      subject,
      category: category as 'order' | 'deposit' | 'referral' | 'account' | 'other',
      message,
      status: 'open' as const,
      replies: [],
      createdAt: now,
      updatedAt: now,
    };
    store.tickets.unshift(ticket);
    addActivity(store, user.id, 'Tiket Bantuan Dibuat', `Tiket ${ticket.id}: ${subject}`);
    saveStore(store);

    res.status(201).json({ ticket });
  });

  app.post('/api/tickets/:id/reply', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const message = safeString(req.body?.message, 1500);
    if (message.length < 2) {
      res.status(400).json({ error: 'Balasan tidak boleh kosong.' });
      return;
    }
    const store = loadStore();
    const ticket = store.tickets.find((t) => t.id === req.params.id && t.userId === req.authUser!.id);
    if (!ticket) {
      res.status(404).json({ error: 'Tiket tidak ditemukan.' });
      return;
    }
    if (ticket.status === 'closed') {
      res.status(400).json({ error: 'Tiket sudah ditutup.' });
      return;
    }
    const now = new Date().toISOString();
    ticket.replies.push({
      id: generateId('rpl'),
      authorId: req.authUser!.id,
      authorName: req.authUser!.name,
      authorRole: 'customer',
      message,
      createdAt: now,
    });
    ticket.status = 'open';
    ticket.updatedAt = now;
    saveStore(store);
    res.json({ ticket });
  });

  // ---- Admin Routes ----
  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
    const store = loadStore();
    const supplierBalance = await supplierAdapter.getBalance();
    const totalBalanceUsers = store.users.reduce((sum, u) => sum + u.balance, 0);
    const completedDeposits = store.deposits.filter((d) => d.status === 'completed' && d.credited);
    const totalDepositsPaid = completedDeposits.reduce((sum, d) => sum + d.amount, 0);
    const totalDepositsFee = completedDeposits.reduce((sum, d) => sum + (d.feeAmount || 0), 0);
    const completedOrders = store.orders.filter((o) => o.status === 'completed');
    const activeOrdersList = store.orders.filter((o) => o.status === 'active');
    const totalRevenue = completedOrders.reduce((sum, o) => sum + (o.totalPrice || 0), 0);
    const totalSupplierCost = completedOrders.reduce((sum, o) => sum + (o.basePrice || 0), 0);
    const grossProfit = Math.max(0, totalRevenue - totalSupplierCost);
    const totalReferralBonuses = store.referralBonuses.reduce((sum, b) => sum + b.amount, 0);
    const netProfit = grossProfit - totalReferralBonuses;
    const activeOrderEscrow = activeOrdersList.reduce((sum, o) => sum + (o.totalPrice || 0), 0);
    res.json({
      stats: {
        totalUsers: store.users.length,
        activeUsers: store.users.filter((u) => u.status === 'active').length,
        totalOrders: store.orders.length,
        completedOrdersCount: completedOrders.length,
        activeOrders: activeOrdersList.length,
        totalDepositsPaid,
        totalDepositsFee,
        pendingDeposits: store.deposits.filter((d) => d.status === 'pending').length,
        openTickets: store.tickets.filter((t) => t.status === 'open').length,
        totalUserBalances: totalBalanceUsers,
        totalReferralBonuses,
        totalRevenue,
        totalSupplierCost,
        grossProfit,
        netProfit,
        activeOrderEscrow,
      },
      supplierStatus: supplierAdapter.getStatus(),
      supplierBalance: supplierBalance.data,
      paymentStatus: getPaymentGatewayStatus(),
      telegramStatus: getTelegramBotStatus(),
      settings: store.settings,
      recentTickets: store.tickets.slice(0, 5),
      recentUsers: store.users.slice(-5).reverse().map(toPublicUser),
    });
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    const users = store.users.map((u) => ({
      ...toPublicUser(u),
      orderCount: store.orders.filter((o) => o.userId === u.id).length,
      referralCount: store.users.filter((x) => x.referredBy === u.id).length,
    }));
    res.json({ users });
  });

  app.patch('/api/admin/users/:id/status', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const targetId = req.params.id;
    const status = req.body?.status === 'suspended' ? 'suspended' : req.body?.status === 'active' ? 'active' : null;
    if (!status) {
      res.status(400).json({ error: 'Status harus active atau suspended.' });
      return;
    }
    if (targetId === req.authUser!.id) {
      res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun admin yang sedang digunakan.' });
      return;
    }

    const store = loadStore();
    const user = store.users.find((u) => u.id === targetId);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    user.status = status;
    addActivity(store, req.authUser!.id, 'Ubah Status Pengguna', `${user.email} -> ${status}`);
    saveStore(store);
    res.json({ user: toPublicUser(user) });
  });

  app.get('/api/admin/orders', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    const orders = store.orders.map((o) => {
      const owner = store.users.find((u) => u.id === o.userId);
      return {
        ...o,
        userName: owner?.name ?? 'Pengguna dihapus',
        userEmail: owner?.email ?? '-',
      };
    });
    res.json({ orders, readOnly: true, supplierStatus: supplierAdapter.getStatus() });
  });

  app.get('/api/admin/deposits', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    if (expireOverdueDeposits(store)) {
      saveStore(store);
    }
    const deposits = store.deposits
      .map((d) => {
        const owner = store.users.find((u) => u.id === d.userId);
        return {
          ...d,
          userName: owner?.name ?? 'Pengguna dihapus',
          userEmail: owner?.email ?? '-',
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({
      deposits,
      depositMode: store.settings.depositMode === 'auto' ? 'auto' : 'manual',
      readOnly: store.settings.depositMode === 'auto',
      paymentStatus: getPaymentGatewayStatus(),
    });
  });

  app.post('/api/admin/deposits/:orderId/approve', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const orderId = safeString(req.params.orderId, 128);
    const adminNote = safeString(req.body?.adminNote, 240);
    const store = loadStore();
    const deposit = store.deposits.find((d) => d.orderId === orderId);
    if (!deposit) {
      res.status(404).json({ error: 'Transaksi deposit tidak ditemukan.' });
      return;
    }
    if (deposit.provider !== 'manual') {
      res.status(403).json({ error: 'Deposit gateway otomatis hanya diverifikasi oleh sistem/webhook.' });
      return;
    }
    if (deposit.status === 'cancelled') {
      res.status(400).json({ error: 'Deposit yang sudah ditolak/dibatalkan tidak dapat disetujui.' });
      return;
    }

    const creditRes = creditDepositAtomically({
      orderId: deposit.orderId,
      verifiedAmount: deposit.amount,
      source: 'admin_manual',
      reviewedBy: req.authUser!.email,
      adminNote: adminNote || 'Mutasi transfer DANA/QRIS terverifikasi',
    });
    if (!creditRes.ok) {
      res.status(500).json({ error: creditRes.error ?? 'Gagal menyetujui deposit.' });
      return;
    }

    const freshStore = loadStore();
    const freshDeposit = freshStore.deposits.find((d) => d.orderId === orderId)!;
    const owner = freshStore.users.find((u) => u.id === freshDeposit.userId);
    addActivity(
      freshStore,
      req.authUser!.id,
      'Setujui Deposit Manual',
      `Order ${freshDeposit.orderId} (${owner?.email ?? freshDeposit.userId}) · saldo +Rp ${freshDeposit.amount.toLocaleString('id-ID')}`,
    );
    saveStore(freshStore);
    if (!creditRes.alreadyCredited) {
      notifyChannelDepositCompleted(freshStore.settings, freshDeposit, {
        name: owner?.name,
        email: owner?.email,
      });
    }
    res.json({
      deposit: {
        ...freshDeposit,
        userName: owner?.name ?? 'Pengguna dihapus',
        userEmail: owner?.email ?? '-',
      },
      alreadyCredited: creditRes.alreadyCredited,
    });
  });

  app.post('/api/admin/deposits/:orderId/reject', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const orderId = safeString(req.params.orderId, 128);
    const adminNote = safeString(req.body?.adminNote, 240) || 'Transfer belum ditemukan pada mutasi DANA/QRIS.';
    const store = loadStore();
    const deposit = store.deposits.find((d) => d.orderId === orderId);
    if (!deposit) {
      res.status(404).json({ error: 'Transaksi deposit tidak ditemukan.' });
      return;
    }
    if (deposit.provider !== 'manual') {
      res.status(403).json({ error: 'Deposit gateway otomatis tidak dapat ditolak manual.' });
      return;
    }
    if (deposit.credited || deposit.status === 'completed') {
      res.status(400).json({ error: 'Deposit yang sudah dikreditkan tidak dapat ditolak.' });
      return;
    }
    const now = new Date().toISOString();
    deposit.status = 'cancelled';
    deposit.adminNote = adminNote;
    deposit.reviewedBy = req.authUser!.email;
    deposit.reviewedAt = now;
    deposit.updatedAt = now;

    addNotification(
      store,
      deposit.userId,
      'Deposit Belum Dapat Diverifikasi',
      `Tagihan ${deposit.orderId} ditolak oleh admin: ${adminNote}`,
    );
    addActivity(
      store,
      req.authUser!.id,
      'Tolak Deposit Manual',
      `Order ${deposit.orderId} · alasan: ${adminNote}`,
    );
    saveStore(store);
    const owner = store.users.find((u) => u.id === deposit.userId);
    res.json({
      deposit: {
        ...deposit,
        userName: owner?.name ?? 'Pengguna dihapus',
        userEmail: owner?.email ?? '-',
      },
    });
  });

  app.get('/api/admin/tickets', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    res.json({ tickets: store.tickets });
  });

  app.post('/api/admin/tickets/:id/reply', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const message = safeString(req.body?.message, 1500);
    if (message.length < 2) {
      res.status(400).json({ error: 'Balasan tidak boleh kosong.' });
      return;
    }
    const store = loadStore();
    const ticket = store.tickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Tiket tidak ditemukan.' });
      return;
    }
    const now = new Date().toISOString();
    ticket.replies.push({
      id: generateId('rpl'),
      authorId: req.authUser!.id,
      authorName: `${req.authUser!.name} (Admin)`,
      authorRole: 'admin',
      message,
      createdAt: now,
    });
    ticket.status = 'answered';
    ticket.updatedAt = now;
    addNotification(store, ticket.userId, 'Balasan Tiket Bantuan', `Admin membalas tiket "${ticket.subject}".`);
    saveStore(store);
    res.json({ ticket });
  });

  app.patch('/api/admin/tickets/:id/status', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const status = safeString(req.body?.status, 24) as TicketStatus;
    if (!TICKET_STATUSES.has(status)) {
      res.status(400).json({ error: 'Status tiket tidak valid.' });
      return;
    }
    const store = loadStore();
    const ticket = store.tickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Tiket tidak ditemukan.' });
      return;
    }
    ticket.status = status;
    ticket.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ ticket });
  });

  app.get('/api/admin/referral', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    const referrers = store.users
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        referralCode: u.referralCode,
        joinedCount: store.users.filter((x) => x.referredBy === u.id).length,
        bonusBalance: u.bonusBalance,
      }))
      .filter((r) => r.joinedCount > 0 || r.bonusBalance > 0)
      .sort((a, b) => b.joinedCount - a.joinedCount);

    res.json({
      referrers,
      bonuses: store.referralBonuses,
      settings: {
        referralEnabled: store.settings.referralEnabled,
        referralBonusType: store.settings.referralBonusType,
        referralBonusValue: store.settings.referralBonusValue,
        referralMinDeposit: store.settings.referralMinDeposit,
      },
    });
  });

  app.get('/api/admin/settings', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    res.json({
      settings: store.settings,
      supplierStatus: supplierAdapter.getStatus(),
      paymentStatus: getPaymentGatewayStatus(),
    });
  });

  app.put('/api/admin/settings', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const store = loadStore();
    const body = req.body ?? {};

    const markupType = body.markupType === 'fixed' ? 'fixed' : 'percentage';
    const markupValue = Number(body.markupValue);
    if (!Number.isFinite(markupValue) || markupValue < 0 || markupValue > 1_000_000) {
      res.status(400).json({ error: 'Nilai markup tidak valid.' });
      return;
    }

    const referralBonusType = body.referralBonusType === 'fixed' ? 'fixed' : 'percentage';
    const referralBonusValue = Number(body.referralBonusValue);
    const referralMinDeposit = Number(body.referralMinDeposit);
    if (!Number.isFinite(referralBonusValue) || referralBonusValue < 0 || referralBonusValue > 1_000_000) {
      res.status(400).json({ error: 'Nilai bonus referral tidak valid.' });
      return;
    }
    if (!Number.isFinite(referralMinDeposit) || referralMinDeposit < 0 || referralMinDeposit > 50_000_000) {
      res.status(400).json({ error: 'Minimal deposit referral tidak valid.' });
      return;
    }

    const telegramSupport = safeString(body.telegramSupport, 64) || '@bitnokos_support';
    const announcement = safeString(body.announcement, 300);
    const maintenanceMode = Boolean(body.maintenanceMode);
    const referralEnabled = Boolean(body.referralEnabled);

    const rawRules = Array.isArray(body.serviceRules) ? body.serviceRules : store.settings.serviceRules;
    const sanitizedRules = rawRules
      .slice(0, 100)
      .map((rule: Record<string, unknown>) => ({
        serviceCode: safeString(rule?.serviceCode, 40).toLowerCase().replace(/[^a-z0-9_-]/g, ''),
        label: safeString(rule?.label, 80),
        enabled: Boolean(rule?.enabled),
        customMarkupValue:
          rule?.customMarkupValue === null || rule?.customMarkupValue === '' || rule?.customMarkupValue === undefined
            ? null
            : Math.max(0, Number(rule.customMarkupValue) || 0),
        updatedAt: new Date().toISOString(),
      }))
      .filter((r: { serviceCode: string; label: string }) => r.serviceCode && r.label);

    const depositMode: 'manual' | 'auto' =
      body.depositMode === 'auto' ? 'auto' : body.depositMode === 'manual' ? 'manual' : store.settings.depositMode;
    const manualDanaNumber =
      body.manualDanaNumber !== undefined
        ? safeString(body.manualDanaNumber, 32).replace(/[^0-9+]/g, '')
        : store.settings.manualDanaNumber;
    const manualDanaName =
      body.manualDanaName !== undefined
        ? safeString(body.manualDanaName, 80)
        : store.settings.manualDanaName;
    let manualQrisImage = store.settings.manualQrisImage;
    if (body.manualQrisImage !== undefined) {
      const rawImg = typeof body.manualQrisImage === 'string' ? body.manualQrisImage.trim() : '';
      if (!rawImg) {
        manualQrisImage = '';
      } else if (
        (rawImg.startsWith('data:image/png;base64,') ||
          rawImg.startsWith('data:image/jpeg;base64,') ||
          rawImg.startsWith('data:image/jpg;base64,') ||
          rawImg.startsWith('data:image/webp;base64,') ||
          rawImg.startsWith('https://')) &&
        rawImg.length <= 900_000
      ) {
        manualQrisImage = rawImg;
      } else {
        res.status(400).json({ error: 'Format gambar QRIS tidak valid atau ukuran terlalu besar (maks. ~650KB).' });
        return;
      }
    }
    const manualMinDeposit =
      body.manualMinDeposit !== undefined
        ? Math.max(1000, Math.min(50_000_000, Math.floor(Number(body.manualMinDeposit) || 10000)))
        : store.settings.manualMinDeposit;
    const manualMaxDeposit =
      body.manualMaxDeposit !== undefined
        ? Math.max(manualMinDeposit, Math.min(50_000_000, Math.floor(Number(body.manualMaxDeposit) || 5000000)))
        : store.settings.manualMaxDeposit;
    const manualExpiryMinutes =
      body.manualExpiryMinutes !== undefined
        ? Math.max(5, Math.min(1440, Math.floor(Number(body.manualExpiryMinutes) || 60)))
        : store.settings.manualExpiryMinutes;
    const manualFeeType: 'percentage' | 'fixed' =
      body.manualFeeType === 'fixed'
        ? 'fixed'
        : body.manualFeeType === 'percentage'
          ? 'percentage'
          : (store.settings.manualFeeType === 'fixed' ? 'fixed' : 'percentage');
    const manualFeeValue =
      body.manualFeeValue !== undefined
        ? Math.max(
            0,
            Math.min(
              manualFeeType === 'percentage' ? 50 : 100_000,
              manualFeeType === 'percentage'
                ? Math.round((Number(body.manualFeeValue) || 0) * 100) / 100
                : Math.floor(Number(body.manualFeeValue) || 0),
            ),
          )
        : (Number(store.settings.manualFeeValue) || 0);
    const manualInstructions =
      body.manualInstructions !== undefined
        ? safeString(body.manualInstructions, 400)
        : store.settings.manualInstructions;
    const telegramAdminChatId =
      body.telegramAdminChatId !== undefined
        ? safeString(body.telegramAdminChatId, 80)
        : (store.settings.telegramAdminChatId ?? '');
    const telegramChannelId =
      body.telegramChannelId !== undefined
        ? safeString(body.telegramChannelId, 100)
        : (store.settings.telegramChannelId ?? '');
    const telegramNotifyAdminDeposit =
      body.telegramNotifyAdminDeposit !== undefined
        ? Boolean(body.telegramNotifyAdminDeposit)
        : (store.settings.telegramNotifyAdminDeposit !== false);
    const telegramNotifyChannelHistory =
      body.telegramNotifyChannelHistory !== undefined
        ? Boolean(body.telegramNotifyChannelHistory)
        : (store.settings.telegramNotifyChannelHistory !== false);

    store.settings = {
      ...store.settings,
      announcement,
      telegramSupport,
      maintenanceMode,
      markupType,
      markupValue,
      referralEnabled,
      referralBonusType,
      referralBonusValue,
      referralMinDeposit,
      depositMode,
      manualDanaNumber,
      manualDanaName,
      manualQrisImage,
      manualMinDeposit,
      manualMaxDeposit,
      manualExpiryMinutes,
      manualFeeType,
      manualFeeValue,
      manualInstructions,
      telegramAdminChatId,
      telegramChannelId,
      telegramNotifyAdminDeposit,
      telegramNotifyChannelHistory,
      serviceRules: sanitizedRules,
      updatedAt: new Date().toISOString(),
    };
    addActivity(store, req.authUser!.id, 'Perbarui Pengaturan', 'Pengaturan platform diperbarui oleh admin');
    saveStore(store);

    res.json({ settings: store.settings });
  });

  app.post('/api/admin/telegram/test', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const target = req.body?.target === 'channel' ? 'channel' : 'admin';
    const overrideChatId = safeString(req.body?.chatId, 100) || undefined;
    const store = loadStore();
    const result = await sendTelegramTest(store.settings, target, overrideChatId);
    if (!result.ok) {
      res.status(400).json({ error: result.error ?? 'Gagal mengirim pesan tes Telegram.' });
      return;
    }
    res.json({ ok: true, target, targetId: result.targetId });
  });

  // ---- Vite Dev / Static Prod ----
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Jalankan npm run build terlebih dahulu.');
      }
    });
  }

  const stopTelegramPolling = startTelegramCallbackPolling({
    getSettings: () => loadStore().settings,
    onApproveDeposit: (orderId) => {
      const store = loadStore();
      const deposit = store.deposits.find((d) => d.orderId === orderId);
      if (!deposit) {
        return { ok: false, message: 'Transaksi deposit tidak ditemukan.', alert: true };
      }
      if (deposit.provider !== 'manual') {
        return { ok: false, message: 'Deposit otomatis hanya diverifikasi sistem.', alert: true };
      }
      if (deposit.status === 'cancelled') {
        return {
          ok: false,
          message: 'Deposit ini sudah ditolak/dibatalkan sebelumnya.',
          alert: true,
          statusLine: '⚠️ <b>STATUS:</b> Sudah ditolak/dibatalkan sebelumnya.',
        };
      }
      if (deposit.credited || deposit.status === 'completed') {
        return {
          ok: true,
          message: 'Deposit ini sudah disetujui sebelumnya.',
          alert: true,
          statusLine: '✅ <b>STATUS:</b> Sudah disetujui sebelumnya (saldo sudah masuk).',
        };
      }

      const creditRes = creditDepositAtomically({
        orderId: deposit.orderId,
        verifiedAmount: deposit.amount,
        source: 'admin_manual',
        reviewedBy: 'telegram_admin',
        adminNote: 'Disetujui langsung via Bot Telegram Admin',
      });
      if (!creditRes.ok) {
        return {
          ok: false,
          message: creditRes.error ?? 'Gagal menyetujui deposit.',
          alert: true,
        };
      }

      const freshStore = loadStore();
      const freshDeposit = freshStore.deposits.find((d) => d.orderId === orderId)!;
      const owner = freshStore.users.find((u) => u.id === freshDeposit.userId);
      const adminActor = freshStore.users.find((u) => u.role === 'admin')?.id ?? 'telegram_admin';
      addActivity(
        freshStore,
        adminActor,
        'Setujui Deposit via Telegram',
        `Order ${freshDeposit.orderId} (${owner?.email ?? freshDeposit.userId}) · saldo +Rp ${freshDeposit.amount.toLocaleString('id-ID')}`,
      );
      saveStore(freshStore);

      if (!creditRes.alreadyCredited) {
        notifyChannelDepositCompleted(freshStore.settings, freshDeposit, {
          name: owner?.name,
          email: owner?.email,
        });
      }

      return {
        ok: true,
        message: `Deposit disetujui! Saldo +Rp ${freshDeposit.amount.toLocaleString('id-ID')} sudah masuk.`,
        alert: false,
        statusLine: `✅ <b>DISETUJUI via Telegram</b> — saldo <b>+Rp ${freshDeposit.amount.toLocaleString('id-ID')}</b> sudah masuk ke akun pelanggan.`,
      };
    },
    onRejectDeposit: (orderId) => {
      const store = loadStore();
      const deposit = store.deposits.find((d) => d.orderId === orderId);
      if (!deposit) {
        return { ok: false, message: 'Transaksi deposit tidak ditemukan.', alert: true };
      }
      if (deposit.provider !== 'manual') {
        return { ok: false, message: 'Deposit otomatis tidak dapat ditolak manual.', alert: true };
      }
      if (deposit.credited || deposit.status === 'completed') {
        return {
          ok: false,
          message: 'Deposit sudah disetujui sebelumnya, tidak bisa ditolak.',
          alert: true,
          statusLine: '✅ <b>STATUS:</b> Sudah disetujui sebelumnya (tidak dapat ditolak).',
        };
      }
      if (deposit.status === 'cancelled') {
        return {
          ok: true,
          message: 'Deposit sudah ditolak/dibatalkan sebelumnya.',
          alert: true,
          statusLine: '❌ <b>STATUS:</b> Sudah ditolak/dibatalkan sebelumnya.',
        };
      }

      const now = new Date().toISOString();
      const adminNote = 'Transfer belum ditemukan pada mutasi DANA/QRIS.';
      deposit.status = 'cancelled';
      deposit.adminNote = adminNote;
      deposit.reviewedBy = 'telegram_admin';
      deposit.reviewedAt = now;
      deposit.updatedAt = now;

      const adminActor = store.users.find((u) => u.role === 'admin')?.id ?? 'telegram_admin';
      addNotification(
        store,
        deposit.userId,
        'Deposit Belum Dapat Diverifikasi',
        `Tagihan ${deposit.orderId} ditolak oleh admin: ${adminNote}`,
      );
      addActivity(
        store,
        adminActor,
        'Tolak Deposit via Telegram',
        `Order ${deposit.orderId} · alasan: ${adminNote}`,
      );
      saveStore(store);

      return {
        ok: true,
        message: `Deposit ${deposit.orderId} ditolak.`,
        alert: false,
        statusLine: '❌ <b>DITOLAK via Telegram</b> — tagihan dibatalkan & pelanggan diberi notifikasi.',
      };
    },
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`BitNokos server listening on port ${PORT} (${isProd ? 'production' : 'development'})`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down BitNokos server...`);
    stopTelegramPolling();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start BitNokos server:', err);
  process.exit(1);
});
