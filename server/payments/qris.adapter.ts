import crypto from 'crypto';

export const DEFAULT_BUYNOKOS_BASE_URL = 'https://buynokos.com/api/v1';

export interface PaymentGatewayStatus {
  provider: 'buynokos';
  baseUrl: string;
  apiKeyConfigured: boolean;
  webhookReady: boolean;
  liveEnabled: boolean;
  configured: boolean;
  missingEnv: string[];
  message: string;
}

export interface BuyNokosDepositInfo {
  method: string;
  active: boolean;
  minAmount: number | null;
  maxAmount: number | null;
  feeFlat: number | null;
  feePercent: number | null;
  feeDescription: string | null;
  expiryMinutes: number | null;
}

export interface BuyNokosDepositCreateResult {
  orderId: string;
  amount: number;
  payAmount: number;
  feeAmount: number;
  qrImage: string | null;
  expiredAt: string | null;
  status: 'pending' | 'completed' | 'expired' | 'cancelled';
}

export interface BuyNokosDepositStatusResult {
  orderId: string;
  status: 'pending' | 'completed' | 'expired' | 'cancelled';
  amount: number | null;
  payAmount: number | null;
  feeAmount: number | null;
  expiredAt: string | null;
}

function getSafeBaseUrl(): string {
  const configured = (process.env.BUYNOKOS_API_BASE_URL ?? '').trim();
  const raw = configured || DEFAULT_BUYNOKOS_BASE_URL;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    const isAllowedHost = host === 'buynokos.com' || host.endsWith('.buynokos.com');
    if (parsed.protocol !== 'https:' || !isAllowedHost) {
      return DEFAULT_BUYNOKOS_BASE_URL;
    }
    // Deposit endpoints always live under /api/v1 (strip supplier channel suffixes like /s1 or /s2)
    const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\/s\d+$/i, '');
    if (!cleanPath || cleanPath === '/') {
      return DEFAULT_BUYNOKOS_BASE_URL;
    }
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return DEFAULT_BUYNOKOS_BASE_URL;
  }
}

function getApiKey(): string {
  return (process.env.BUYNOKOS_API_KEY ?? '').trim();
}

function getHookSecret(): string {
  return (process.env.HOOK_SECRET ?? '').trim();
}

function isLiveEnabled(): boolean {
  return (process.env.BUYNOKOS_DEPOSIT_LIVE_ENABLED ?? '').trim().toLowerCase() === 'true';
}

export function getPaymentGatewayStatus(): PaymentGatewayStatus {
  const apiKeyConfigured = getApiKey().length > 0;
  const webhookReady = getHookSecret().length > 0;
  const liveEnabled = isLiveEnabled();
  const missingEnv: string[] = [];

  if (!apiKeyConfigured) missingEnv.push('BUYNOKOS_API_KEY');

  // Deposit creation and 5-second status polling work with API Key alone.
  // HOOK_SECRET webhook verification is optional for instant push updates.
  const configured = apiKeyConfigured;
  let message =
    'Metode pembayaran QRIS otomatis sedang dalam proses persiapan.';

  if (configured && !liveEnabled) {
    message =
      'Pembayaran QRIS siap digunakan dan saat ini masih dalam mode pengujian sebelum dibuka untuk transaksi langsung.';
  } else if (configured && liveEnabled && webhookReady) {
    message = 'Pembayaran QRIS otomatis aktif dengan verifikasi sistem real-time.';
  } else if (configured && liveEnabled) {
    message = 'Pembayaran QRIS otomatis aktif dengan pengecekan status setiap 5 detik.';
  }

  return {
    provider: 'buynokos',
    baseUrl: getSafeBaseUrl(),
    apiKeyConfigured,
    webhookReady,
    liveEnabled,
    configured,
    missingEnv,
    message,
  };
}

export function sanitizeQrImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  // Allow safe raster base64 data URIs (exclude SVG to prevent embedded script execution)
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

function normalizeExpiry(val: unknown): string | null {
  if (typeof val === 'string' && val.trim()) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    const ms = val > 1e12 ? val : val * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}

