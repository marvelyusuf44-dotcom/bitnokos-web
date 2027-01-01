import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { PublicUser, StoreSchema, StoredUser } from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'bitnokos-store.json');

function createDefaultSettings(): StoreSchema['settings'] {
  return {
    brandName: 'BitNokos',
    announcement: '',
    telegramSupport: '@bitnokos_support',
    maintenanceMode: false,
    markupType: 'percentage',
    markupValue: 15,
    referralEnabled: true,
    referralBonusType: 'percentage',
    referralBonusValue: 5,
    referralMinDeposit: 20000,
    depositMode: 'manual',
    manualDanaNumber: '',
    manualDanaName: '',
    manualQrisImage: '',
    manualMinDeposit: 10000,
    manualMaxDeposit: 5000000,
    manualExpiryMinutes: 60,
    manualFeeType: 'percentage',
    manualFeeValue: 0,
    manualInstructions: 'Transfer sesuai total tagihan yang tertera lalu klik "Saya Sudah Transfer" agar saldo cepat dikonfirmasi admin.',
    telegramAdminChatId: '',
    telegramChannelId: '',
    telegramNotifyAdminDeposit: true,
    telegramNotifyChannelHistory: true,
    serviceRules: [],
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyStore(): StoreSchema {
  return {
    version: 2,
    users: [],
    orders: [],
    deposits: [],
    walletLedger: [],
    processedWebhookDeliveries: [],
    referralBonuses: [],
    tickets: [],
    activities: [],
    notifications: [],
    settings: createDefaultSettings(),
  };
}

let cachedStore: StoreSchema | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

export function loadStore(): StoreSchema {
  if (cachedStore) {
    return cachedStore;
  }
  ensureDataDir();
  if (!fs.existsSync(STORE_FILE)) {
    cachedStore = createEmptyStore();
    saveStore(cachedStore);
    return cachedStore;
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoreSchema>;
    cachedStore = {
      version: 2,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      deposits: Array.isArray(parsed.deposits) ? parsed.deposits : [],
      walletLedger: Array.isArray(parsed.walletLedger) ? parsed.walletLedger : [],
      processedWebhookDeliveries: Array.isArray(parsed.processedWebhookDeliveries)
        ? parsed.processedWebhookDeliveries
        : [],
      referralBonuses: Array.isArray(parsed.referralBonuses) ? parsed.referralBonuses : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      settings: {
        ...createDefaultSettings(),
        ...(parsed.settings ?? {}),
        serviceRules: Array.isArray(parsed.settings?.serviceRules)
          ? parsed.settings.serviceRules
          : [],
      },
    };
  } catch {
    cachedStore = createEmptyStore();
    saveStore(cachedStore);
  }
  return cachedStore;
}

export function saveStore(store: StoreSchema): void {
  ensureDataDir();
  cachedStore = store;
  const tmpFile = `${STORE_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, STORE_FILE);
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function generateReferralCode(name: string): string {
  const clean = name
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(3, 'X');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
  return `BN-${clean}${suffix}`;
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    balance: user.balance,
    bonusBalance: user.bonusBalance,
    referralCode: user.referralCode,
    referredBy: user.referredBy,
    language: user.language,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function addActivity(store: StoreSchema, userId: string, action: string, detail: string): void {
  store.activities.unshift({
    id: generateId('act'),
    userId,
    action: action.slice(0, 80),
    detail: detail.slice(0, 240),
    createdAt: new Date().toISOString(),
  });
  if (store.activities.length > 500) {
    store.activities = store.activities.slice(0, 500);
  }
}

export function addNotification(store: StoreSchema, userId: string, title: string, body: string): void {
  store.notifications.unshift({
    id: generateId('ntf'),
    userId,
    title: title.slice(0, 100),
    body: body.slice(0, 280),
    read: false,
    createdAt: new Date().toISOString(),
  });
  if (store.notifications.length > 500) {
    store.notifications = store.notifications.slice(0, 500);
  }
}

export function creditDepositAtomically(params: {
  orderId: string;
  verifiedAmount: number;
  source: 'webhook' | 'status_poll' | 'admin_manual';
  deliveryId?: string | null;
  reviewedBy?: string | null;
  adminNote?: string | null;
}): { ok: boolean; alreadyCredited: boolean; error?: string } {
  const store = loadStore();
  const cleanOrderId = params.orderId.trim();
  const deliveryId = params.deliveryId ? params.deliveryId.trim() : null;

  if (deliveryId && store.processedWebhookDeliveries.includes(deliveryId)) {
    return { ok: true, alreadyCredited: true };
  }

  const deposit = store.deposits.find((d) => d.orderId === cleanOrderId);
  if (!deposit) {
    return { ok: false, alreadyCredited: false, error: 'Transaksi deposit tidak ditemukan.' };
  }

  // Strict single-credit idempotency guard
  if (deposit.credited || deposit.status === 'completed') {
    if (deliveryId && !store.processedWebhookDeliveries.includes(deliveryId)) {
      store.processedWebhookDeliveries.unshift(deliveryId);
      if (store.processedWebhookDeliveries.length > 2000) {
        store.processedWebhookDeliveries = store.processedWebhookDeliveries.slice(0, 2000);
      }
      if (!deposit.verifiedByWebhook && params.source === 'webhook') {
        deposit.verifiedByWebhook = true;
        deposit.webhookDeliveryId = deliveryId;
      }
      saveStore(store);
    }
    return { ok: true, alreadyCredited: true };
  }

  const amountToCredit = Number(params.verifiedAmount);
  if (!Number.isFinite(amountToCredit) || amountToCredit <= 0) {
    return { ok: false, alreadyCredited: false, error: 'Nominal deposit terverifikasi tidak valid.' };
  }

  const user = store.users.find((u) => u.id === deposit.userId);
  if (!user) {
    return { ok: false, alreadyCredited: false, error: 'Pemilik deposit tidak ditemukan.' };
  }

  const now = new Date().toISOString();
  const balanceBefore = user.balance;
  const balanceAfter = balanceBefore + amountToCredit;

  user.balance = balanceAfter;
  deposit.amount = amountToCredit;
  deposit.status = 'completed';
  deposit.credited = true;
  deposit.creditedAt = now;
  deposit.creditedSource = params.source;
  deposit.updatedAt = now;
  if (params.source === 'webhook') {
    deposit.verifiedByWebhook = true;
    deposit.webhookDeliveryId = deliveryId;
  }
  if (params.source === 'admin_manual') {
    deposit.reviewedBy = params.reviewedBy ?? null;
    deposit.reviewedAt = now;
    if (params.adminNote) {
      deposit.adminNote = params.adminNote.slice(0, 240);
    }
  }

  if (deliveryId) {
    store.processedWebhookDeliveries.unshift(deliveryId);
    if (store.processedWebhookDeliveries.length > 2000) {
      store.processedWebhookDeliveries = store.processedWebhookDeliveries.slice(0, 2000);
    }
  }

  store.walletLedger.unshift({
    id: generateId('ldg'),
    userId: user.id,
    type: 'deposit_credit',
    depositId: deposit.id,
    orderId: deposit.orderId,
    amount: amountToCredit,
    balanceBefore,
    balanceAfter,
    source: params.source,
    deliveryId,
    createdAt: now,
  });
  if (store.walletLedger.length > 2000) {
    store.walletLedger = store.walletLedger.slice(0, 2000);
  }

  const sourceLabel =
    params.source === 'webhook'
      ? 'webhook'
      : params.source === 'admin_manual'
        ? 'konfirmasi admin'
        : 'status API';
  addActivity(
    store,
    user.id,
    params.source === 'admin_manual' ? 'Deposit Manual Disetujui' : 'Deposit QRIS Berhasil',
    `Order ${deposit.orderId}: saldo internal bertambah Rp ${amountToCredit.toLocaleString('id-ID')} (${sourceLabel})`,
  );
  addNotification(
    store,
    user.id,
    params.source === 'admin_manual' ? 'Deposit Disetujui Admin' : 'Deposit QRIS Berhasil',
    `Pembayaran ${deposit.orderId} telah diverifikasi. Saldo internal bertambah Rp ${amountToCredit.toLocaleString('id-ID')}.`,
  );

  // Referral bonus credited atomically once
  if (
    store.settings.referralEnabled &&
    user.referredBy &&
    amountToCredit >= store.settings.referralMinDeposit
  ) {
    const alreadyRewarded = store.referralBonuses.some((b) => b.depositId === deposit.id);
    if (!alreadyRewarded) {
      const referrer = store.users.find((u) => u.id === user.referredBy);
      if (referrer) {
        const bonus =
          store.settings.referralBonusType === 'percentage'
            ? Math.round((amountToCredit * store.settings.referralBonusValue) / 100)
            : store.settings.referralBonusValue;
        if (bonus > 0) {
          const refBefore = referrer.bonusBalance;
          referrer.bonusBalance += bonus;
          store.referralBonuses.unshift({
            id: generateId('ref'),
            referrerUserId: referrer.id,
            referredUserId: user.id,
            referredUserName: user.name,
            depositId: deposit.id,
            amount: bonus,
            status: 'credited',
            createdAt: now,
          });
          store.walletLedger.unshift({
            id: generateId('ldg'),
            userId: referrer.id,
            type: 'referral_bonus',
            depositId: deposit.id,
            orderId: deposit.orderId,
            amount: bonus,
            balanceBefore: refBefore,
            balanceAfter: referrer.bonusBalance,
            source: params.source,
            deliveryId,
            createdAt: now,
          });
          addNotification(
            store,
            referrer.id,
            'Bonus Referral Diterima',
            `Anda menerima bonus Rp ${bonus.toLocaleString('id-ID')} dari deposit ${user.name}.`,
          );
        }
      }
    }
  }

  saveStore(store);
  return { ok: true, alreadyCredited: false };
}

export function computeOrderPricing(
  basePrice: number,
  markupType: 'percentage' | 'fixed',
  markupValue: number,
): { basePrice: number; markupAmount: number; totalPrice: number } {
  const safeBase = Math.max(0, Math.round(Number(basePrice) || 0));
  const safeMarkupVal = Math.max(0, Number(markupValue) || 0);
  const markupAmount =
    markupType === 'percentage'
      ? Math.round((safeBase * safeMarkupVal) / 100)
      : Math.round(safeMarkupVal);
  return {
    basePrice: safeBase,
    markupAmount,
    totalPrice: safeBase + markupAmount,
  };
}

export function debitWalletForOrderAtomically(params: {
  userId: string;
  orderRef: string;
  internalOrderId: string;
  amount: number;
}): { ok: boolean; balanceBefore?: number; balanceAfter?: number; error?: string } {
  const amountToDebit = Math.round(Number(params.amount));
  if (!Number.isFinite(amountToDebit) || amountToDebit <= 0) {
    return { ok: false, error: 'Nominal harga pesanan tidak valid.' };
  }

  const store = loadStore();
  const user = store.users.find((u) => u.id === params.userId);
  if (!user) {
    return { ok: false, error: 'Akun pengguna tidak ditemukan.' };
  }

  // Idempotency: prevent double debit for the same order reference
  const alreadyDebited = store.walletLedger.some(
    (l) => l.userId === user.id && l.orderId === params.orderRef && l.type === 'order_debit',
  );
  if (alreadyDebited) {
    return { ok: true, balanceBefore: user.balance, balanceAfter: user.balance };
  }

  if (user.balance < amountToDebit) {
    return {
      ok: false,
      error: `Saldo BitNokos tidak mencukupi. Dibutuhkan Rp ${amountToDebit.toLocaleString('id-ID')}, saldo Anda Rp ${user.balance.toLocaleString('id-ID')}.`,
    };
  }

  const now = new Date().toISOString();
  const balanceBefore = user.balance;
  const balanceAfter = balanceBefore - amountToDebit;
  user.balance = balanceAfter;

  store.walletLedger.unshift({
    id: generateId('ldg'),
    userId: user.id,
    type: 'order_debit',
    depositId: params.internalOrderId,
    orderId: params.orderRef,
    amount: amountToDebit,
    balanceBefore,
    balanceAfter,
    source: 'order_create',
    deliveryId: null,
    createdAt: now,
  });
  if (store.walletLedger.length > 2000) {
    store.walletLedger = store.walletLedger.slice(0, 2000);
  }

  saveStore(store);
  return { ok: true, balanceBefore, balanceAfter };
}

export function refundOrderAtomically(params: {
  orderId: string;
  reason: 'cancelled' | 'expired';
}): { ok: boolean; refunded: boolean; refundAmount: number; balanceAfter?: number; error?: string } {
  const store = loadStore();
  const order = store.orders.find(
    (o) => o.id === params.orderId || o.supplierOrderId === params.orderId,
  );
  if (!order) {
    return { ok: false, refunded: false, refundAmount: 0, error: 'Pesanan tidak ditemukan.' };
  }

  // Only refund orders that were charged, have not received OTP, and have not been refunded yet
  if (!order.charged || order.refunded || order.otpCode) {
    const owner = store.users.find((u) => u.id === order.userId);
    return { ok: true, refunded: false, refundAmount: 0, balanceAfter: owner?.balance };
  }

  const user = store.users.find((u) => u.id === order.userId);
  if (!user) {
    return { ok: false, refunded: false, refundAmount: 0, error: 'Pemilik pesanan tidak ditemukan.' };
  }

  const refundAmount = Math.max(0, Math.round(order.chargedAmount ?? order.totalPrice));
  if (refundAmount <= 0) {
    return { ok: true, refunded: false, refundAmount: 0, balanceAfter: user.balance };
  }

  const alreadyRefundedInLedger = store.walletLedger.some(
    (l) => l.userId === user.id && l.orderId === order.supplierOrderId && l.type === 'order_refund',
  );
  if (alreadyRefundedInLedger) {
    order.refunded = true;
    saveStore(store);
    return { ok: true, refunded: false, refundAmount: 0, balanceAfter: user.balance };
  }

  const now = new Date().toISOString();
  const balanceBefore = user.balance;
  const balanceAfter = balanceBefore + refundAmount;
  user.balance = balanceAfter;

  order.refunded = true;
  order.refundedAt = now;
  order.updatedAt = now;

  store.walletLedger.unshift({
    id: generateId('ldg'),
    userId: user.id,
    type: 'order_refund',
    depositId: order.id,
    orderId: order.supplierOrderId,
    amount: refundAmount,
    balanceBefore,
    balanceAfter,
    source: 'order_refund',
    deliveryId: null,
    createdAt: now,
  });
  if (store.walletLedger.length > 2000) {
    store.walletLedger = store.walletLedger.slice(0, 2000);
  }

  const reasonLabel = params.reason === 'cancelled' ? 'dibatalkan' : 'kedaluwarsa';
  addActivity(
    store,
    user.id,
    'Refund Saldo Otomatis',
    `Order ${order.supplierOrderId} ${reasonLabel}: saldo kembali Rp ${refundAmount.toLocaleString('id-ID')}`,
  );
  addNotification(
    store,
    user.id,
    'Saldo Dikembalikan',
    `Pesanan ${order.serviceName} (${order.phoneNumber}) ${reasonLabel} tanpa OTP. Saldo Rp ${refundAmount.toLocaleString('id-ID')} telah kembali ke akun Anda.`,
  );

  saveStore(store);
  return { ok: true, refunded: true, refundAmount, balanceAfter };
}
