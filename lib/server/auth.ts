import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { UserAccount, UserRole } from '../types';
import { AppModule, hasModuleAccess } from '../permissions';

const globalForAuth = globalThis as unknown as {
  __tbgAuthSecret?: string;
  __tbgRateLimit?: Map<string, { count: number; resetAt: number }>;
};

function getAuthSecret(): string {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    return process.env.AUTH_SECRET;
  }
  if (!globalForAuth.__tbgAuthSecret) {
    globalForAuth.__tbgAuthSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForAuth.__tbgAuthSecret;
}

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(
  password: string,
  storedHash: string,
  salt: string
): boolean {
  if (!password || !storedHash || !salt) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(storedHash, 'hex');
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

export interface TokenPayload {
  sub: string;
  username: string;
  fullName: string;
  role: UserRole;
  branchId: string;
  branchName: string;
  type: 'access' | 'refresh';
  exp: number;
  iat: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64').toString('utf8');
}

export function signToken(
  user: UserAccount,
  type: 'access' | 'refresh',
  ttlSeconds: number
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    branchId: user.branchId,
    branchName: user.branchName,
    type,
    iat: now,
    exp: now + ttlSeconds,
  };
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${base64UrlEncode(sig)}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = base64UrlEncode(
      crypto
        .createHmac('sha256', getAuthSecret())
        .update(`${header}.${body}`)
        .digest()
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    const payload = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function checkRateLimit(
  key: string,
  maxAttempts = 20,
  windowMs = 60_000
): boolean {
  if (!globalForAuth.__tbgRateLimit) {
    globalForAuth.__tbgRateLimit = new Map();
  }
  const now = Date.now();
  const entry = globalForAuth.__tbgRateLimit.get(key);
  if (!entry || entry.resetAt < now) {
    globalForAuth.__tbgRateLimit.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function authenticateRequest(
  req: NextRequest,
  requiredModule?: AppModule
): { user: TokenPayload } | { error: NextResponse } {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      error: NextResponse.json(
        { error: 'Unauthorized: Missing bearer token' },
        { status: 401 }
      ),
    };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload || payload.type !== 'access') {
    return {
      error: NextResponse.json(
        { error: 'Unauthorized: Invalid or expired token' },
        { status: 401 }
      ),
    };
  }
  if (requiredModule && !hasModuleAccess(payload.role, requiredModule)) {
    return {
      error: NextResponse.json(
        { error: 'Forbidden: Insufficient role permissions' },
        { status: 403 }
      ),
    };
  }
  return { user: payload };
}

export function validateExternalUrl(rawUrl: string): { valid: boolean; reason?: string } {
  if (!rawUrl || !rawUrl.trim()) return { valid: true };
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, reason: 'Only HTTP/HTTPS URLs are permitted' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return { valid: false, reason: 'Private or loopback addresses are blocked' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Invalid URL format' };
  }
}

export function sanitizeImageDataUrl(dataUrl?: string): string | undefined {
  if (!dataUrl) return undefined;
  const trimmed = dataUrl.trim();
  if (
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/webp;base64,')
  ) {
    if (trimmed.length > 2_500_000) return undefined;
    return trimmed;
  }
  return undefined;
}
