import type {
  SupplierAdapter,
  SupplierCancelResult,
  SupplierCheckResult,
  SupplierCountry,
  SupplierOperator,
  SupplierOrderCreated,
  SupplierOrderRequest,
  SupplierProduct,
  SupplierResendResult,
  SupplierResult,
  SupplierService,
  SupplierStatus,
} from './types.ts';

const DEFAULT_S2_BASE_URL = 'https://buynokos.com/api/v1/s2';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function extractArray(raw: unknown, preferredKeys: string[]): Record<string, unknown>[] {
  if (Array.isArray(raw)) {
    return raw.map(asRecord).filter((x): x is Record<string, unknown> => x !== null);
  }
  const obj = asRecord(raw);
  if (!obj) return [];

  for (const key of preferredKeys) {
    if (Array.isArray(obj[key])) {
      return (obj[key] as unknown[]).map(asRecord).filter((x): x is Record<string, unknown> => x !== null);
    }
  }
  if (Array.isArray(obj.data)) {
    return (obj.data as unknown[]).map(asRecord).filter((x): x is Record<string, unknown> => x !== null);
  }
  const nested = asRecord(obj.data);
  if (nested) {
    for (const key of preferredKeys) {
      if (Array.isArray(nested[key])) {
        return (nested[key] as unknown[]).map(asRecord).filter((x): x is Record<string, unknown> => x !== null);
      }
    }
    for (const val of Object.values(nested)) {
      if (Array.isArray(val)) {
        return val.map(asRecord).filter((x): x is Record<string, unknown> => x !== null);
      }
    }
  }
  return [];
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toStr(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return '';
}

/**
 * Adapter resmi BuyNokos.com (Server 2).
 *
 * Endpoint resmi yang sudah diverifikasi dari dokumentasi pengguna:
 * 1. GET  /s2/countries
 * 2. GET  /s2/services?search=...                 (daftar aplikasi, pakai platform_id)
 * 3. GET  /s2/operators?country_id=&platform_id=  (opsional, pakai id sebagai operator_id)
 * 4. GET  /s2/services?country_id=&platform_id=   (opsional, harga & stok, pakai id sebagai product_id)
 * 5. POST /s2/order                               (body: country_id, platform_id, service_name, country_name, operator_id?, product_id?, price?)
 * 6. GET  /s2/check?order_id=ORDER_ID             (cek OTP, polling tiap 5 detik)
 *
 * Endpoint lain (saldo supplier, resend OTP, cancel order, riwayat supplier)
 * tetap tidak dikarang dan menunggu dokumentasi resmi jika tersedia.
 */
export class BuyNokosAdapter implements SupplierAdapter {
  readonly providerName = 'buynokos';

  private readEnv() {
    const rawBase = (process.env.BUYNOKOS_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
    const orderBaseUrl = rawBase
      ? /\/s2$/i.test(rawBase)
        ? rawBase
        : `${rawBase.replace(/\/s\d+$/i, '')}/s2`
      : DEFAULT_S2_BASE_URL;
    const apiKey = (process.env.BUYNOKOS_API_KEY ?? '').trim();
    const orderLiveEnabled = (process.env.BUYNOKOS_ORDER_LIVE_ENABLED ?? '').trim().toLowerCase() === 'true';

    const missingEnv: string[] = [];
    if (!apiKey) missingEnv.push('BUYNOKOS_API_KEY');
    return { orderBaseUrl, apiKey, orderLiveEnabled, missingEnv, envConfigured: missingEnv.length === 0 };
  }

  private headers(includeJson = false): Record<string, string> {
    const { apiKey } = this.readEnv();
    const h: Record<string, string> = {
      'X-API-Key': apiKey,
      'User-Agent': 'Mozilla/5.0',
    };
    if (includeJson) {
      h['Content-Type'] = 'application/json';
    }
    return h;
  }

  getStatus(): SupplierStatus {
    const env = this.readEnv();
    return {
      provider: this.providerName,
      envConfigured: env.envConfigured,
      connected: env.envConfigured,
      docsVerified: true,
      orderEndpointVerified: true,
      orderLiveEnabled: env.orderLiveEnabled,
      orderBaseUrl: env.orderBaseUrl,
      missingEnv: env.missingEnv,
      message: env.envConfigured
        ? env.orderLiveEnabled
          ? 'Katalog dan layanan pemesanan nomor virtual aktif penuh.'
          : 'Katalog dan pengecekan OTP aktif. Pemesanan langsung masih dalam mode uji sebelum dibuka penuh.'
        : 'Katalog layanan sedang dalam proses persiapan.',
    };
  }

  private notConnected<T>(emptyData: T, customMessage?: string): SupplierResult<T> {
    return {
      ok: false,
      connected: false,
      code: 'SUPPLIER_NOT_CONNECTED',
      message: customMessage ?? this.getStatus().message,
      data: emptyData,
    };
  }

  private async requestJson(path: string, init?: RequestInit): Promise<
    { ok: true; data: unknown } | { ok: false; status: number; message: string }
  > {
    const env = this.readEnv();
    if (!env.envConfigured) {
      return { ok: false, status: 503, message: 'Layanan katalog sedang dalam proses persiapan.' };
    }
    const url = `${env.orderBaseUrl}${path}`;
    try {
      const response = await fetch(url, {
        ...init,
        headers: {
          ...this.headers(Boolean(init?.body)),
          ...(init?.headers ?? {}),
        },
        signal: AbortSignal.timeout(20_000),
      });
      const contentType = response.headers.get('content-type') ?? '';
      const raw = contentType.includes('application/json') ? await response.json() : null;
      const obj = asRecord(raw);

      if (!response.ok || (obj && obj.success === false)) {
        const msg =
          (obj && typeof obj.message === 'string' && obj.message.trim()) ||
          (obj && typeof obj.error === 'string' && obj.error.trim()) ||
          `Permintaan layanan gagal diproses (${response.status}).`;
        return { ok: false, status: response.status, message: msg };
      }

      if (raw === null) {
        return { ok: false, status: 502, message: 'Format respons layanan tidak sesuai.' };
      }
      return { ok: true, data: raw };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        message:
          err instanceof Error
            ? `Gagal menghubungi layanan OTP: ${err.message}`
            : 'Gagal menghubungi layanan OTP.',
      };
    }
  }

  async getBalance(): Promise<SupplierResult<{ balance: number; currency: string } | null>> {
    return this.notConnected(null, 'Fitur informasi saldo jaringan belum tersedia.');
  }

  async getCountries(_serviceCode?: string): Promise<SupplierResult<SupplierCountry[]>> {
    const res = await this.requestJson('/countries');
    if (!res.ok) {
      return { ok: false, connected: false, code: 'SUPPLIER_ERROR', message: res.message, data: [] };
    }

    const items = extractArray(res.data, ['countries', 'items', 'results']);
    const countries: SupplierCountry[] = items
      .map((item) => {
        const idNum = toFiniteNumber(item.id ?? item.country_id);
        const name = toStr(item.name ?? item.country_name ?? item.title);
        const isoCode = toStr(
          item.iso_code ?? item.iso ?? item.iso2 ?? item.alpha2 ?? item.country_iso ?? item.cca2 ?? item.code ?? item.country_code,
        )
          .trim()
          .toUpperCase();
        const validIso = /^[A-Z]{2}$/.test(isoCode) ? isoCode : '';
        const price = toFiniteNumber(item.price ?? item.min_price) ?? 0;
        const stock = toFiniteNumber(item.stock ?? item.count ?? item.available) ?? 0;
        if (idNum === null || !name) return null;
        return {
          code: String(Math.trunc(idNum)),
          countryId: Math.trunc(idNum),
          name,
          isoCode: validIso,
          price,
          stock,
        } as SupplierCountry;
      })
      .filter((x): x is SupplierCountry => x !== null);

    return {
      ok: true,
      connected: true,
      code: 'OK',
      message: `${countries.length} negara berhasil dimuat.`,
      data: countries,
    };
  }

  async getServices(search?: string): Promise<SupplierResult<SupplierService[]>> {
    const qs = search && search.trim() ? `?search=${encodeURIComponent(search.trim().slice(0, 64))}` : '';
    const res = await this.requestJson(`/services${qs}`);
    if (!res.ok) {
      return { ok: false, connected: false, code: 'SUPPLIER_ERROR', message: res.message, data: [] };
    }

    const items = extractArray(res.data, ['services', 'platforms', 'apps', 'items', 'results']);
    const seen = new Set<string>();
    const services: SupplierService[] = [];

    for (const item of items) {
      const pid = toFiniteNumber(item.platform_id ?? item.id ?? item.service_id);
      const name = toStr(item.name ?? item.service_name ?? item.platform_name ?? item.app_name ?? item.title);
      if (pid === null || !name) continue;
      const code = String(Math.trunc(pid));
      if (seen.has(code)) continue;
      seen.add(code);

      services.push({
        code,
        platformId: Math.trunc(pid),
        name,
        minPrice: toFiniteNumber(item.min_price ?? item.price),
        availableStock: toFiniteNumber(item.stock ?? item.available ?? item.count),
      });
    }

    return {
      ok: true,
      connected: true,
      code: 'OK',
      message: `${services.length} layanan berhasil dimuat.`,
      data: services,
    };
  }

  async getOperators(countryId: string, platformId: string): Promise<SupplierResult<SupplierOperator[]>> {
    const cId = Number(countryId);
    const pId = Number(platformId);
    if (!Number.isInteger(cId) || cId <= 0 || !Number.isInteger(pId) || pId <= 0) {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'country_id dan platform_id wajib berupa bilangan bulat positif.',
        data: [],
      };
    }

    const res = await this.requestJson(
      `/operators?country_id=${encodeURIComponent(String(cId))}&platform_id=${encodeURIComponent(String(pId))}`,
    );
    if (!res.ok) {
      return { ok: false, connected: false, code: 'SUPPLIER_ERROR', message: res.message, data: [] };
    }

    const items = extractArray(res.data, ['operators', 'items', 'results']);
    const operators: SupplierOperator[] = items
      .map((item) => {
        const oid = toFiniteNumber(item.id ?? item.operator_id);
        const name = toStr(item.name ?? item.operator_name ?? item.title ?? item.code);
        if (oid === null || !name) return null;
        return {
          code: String(Math.trunc(oid)),
          operatorId: Math.trunc(oid),
          name,
          price: toFiniteNumber(item.price ?? item.min_price) ?? 0,
          stock: toFiniteNumber(item.stock ?? item.count ?? item.available) ?? 0,
        } as SupplierOperator;
      })
      .filter((x): x is SupplierOperator => x !== null);

    return {
      ok: true,
      connected: true,
      code: 'OK',
      message: `${operators.length} operator berhasil dimuat.`,
      data: operators,
    };
  }

  async getProducts(countryId: string, platformId: string): Promise<SupplierResult<SupplierProduct[]>> {
    const cId = Number(countryId);
    const pId = Number(platformId);
    if (!Number.isInteger(cId) || cId <= 0 || !Number.isInteger(pId) || pId <= 0) {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'country_id dan platform_id wajib berupa bilangan bulat positif.',
        data: [],
      };
    }

    const res = await this.requestJson(
      `/services?country_id=${encodeURIComponent(String(cId))}&platform_id=${encodeURIComponent(String(pId))}`,
    );
    if (!res.ok) {
      return { ok: false, connected: false, code: 'SUPPLIER_ERROR', message: res.message, data: [] };
    }

    const items = extractArray(res.data, ['services', 'products', 'prices', 'items', 'results']);
    const products: SupplierProduct[] = items
      .map((item) => {
        const idNum = toFiniteNumber(item.id ?? item.product_id);
        const price = toFiniteNumber(item.price ?? item.cost ?? item.amount) ?? 0;
        const stock = toFiniteNumber(item.stock ?? item.count ?? item.available ?? item.quantity) ?? 0;
        const name =
          toStr(item.name ?? item.service_name ?? item.label ?? item.title) ||
          (idNum !== null ? `Server #${Math.trunc(idNum)}` : '');
        const operatorName = toStr(item.operator_name ?? item.operator) || undefined;
        if (idNum === null) return null;
        return {
          id: Math.trunc(idNum),
          name,
          price,
          stock,
          operatorName,
        } as SupplierProduct;
      })
      .filter((x): x is SupplierProduct => x !== null)
      .sort((a, b) => a.price - b.price);

    return {
      ok: true,
      connected: true,
      code: 'OK',
      message: `${products.length} opsi harga berhasil dimuat.`,
      data: products,
    };
  }

  async createOrder(input: SupplierOrderRequest): Promise<SupplierResult<SupplierOrderCreated | null>> {
    const env = this.readEnv();
    if (!env.envConfigured) {
      return this.notConnected(null, 'Layanan pemesanan sedang dalam proses persiapan.');
    }

    if (!env.orderLiveEnabled) {
      return {
        ok: false,
        connected: false,
        code: 'ORDER_LIVE_DISABLED',
        message: 'Pemesanan nomor virtual sedang dalam mode pengujian dan belum dibuka untuk transaksi langsung.',
        data: null,
      };
    }

    const payload: Record<string, unknown> = {};
    if (input.productId && Number.isInteger(input.productId) && input.productId > 0) {
      payload.product_id = input.productId;
    } else {
      if (input.countryId && Number.isInteger(input.countryId) && input.countryId > 0) {
        payload.country_id = input.countryId;
      }
      if (input.platformId && Number.isInteger(input.platformId) && input.platformId > 0) {
        payload.platform_id = input.platformId;
      }
      if (input.operatorId && Number.isInteger(input.operatorId) && input.operatorId > 0) {
        payload.operator_id = input.operatorId;
      }
    }

    if (input.serviceName && input.serviceName.trim()) {
      payload.service_name = input.serviceName.trim().slice(0, 100);
    }
    if (input.countryName && input.countryName.trim()) {
      payload.country_name = input.countryName.trim().slice(0, 80);
    }
    if (typeof input.price === 'number' && Number.isFinite(input.price) && input.price > 0) {
      payload.price = Math.round(input.price);
    }

    if (!payload.product_id && !(payload.country_id && (payload.platform_id || payload.service_name))) {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'Lengkapi pilihan layanan dan negara terlebih dahulu.',
        data: null,
      };
    }

    const res = await this.requestJson('/order', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return { ok: false, connected: true, code: 'SUPPLIER_ERROR', message: res.message, data: null };
    }

    const raw = asRecord(res.data);
    if (!raw || raw.success !== true) {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: (raw && typeof raw.message === 'string' && raw.message) || 'Pesanan tidak dapat diproses saat ini.',
        data: null,
      };
    }

    const orderId = toStr(raw.order_id);
    const phone = toStr(raw.phone);
    const price = toFiniteNumber(raw.price) ?? 0;
    const walletBalance = toFiniteNumber(raw.wallet_balance);

    if (!orderId || !phone) {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'Data nomor virtual belum diterima lengkap. Silakan coba kembali.',
        data: null,
      };
    }

    return {
      ok: true,
      connected: true,
      code: 'OK',
      message: 'Pesanan nomor virtual berhasil dibuat.',
      data: { orderId, phone, price, walletBalance },
    };
  }

  async checkOtp(supplierOrderId: string): Promise<SupplierResult<SupplierCheckResult | null>> {
    const cleanId = supplierOrderId.trim();
    if (!cleanId) {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'order_id wajib diisi.',
        data: null,
      };
    }

    const res = await this.requestJson(`/check?order_id=${encodeURIComponent(cleanId)}`);
    if (!res.ok) {
      return { ok: false, connected: true, code: 'SUPPLIER_ERROR', message: res.message, data: null };
    }

    const raw = asRecord(res.data) ?? {};
    const nested = asRecord(raw.data) ?? raw;
    const otpCandidate = toStr(
      nested.otp ?? nested.otp_code ?? nested.code ?? nested.sms ?? raw.otp ?? raw.otp_code ?? raw.code,
    );
    const rawStatus = toStr(nested.status ?? raw.status).toLowerCase();
    const phone = toStr(nested.phone ?? raw.phone) || undefined;

    let status = 'active';
    if (rawStatus === 'completed' || rawStatus === 'done') {
      status = 'completed';
    } else if (rawStatus === 'cancelled' || rawStatus === 'canceled' || rawStatus === 'cancel') {
      status = 'cancelled';
    } else if (rawStatus === 'expired' || rawStatus === 'timeout') {
      status = 'expired';
    }

    return {
      ok: true,
      connected: true,
      code: 'OK',
      message: otpCandidate ? `OTP diterima: ${otpCandidate}` : 'Menunggu OTP masuk...',
      data: {
        orderId: cleanId,
        otpCode: otpCandidate || null,
        status,
        rawStatus: rawStatus || undefined,
        phone,
      },
    };
  }

  async resendOtp(supplierOrderId: string): Promise<SupplierResult<SupplierResendResult | null>> {
    const cleanId = supplierOrderId.trim();
    if (!cleanId) {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'ID pesanan wajib diisi.',
        data: null,
      };
    }

    const env = this.readEnv();
    if (!env.envConfigured) {
      return this.notConnected(null, 'Layanan kirim ulang OTP sedang dalam proses persiapan.');
    }

    try {
      const response = await fetch(`${env.orderBaseUrl}/resend`, {
        method: 'POST',
        headers: this.headers(true),
        body: JSON.stringify({ order_id: cleanId }),
        signal: AbortSignal.timeout(20_000),
      });
      const contentType = response.headers.get('content-type') ?? '';
      const raw = contentType.includes('application/json') ? await response.json() : null;
      const obj = asRecord(raw);

      if (!obj) {
        return {
          ok: false,
          connected: true,
          code: 'SUPPLIER_ERROR',
          message: 'Tidak dapat memproses respons kirim ulang OTP. Coba lagi beberapa saat.',
          data: null,
        };
      }

      if (obj.success === true) {
        return {
          ok: true,
          connected: true,
          code: 'OK',
          message: 'Permintaan kode OTP baru berhasil dikirim. Sistem akan memeriksa OTP setiap 5 detik.',
          data: { orderId: cleanId },
        };
      }

      if (obj.expired === true) {
        return {
          ok: false,
          connected: true,
          code: 'SUPPLIER_ERROR',
          message: 'Masa aktif nomor sudah berakhir (lebih dari 20 menit) atau pesanan telah selesai. Silakan buat pesanan baru.',
          data: { orderId: cleanId, expired: true },
        };
      }

      if (obj.no_otp === true) {
        return {
          ok: false,
          connected: true,
          code: 'SUPPLIER_ERROR',
          message: 'Kirim ulang hanya bisa dipakai setelah OTP pertama masuk. Silakan tunggu OTP pertama terlebih dahulu.',
          data: { orderId: cleanId, noOtp: true },
        };
      }

      if (obj.cooldown === true) {
        const waitSeconds = Math.max(1, Math.ceil(toFiniteNumber(obj.wait_seconds) ?? 10));
        return {
          ok: false,
          connected: true,
          code: 'SUPPLIER_ERROR',
          message: `Mohon tunggu ${waitSeconds} detik sebelum mengirim ulang OTP lagi.`,
          data: { orderId: cleanId, cooldown: true, waitSeconds },
        };
      }

      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'Kirim ulang OTP belum berhasil saat ini. Saldo Anda tidak terpotong, silakan coba lagi 10–30 detik kemudian.',
        data: { orderId: cleanId },
      };
    } catch {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'Koneksi kirim ulang OTP sedang terkendala. Saldo Anda tetap aman, silakan coba lagi sebentar lagi.',
        data: null,
      };
    }
  }

  async cancelOrder(supplierOrderId: string): Promise<SupplierResult<SupplierCancelResult | null>> {
    const cleanId = supplierOrderId.trim();
    if (!cleanId) {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'ID pesanan wajib diisi.',
        data: null,
      };
    }

    const env = this.readEnv();
    if (!env.envConfigured) {
      return this.notConnected(null, 'Layanan pembatalan pesanan sedang dalam proses persiapan.');
    }

    try {
      const response = await fetch(`${env.orderBaseUrl}/cancel`, {
        method: 'POST',
        headers: this.headers(true),
        body: JSON.stringify({ order_id: cleanId }),
        signal: AbortSignal.timeout(20_000),
      });
      const contentType = response.headers.get('content-type') ?? '';
      const raw = contentType.includes('application/json') ? await response.json() : null;
      const obj = asRecord(raw);

      if (!obj) {
        return {
          ok: false,
          connected: true,
          code: 'SUPPLIER_ERROR',
          message: 'Tidak dapat memproses respons pembatalan saat ini. Silakan coba lagi beberapa detik lagi.',
          data: null,
        };
      }

      if (obj.success === true) {
        return {
          ok: true,
          connected: true,
          code: 'OK',
          message: 'Pesanan berhasil dibatalkan. Jika belum ada OTP yang diterima, pesanan dibatalkan penuh.',
          data: {
            orderId: cleanId,
            walletBalance: toFiniteNumber(obj.wallet_balance),
            walletBalanceFormatted: toStr(obj.wallet_balance_formatted) || null,
          },
        };
      }

      if (obj.cooldown === true) {
        const waitSeconds = Math.max(1, Math.ceil(toFiniteNumber(obj.wait_seconds) ?? 10));
        return {
          ok: false,
          connected: true,
          code: 'SUPPLIER_ERROR',
          message: `Pembatalan terlalu cepat. Mohon tunggu ${waitSeconds} detik lalu coba batalkan kembali.`,
          data: { orderId: cleanId, cooldown: true, waitSeconds },
        };
      }

      if (obj.has_otp === true) {
        return {
          ok: false,
          connected: true,
          code: 'SUPPLIER_ERROR',
          message: 'Pesanan tidak dapat dibatalkan karena kode OTP sudah masuk. Silakan gunakan kode OTP tersebut.',
          data: { orderId: cleanId, hasOtp: true },
        };
      }

      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'Pembatalan belum berhasil saat ini. Silakan coba lagi beberapa detik lagi; pesanan tanpa OTP akan batal otomatis setelah 20 menit.',
        data: { orderId: cleanId },
      };
    } catch {
      return {
        ok: false,
        connected: true,
        code: 'SUPPLIER_ERROR',
        message: 'Koneksi pembatalan sedang terkendala. Silakan coba lagi; pesanan tanpa OTP tetap akan batal otomatis setelah 20 menit.',
        data: null,
      };
    }
  }

  async getHistory(): Promise<SupplierResult<unknown[]>> {
    return this.notConnected<unknown[]>(
      [],
      'Riwayat eksternal belum tersedia.',
    );
  }
}

export const supplierAdapter: SupplierAdapter = new BuyNokosAdapter();
