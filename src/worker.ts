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

// ── Route registration (health) ─────────────────────────────────────────
import { healthHandler } from './api/health';
route('/api/health', 'GET', healthHandler);