function normalizeDepositStatus(raw: unknown): 'pending' | 'completed' | 'expired' | 'cancelled' {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'completed' || s === 'paid' || s === 'success') return 'completed';
  if (s === 'expired' || s === 'timeout') return 'expired';
  if (s === 'cancelled' || s === 'canceled' || s === 'failed') return 'cancelled';
  return 'pending';
}

function unwrapPayload(json: unknown): Record<string, unknown> {
  if (json && typeof json === 'object') {
    const obj = json as Record<string, unknown>;
    if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
      return obj.data as Record<string, unknown>;
    }
    return obj;
  }
  return {};
}

async function callBuyNokosJson(
  path: string,
  options: { method: 'GET' | 'POST'; body?: Record<string, unknown> },
): Promise<{ ok: true; payload: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'Layanan pembayaran QRIS sedang dalam proses persiapan.',
    };
  }

  const baseUrl = getSafeBaseUrl();
  const url = `${baseUrl}${path}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(url, {
      method: options.method,
      headers: {
        'X-API-Key': apiKey,
        'User-Agent': 'Mozilla/5.0',
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') ?? '';
    const json = contentType.includes('application/json') ? await res.json() : null;
    const payload = unwrapPayload(json);
    const explicitFailure =
      Boolean(json && typeof json === 'object' && (json as Record<string, unknown>).success === false);

    if (!res.ok || explicitFailure) {
      const apiErr =
        (json && typeof json === 'object' && typeof (json as Record<string, unknown>).message === 'string'
          ? ((json as Record<string, unknown>).message as string)
          : null) ||
        (json && typeof json === 'object' && typeof (json as Record<string, unknown>).error === 'string'
          ? ((json as Record<string, unknown>).error as string)
          : null) ||
        `Layanan pembayaran mengembalikan status ${res.status}.`;
      return { ok: false, status: res.status >= 400 && res.status < 600 ? res.status : 502, error: apiErr };
    }

    return { ok: true, payload };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, status: 504, error: 'Koneksi pembayaran melewati batas waktu. Silakan coba lagi.' };
    }
    return { ok: false, status: 502, error: 'Tidak dapat terhubung ke layanan pembayaran saat ini.' };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchBuyNokosDepositInfo(): Promise<
  { ok: true; info: BuyNokosDepositInfo } | { ok: false; status: number; error: string }
> {
  const result = await callBuyNokosJson('/deposit/info', { method: 'GET' });
  if (!result.ok) return result;

  const p = result.payload;
  const qrisObj =
    p.qris && typeof p.qris === 'object' && !Array.isArray(p.qris)
      ? (p.qris as Record<string, unknown>)
      : p;

  const feeObj =
    qrisObj.fee && typeof qrisObj.fee === 'object' && !Array.isArray(qrisObj.fee)
      ? (qrisObj.fee as Record<string, unknown>)
      : null;

  const feeFlat = toFiniteNumber(
    feeObj?.flat ??
      feeObj?.fixed ??
      qrisObj.fee_flat ??
      qrisObj.fee_fixed ??
      qrisObj.fee_amount ??
      qrisObj.admin_fee ??
      p.fee_flat ??
      p.fee_fixed ??
      p.fee_amount ??
      p.admin_fee,
  );
  const feePercent = toFiniteNumber(
    feeObj?.percent ??
      feeObj?.percentage ??
      feeObj?.rate ??
      qrisObj.fee_percent ??
      qrisObj.fee_percentage ??
      qrisObj.fee_rate ??
      p.fee_percent ??
      p.fee_percentage ??
      p.fee_rate,
  );
  const minAmount = toFiniteNumber(qrisObj.min_amount ?? qrisObj.min ?? p.min_amount ?? p.min);
  const maxAmount = toFiniteNumber(qrisObj.max_amount ?? qrisObj.max ?? p.max_amount ?? p.max);
  const expiryMinutes = toFiniteNumber(
    qrisObj.expired_minutes ??
      qrisObj.expiry_minutes ??
      qrisObj.ttl_minutes ??
      qrisObj.expired_in_minutes ??
      p.expired_minutes ??
      p.expiry_minutes ??
      p.ttl_minutes,
  );

  const activeFlag = qrisObj.active ?? qrisObj.enabled ?? qrisObj.is_active ?? p.active ?? p.enabled;
  const active = typeof activeFlag === 'boolean' ? activeFlag : true;

  let feeDescription: string | null = null;
  if (typeof qrisObj.fee_description === 'string' && qrisObj.fee_description.trim()) {
    feeDescription = qrisObj.fee_description.trim();
  } else if (feeFlat !== null && feePercent !== null) {
    feeDescription = `${feePercent}% + Rp ${feeFlat.toLocaleString('id-ID')}`;
  } else if (feePercent !== null) {
    feeDescription = `${feePercent}%`;
  } else if (feeFlat !== null) {
    feeDescription = `Rp ${feeFlat.toLocaleString('id-ID')}`;
  }

  return {
    ok: true,
    info: {
      method: typeof qrisObj.method === 'string' && qrisObj.method.trim() ? qrisObj.method.trim() : 'QRIS',
      active,
      minAmount,
      maxAmount,
      feeFlat,
      feePercent,
      feeDescription,
      expiryMinutes,
    },
  };
}

export async function createBuyNokosDeposit(
  amount: number,
): Promise<{ ok: true; deposit: BuyNokosDepositCreateResult } | { ok: false; status: number; error: string }> {
  if (!isLiveEnabled()) {
    return {
      ok: false,
      status: 403,
      error: 'Transaksi deposit langsung masih dalam mode pengujian dan belum dibuka.',
    };
  }

  const result = await callBuyNokosJson('/deposit/create', {
    method: 'POST',
    body: { amount },
  });
  if (!result.ok) return result;

  const p = result.payload;
  const orderId = typeof p.order_id === 'string' ? p.order_id.trim() : '';
  const respAmount = toFiniteNumber(p.amount) ?? amount;
  const rawFee = toFiniteNumber(p.fee_amount ?? p.fee ?? p.admin_fee) ?? 0;
  const payAmount = toFiniteNumber(p.pay_amount ?? p.total_amount ?? p.total) ?? (respAmount + rawFee);
  const feeAmount = rawFee > 0 ? rawFee : Math.max(0, payAmount - respAmount);

  if (!orderId) {
    return {
      ok: false,
      status: 502,
      error: 'Tagihan QRIS belum dapat dibuat lengkap. Silakan coba kembali.',
    };
  }

  return {
    ok: true,
    deposit: {
      orderId,
      amount: respAmount,
      payAmount,
      feeAmount,
      qrImage: sanitizeQrImageUrl(p.qr_image),
      expiredAt: normalizeExpiry(p.expired_at),
      status: normalizeDepositStatus(p.status),
    },
  };
}

export async function checkBuyNokosDepositStatus(
  orderId: string,
): Promise<{ ok: true; result: BuyNokosDepositStatusResult } | { ok: false; status: number; error: string }> {
  const cleanOrderId = orderId.trim();
  if (!cleanOrderId) {
    return { ok: false, status: 400, error: 'order_id tidak valid.' };
  }

  const result = await callBuyNokosJson(
    `/deposit/status?order_id=${encodeURIComponent(cleanOrderId)}`,
    { method: 'GET' },
  );
  if (!result.ok) return result;

  const p = result.payload;
  const returnedOrderId = typeof p.order_id === 'string' && p.order_id.trim() ? p.order_id.trim() : cleanOrderId;
  return {
    ok: true,
    result: {
      orderId: returnedOrderId,
      status: normalizeDepositStatus(p.status),
      amount: toFiniteNumber(p.amount),
      payAmount: toFiniteNumber(p.pay_amount),
      feeAmount: toFiniteNumber(p.fee_amount),
      expiredAt: normalizeExpiry(p.expired_at),
    },
  };
}

export function verifyBuyNokosWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
  const secret = getHookSecret();
  if (!secret || !signatureHeader || !rawBody) {
    return false;
  }
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody, 'utf-8').digest('hex');
  const providedHex = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
  const expBuf = Buffer.from(expectedHex, 'utf-8');
  const provBuf = Buffer.from(providedHex, 'utf-8');
  if (expBuf.length !== provBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expBuf, provBuf);
}
