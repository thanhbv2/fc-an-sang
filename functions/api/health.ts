// GET /api/health — healthcheck + ping D1
interface Env {
  DB: D1Database;
}

export const onRequestGet = async ({ env }: { env: Env }): Promise<Response> => {
  try {
    const r = await env.DB.prepare('SELECT COUNT(*) AS players FROM players').first<{ players: number }>();
    return Response.json({
      success: true,
      service: 'fc-an-sang',
      db: 'ok',
      players: r?.players ?? -1,
      time: new Date().toISOString(),
    });
  } catch (e) {
    return Response.json(
      { success: false, error: e instanceof Error ? e.message : 'DB error', code: 'DB_DOWN' },
      { status: 503 }
    );
  }
};
