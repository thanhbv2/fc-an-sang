// Worker entry — FC ĂN SÁNG
// Routing: /api/* → handlers; còn lại → static assets (env.ASSETS).
import type { Env } from './lib/env';

export type Handler = (request: Request, env: Env, params: Record<string, string>) => Promise<Response>;

// Route table — endpoint đăng ký ở đây (Phase 4 sẽ thêm đầy đủ)
const routes: { pattern: RegExp; method: string; handler: Handler }[] = [];

export function route(pattern: string, method: string, handler: Handler) {
  routes.push({ pattern: new RegExp(`^${pattern}$`), method, handler });
}

function errorResponse(err: unknown): Response {
  const e = err as { status?: number; code?: string; message?: string };
  const status = typeof e?.status === 'number' ? e.status : 500;
  const code = e?.code ?? 'INTERNAL';
  const message = e?.message ?? 'Lỗi không xác định';
  if (status >= 500) console.error('[api]', err);
  return Response.json({ success: false, error: message, code }, { status });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        for (const r of routes) {
          const m = url.pathname.match(r.pattern);
          if (m && (r.method === '*' || r.method === request.method)) {
            // /api/products/:id → params[1] = id
            const params: Record<string, string> = {};
            m.slice(1).forEach((v, i) => { params[String(i + 1)] = v; });
            return await r.handler(request, env, params);
          }
        }
        return Response.json(
          { success: false, error: `Không tìm thấy endpoint ${request.method} ${url.pathname}`, code: 'NOT_FOUND' },
          { status: 404 }
        );
      } catch (err) {
        return errorResponse(err);
      }
    }
    // Static assets
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

// ── Route registration ───────────────────────────────────────────────────
import { healthHandler } from './api/health';
import { standingsHandler } from './api/standings';
import { matchesListHandler, matchDetailHandler } from './api/matches';
import { playerDetailHandler } from './api/players';
import { loginHandler, logoutHandler, meHandler, initHandler } from './api/auth';
import { createMatchHandler, updateMatchHandler, deleteMatchHandler } from './api/admin-matches';
import {
  createPlayerHandler, updatePlayerHandler, deletePlayerHandler, bulkAttHandler, summaryHandler,
} from './api/admin-players';

route('/api/health', 'GET', healthHandler);
// public
route('/api/standings', 'GET', standingsHandler);
route('/api/matches', 'GET', matchesListHandler);
route('/api/matches/([a-zA-Z0-9_-]+)', 'GET', matchDetailHandler);
route('/api/players/([a-z0-9-]+)', 'GET', playerDetailHandler);
// auth
route('/api/auth/login', 'POST', loginHandler);
route('/api/auth/logout', 'POST', logoutHandler);
route('/api/auth/me', 'GET', meHandler);
route('/api/admin/init', 'POST', initHandler);
// admin (require auth trong handler)
route('/api/admin/matches', 'POST', createMatchHandler);
route('/api/admin/matches/([a-zA-Z0-9_-]+)', 'PUT', updateMatchHandler);
route('/api/admin/matches/([a-zA-Z0-9_-]+)', 'DELETE', deleteMatchHandler);
route('/api/admin/players', 'POST', createPlayerHandler);
route('/api/admin/players/bulk-att', 'POST', bulkAttHandler); // đăng ký TRƯỚC pattern :id
route('/api/admin/players/([0-9]+)', 'PUT', updatePlayerHandler);
route('/api/admin/players/([0-9]+)', 'DELETE', deletePlayerHandler);
route('/api/admin/summary', 'GET', summaryHandler);
