// GET /api/players/:slug — chi tiết + timeline
import { ApiError } from '../lib/http';
import type { Env } from '../lib/env';
import type { Handler } from '../worker';
import type { Result } from '../lib/match-service';

export const playerDetailHandler: Handler = async (_req, env: Env, params) => {
  const slug = params['1'];
  const player = await env.DB.prepare('SELECT * FROM players WHERE slug = ?1').bind(slug).first<{
    id: number; name: string; slug: string; status: string; pts: number; g: number; w: number; l: number; d: number; att: number; pen: number; is_guest: number;
  }>();
  if (!player) throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy cầu thủ');

  const rows = await env.DB
    .prepare(
      `SELECT m.id, m.date, m.result, mp.team
         FROM match_players mp JOIN matches m ON m.id = mp.match_id
        WHERE mp.player_id = ?1
        ORDER BY m.date DESC, m.id DESC`
    )
    .bind(player.id)
    .all<{ id: string; date: string; result: Result; team: number }>();

  const matches = (rows.results ?? []).map(r => {
    const myResult =
      r.result === 'DRAW' ? 'D' : (r.result === 'D1_WIN' ? r.team === 1 : r.team === 2) ? 'W' : 'L';
    return { id: r.id, date: r.date, result: r.result, myResult };
  });

  return Response.json({ success: true, player, matches });
};
