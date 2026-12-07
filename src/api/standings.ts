// GET /api/standings — thay thế STANDINGS cho frontend
import type { Env } from '../lib/env';
import type { Handler } from '../worker';

export const standingsHandler: Handler = async (_req, env: Env) => {
  const { results } = await env.DB.prepare(
    `SELECT id, name, slug, status, pts, g, w, l, d, att, pen
       FROM players
      WHERE is_guest = 0
      ORDER BY pts DESC, w DESC, g DESC, name ASC`
  ).all<{ id: number; name: string; slug: string; status: string; pts: number; g: number; w: number; l: number; d: number; att: number; pen: number }>();

  // Shape khớp STANDINGS cũ (kèm rank tính động) + id/slug cho admin
  const players = (results ?? []).map((p, i) => ({
    id: p.id,
    rank: i + 1,
    name: p.name,
    slug: p.slug,
    pts: p.pts,
    g: p.g,
    w: p.w,
    l: p.l,
    d: p.d,
    att: p.att,
    pen: p.pen,
    status: p.status,
  }));
  return Response.json({ success: true, players });
};
