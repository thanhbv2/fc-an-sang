// GET /api/health — healthcheck + ping D1
import type { Env } from '../lib/env';
import type { Handler } from '../worker';

export const healthHandler: Handler = async (_request, env: Env) => {
  const r = await env.DB.prepare('SELECT COUNT(*) AS players FROM players').first<{ players: number }>();
  return Response.json({
    success: true,
    service: 'fc-an-sang',
    db: 'ok',
    players: r?.players ?? -1,
    time: new Date().toISOString(),
  });
};
