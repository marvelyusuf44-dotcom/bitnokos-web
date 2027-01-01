import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import { loadStore, saveStore } from './store.ts';
import type { StoredUser, UserRole } from './types.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32);
const ADMIN_BOOTSTRAP_EMAIL = 'marvelyusuf44@gmail.com';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedProjectId: string | null = null;
function getFirebaseProjectId(): string | null {
  if (cachedProjectId !== null) return cachedProjectId || null;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) {
      cachedProjectId = '';
      return null;
    }
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
    cachedProjectId = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
    return cachedProjectId || null;
  } catch {
    cachedProjectId = '';
    return null;
  }
}

let googleCertsCache: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (googleCertsCache && googleCertsCache.expiresAt > now) {
    return googleCertsCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Google x509 certs (${res.status})`);
  }
  const cacheControl = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
  const certs = (await res.json()) as Record<string, string>;
  googleCertsCache = {
    certs,
    expiresAt: now + maxAgeSec * 1000,
  };
  return certs;
}

interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseIdentity | null> {
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;

  const segments = token.split('.');
  if (segments.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = segments;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();

    const sigBuf = Buffer.from(signatureB64, 'base64url');
    if (!verifier.verify(cert, sigBuf)) {
      return null;
    }

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 128) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 80) : '',
    };
  } catch {
    return null;
  }
}

function getSigningSecret(): Buffer {
  const configured = process.env.SESSION_SECRET;
  if (configured && configured.trim().length >= 16) {
    return Buffer.from(configured.trim(), 'utf-8');
  }
  return EPHEMERAL_SECRET;
}

export function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function verifyAdminPasscode(input: string): boolean {
  const expected = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim() ?? '';
  if (!expected) {
    return false;
  }
  const a = Buffer.from(input, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

interface TokenPayload {
  sub: string;
  role: UserRole;
  exp: number;
}

export function signAuthToken(userId: string, role: UserRole): string {
  const payload: TokenPayload = {
    sub: userId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, signature] = parts;
  if (!encoded || !signature) {
    return null;
  }
  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(signature, 'utf-8');
  const expBuf = Buffer.from(expected, 'utf-8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
    if (!parsed.sub || !parsed.role || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
  firebaseAuth?: VerifiedFirebaseIdentity;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();

  // 1) Check Firebase ID token (3-segment RS256 JWT)
  if (token.split('.').length === 3) {
    const fbIdentity = await verifyFirebaseIdToken(token);
    if (!fbIdentity) {
      res.status(401).json({ error: 'Token Firebase tidak valid atau sudah kedaluwarsa. Silakan masuk kembali.' });
      return;
    }
    const store = loadStore();
    const existing = store.users.find((u) => u.id === fbIdentity.uid);
    const isAdminEmail =
      fbIdentity.emailVerified && fbIdentity.email === ADMIN_BOOTSTRAP_EMAIL;

    if (existing) {
      if (existing.status === 'suspended') {
        res.status(403).json({ error: 'Akun sedang dinonaktifkan oleh administrator.' });
        return;
      }
      req.authUser = existing;
    } else {
      const now = new Date().toISOString();
      const newUser: StoredUser = {
        id: fbIdentity.uid,
        name: fbIdentity.name || fbIdentity.email.split('@')[0] || 'Pengguna BitNokos',
        email: fbIdentity.email,
        role: isAdminEmail ? 'admin' : 'customer',
        status: 'active',
        passwordSalt: '',
        passwordHash: '',
        balance: 0,
        bonusBalance: 0,
        referralCode: `BN-${fbIdentity.uid.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}`,
        referredBy: null,
        language: 'id',
        createdAt: now,
        lastLoginAt: now,
      };
      store.users.push(newUser);
      saveStore(store);
      req.authUser = newUser;
    }
    req.firebaseAuth = fbIdentity;
    next();
    return;
  }

  // 2) Legacy local HMAC bearer token fallback
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.' });
    return;
  }
  const store = loadStore();
  const user = store.users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Akun tidak ditemukan.' });
    return;
  }
  if (user.status === 'suspended') {
    res.status(403).json({ error: 'Akun sedang dinonaktifkan oleh administrator.' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak. Diperlukan hak akses administrator.' });
    return;
  }
  next();
}
