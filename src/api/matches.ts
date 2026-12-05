// GET /api/matches — thay thế MATCHES cho frontend
// GET /api/matches/:id
import { ApiError } from '../lib/http';
import type { Env } from '../lib/env';
import type { Handler } from '../worker';

async function assembleMatches(db: D1Database, matchId?: string, limit = 500) {
  const { results } = await db
    .prepare(
      `SELECT m.id, m.date, m.result, m.note
         FROM matches m
        ${matchId ? 'WHERE m.id = ?1' : ''}
        ORDER BY m.date DESC, m.id DESC
        LIMIT ?${matchId ? 2 : 1}`
    )
    .bind(...(matchId ? [matchId, limit] : [limit]))
    .all<{ id: string; date: string; result: string; note: string }>();

  if (matchId && !(results ?? []).length) throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy trận');

  const ids = (results ?? []).map(r => r.id);
  const byMatch = new Map<string, { id: string; date: string; result: string; note: string; team1: string[]; team2: string[] }>();
  for (const r of results ?? []) {
    byMatch.set(r.id, { id: r.id, date: r.date, result: r.result, note: r.note, team1: [], team2: [] });
  }

  if (ids.length) {
    // chunk IN (max 40 tham số mỗi chunk)
    for (let i = 0; i < ids.length; i += 40) {
      const chunk = ids.slice(i, i + 40);
      const placeholders = chunk.map((_, j) => `?${j + 1}`).join(',');
      const rows = await db
        .prepare(
          `SELECT mp.match_id, mp.team, p.name
             FROM match_players mp JOIN players p ON p.id = mp.player_id
            WHERE mp.match_id IN (${placeholders})`
        )
        .bind(...chunk)
        .all<{ match_id: string; team: number; name: string }>();
      for (const r of rows.results ?? []) {
        const m = byMatch.get(r.match_id);
        if (!m) continue;
        (r.team === 1 ? m.team1 : m.team2).push(r.name);
      }
    }
  }

  const list = [...byMatch.values()];
  return list.map(m => ({
    id: m.id,
    date: m.date,
    team1: { players: m.team1 },
    team2: { players: m.team2 },
    result: m.result,
    note: m.note,
  }));
}

export const matchesListHandler: Handler = async (req, env: Env) => {
  const url = new URL(req.url);
  const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '500', 10) || 500, 500);
  const matches = await assembleMatches(env.DB, undefined, limit);
  return Response.json({ success: true, matches });
};

export const matchDetailHandler: Handler = async (_req, env: Env, params) => {
  const matches = await assembleMatches(env.DB, params['1']);
  return Response.json({ success: true, match: matches[0] });
};
