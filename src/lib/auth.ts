// Auth: PBKDF2 password hashing + session + rate limit
import { ApiError } from './http';

const PBKDF2_ITER = 100_000;
const SESSION_COOKIE = 'fc_session';
const SESSION_TTL_DAYS = 7;

function b64(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function b64bytes(s: string): Uint8Array {
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITER }, key, 256);
  return `pbkdf2$${PBKDF2_ITER}$${b64(salt.buffer)}$${b64(bits)}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iter = parseInt(parts[1], 10);
  const salt = b64bytes(parts[2]);
  const expected = parts[3];
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
  const got = b64(bits);
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

// ── Session ──────────────────────────────────────────────────────────────
export function newToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function createSession(db: D1Database, userId: number): Promise<string> {
  const token = newToken();
  await db
    .prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?1, ?2, datetime('now', '+7 days'))")
    .bind(token, userId)
    .run();
  return token;
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_DAYS * 86400}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function getCookie(request: Request, name: string): string | null {
  const raw = request.headers.get('Cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export interface SessionUser {
  id: number;
  email: string;
  role: string;
}

export async function getSessionUser(db: D1Database, request: Request): Promise<SessionUser | null> {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.role, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token = ?1`
    )
    .bind(token)
    .first<{ id: number; email: string; role: string; expires_at: string }>();
  if (!row) return null;
  if (new Date(row.expires_at + 'Z').getTime() < Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE token = ?1').bind(token).run();
    return null;
  }
  return { id: row.id, email: row.email, role: row.role };
}

export async function requireAdmin(db: D1Database, request: Request): Promise<SessionUser> {
  const user = await getSessionUser(db, request);
  if (!user) throw new ApiError(401, 'UNAUTHORIZED', 'Cần đăng nhập quản trị');
  return user;
}

// ── Rate limit login (5 thất bại / 60s / IP+email) ───────────────────────
export async function recordLoginFailure(db: D1Database, ip: string, email: string): Promise<void> {
  await db
    .prepare("INSERT INTO login_attempts (ip, email, at) VALUES (?1, ?2, datetime('now'))")
    .bind(ip, email)
    .run();
}

export async function assertLoginRate(db: D1Database, ip: string, email: string): Promise<void> {
  await db.prepare("DELETE FROM login_attempts WHERE at < datetime('now', '-15 minutes')").run();
  const r = await db
    .prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ?1 AND email = ?2 AND at > datetime('now', '-60 seconds')")
    .bind(ip, email)
    .first<{ n: number }>();
  if ((r?.n ?? 0) >= 5) throw new ApiError(429, 'RATE_LIMITED', 'Thử lại sau 1 phút');
}

export function clientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ??
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    'unknown'
  );
}
