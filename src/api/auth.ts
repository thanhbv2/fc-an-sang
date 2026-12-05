// POST /api/auth/login | POST /api/auth/logout | GET /api/auth/me | POST /api/admin/init
import { ApiError, ok, readJson, requireString } from '../lib/http';
import {
  assertLoginRate, clientIp, clearSessionCookie, createSession, getCookie, getSessionUser,
  hashPassword, recordLoginFailure, sessionCookie, verifyPassword,
} from '../lib/auth';
import type { Env } from '../lib/env';
import type { Handler } from '../worker';

export const loginHandler: Handler = async (request, env: Env) => {
  const body = await readJson<{ email?: string; password?: string }>(request);
  const email = requireString(body.email, 'email', 200).toLowerCase();
  const password = requireString(body.password, 'password', 200);
  const ip = clientIp(request);

  await assertLoginRate(env.DB, ip, email);

  const user = await env.DB
    .prepare('SELECT id, email, password_hash, role FROM users WHERE email = ?1')
    .bind(email)
    .first<{ id: number; email: string; password_hash: string; role: string }>();

  const valid = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !valid) {
    await recordLoginFailure(env.DB, ip, email);
    throw new ApiError(401, 'BAD_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
  }

  const token = await createSession(env.DB, user.id);
  await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?1").bind(user.id).run();

  return new Response(
    JSON.stringify({ success: true, user: { email: user.email, role: user.role } }),
    { status: 200, headers: { 'Content-Type': 'application/json', 'Set-Cookie': sessionCookie(token) } }
  );
};

export const logoutHandler: Handler = async (request, env: Env) => {
  const user = await getSessionUser(env.DB, request);
  if (user) {
    const token = getCookie(request, 'fc_session');
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?1').bind(token).run();
  }
  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Set-Cookie': clearSessionCookie() },
  });
};

export const meHandler: Handler = async (request, env: Env) => {
  const user = await getSessionUser(env.DB, request);
  if (!user) return Response.json({ success: false, error: 'Chưa đăng nhập', code: 'UNAUTHORIZED' }, { status: 401 });
  return ok({ success: true, user });
};

/**
 * POST /api/admin/init — tạo admin ĐẦU TIÊN (một lần).
 * Yêu cầu header X-Init-Token khớp biến môi trường ADMIN_INIT_TOKEN.
 * Sau khi đã có user, endpoint tự vô hiệu.
 */
export const initHandler: Handler = async (request, env: Env) => {
  const token = request.headers.get('X-Init-Token') ?? '';
  if (!env.ADMIN_INIT_TOKEN || token !== env.ADMIN_INIT_TOKEN) {
    throw new ApiError(403, 'FORBIDDEN', 'Init token không hợp lệ');
  }
  const existing = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>();
  if ((existing?.n ?? 0) > 0) throw new ApiError(409, 'ALREADY_INITIALIZED', 'Đã có quản trị viên');

  const body = await readJson<{ email?: string; password?: string }>(request);
  const email = requireString(body.email, 'email', 200).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ApiError(422, 'VALIDATION', 'Email không hợp lệ');
  const password = requireString(body.password, 'password', 200);
  if (password.length < 10) throw new ApiError(422, 'VALIDATION', 'Mật khẩu tối thiểu 10 ký tự');

  const hash = await hashPassword(password);
  const r = await env.DB
    .prepare('INSERT INTO users (email, password_hash, role) VALUES (?1, ?2, ?3)')
    .bind(email, hash, 'admin')
    .run();
  await env.DB
    .prepare("INSERT INTO match_events (match_id, actor_user_id, action, payload) VALUES (NULL, ?1, 'admin_init', '{}')")
    .bind(r.meta.last_row_id as unknown as number)
    .run();
  return ok({ success: true, message: 'Đã tạo quản trị viên. Hãy đăng nhập và đổi mật khẩu.' });
};
