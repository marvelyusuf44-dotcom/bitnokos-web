export const BITNOKOS_LOGO =
  '/assets/aistudio/file_0000000058ec920bba46fc897ef88f3d_af315dca.png';

let authTokenMemory: string | null = null;
let dynamicTokenProvider: (() => Promise<string | null>) | null = null;

export function setAuthToken(token: string | null): void {
  authTokenMemory = token;
}

export function setTokenProvider(provider: (() => Promise<string | null>) | null): void {
  dynamicTokenProvider = provider;
}

export function getAuthToken(): string | null {
  return authTokenMemory;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: unknown;

  constructor(message: string, status: number, code?: string, data?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  let token = authTokenMemory;
  if (dynamicTokenProvider) {
    const fresh = await dynamicTokenProvider();
    if (fresh) token = fresh;
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : null) ||
      (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string'
        ? data.message
        : null) ||
      `Permintaan gagal (${res.status})`;
    const code =
      data && typeof data === 'object' && 'code' in data && typeof data.code === 'string'
        ? data.code
        : undefined;
    throw new ApiError(message, res.status, code, data);
  }

  return data as T;
}

export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function formatDateTime(iso: string | null | undefined, lang: 'id' | 'en' = 'id'): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTelegramUrl(handle: string): string {
  const clean = handle.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '');
  if (!clean) return 'https://t.me/';
  return `https://t.me/${clean}`;
}
