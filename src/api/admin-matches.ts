// Admin: POST /api/admin/matches | PUT /api/admin/matches/:id | DELETE /api/admin/matches/:id
import { ApiError, readJson, requireDate, requireEnum, requireString } from '../lib/http';
import { requireAdmin } from '../lib/auth';
import {
  assertNoOverlap, loadLineup, resolvePlayer, statStatements, type Lineup, type Result,
} from '../lib/match-service';
import type { Env } from '../lib/env';
import type { Handler } from '../worker';

const RESULTS = ['D1_WIN', 'D2_WIN', 'DRAW'] as const;

interface MatchPayload {
  date?: string;
  result?: string;
  team1?: string[];
  team2?: string[];
  note?: string;
}

async function parsePayload(request: Request) {
  const body = await readJson<MatchPayload>(request);
  const date = requireDate(body.date);
  const result = requireEnum(body.result, 'result', RESULTS);
  const t1 = body.team1;
  const t2 = body.team2;
  if (!Array.isArray(t1) || !Array.isArray(t2) || t1.length < 1 || t2.length < 1) {
    throw new ApiError(422, 'VALIDATION', 'Cả 2 đội cần ít nhất 1 cầu thủ');
  }
  if (t1.length > 30 || t2.length > 30) throw new ApiError(422, 'VALIDATION', 'Tối đa 30 cầu thủ mỗi đội');
  const team1 = t1.map(n => requireString(n, 'team1[]', 80));
  const team2 = t2.map(n => requireString(n, 'team2[]', 80));
  assertNoOverlap(team1, team2);
  const note = typeof body.note === 'string' ? body.note.slice(0, 300) : '';
  return { date, result: result as Result, team1, team2, note };
}

/** POST /api/admin/matches — thêm trận + transaction cộng stats. */
export const createMatchHandler: Handler = async (request, env: Env) => {
  const admin = await requireAdmin(env.DB, request);
  const { date, result, team1, team2, note } = await parsePayload(request);

  // resolve ids (tự tạo guest cho tên mới)
  const ids1: number[] = [];
  const ids2: number[] = [];
  for (const n of team1) ids1.push(await resolvePlayer(env.DB, n));
  for (const n of team2) ids2.push(await resolvePlayer(env.DB, n));

  const id = `match-${Date.now()}`;
  const lineup: Lineup = { result, team1: ids1, team2: ids2 };

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare('INSERT INTO matches (id, date, result, note) VALUES (?1, ?2, ?3, ?4)').bind(id, date, result, note),
  ];
  for (const pid of ids1) stmts.push(env.DB.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?1, ?2, 1)').bind(id, pid));
  for (const pid of ids2) stmts.push(env.DB.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?1, ?2, 2)').bind(id, pid));
  stmts.push(...statStatements(env.DB, lineup, 1));
  stmts.push(
    env.DB
      .prepare("INSERT INTO match_events (match_id, actor_user_id, action, payload) VALUES (?1, ?2, 'create', ?3)")
      .bind(id, admin.id, JSON.stringify({ date, result, team1, team2, note }))
  );

  await env.DB.batch(stmts);
  return Response.json({ success: true, match: { id, date, result } }, { status: 201 });
};

/** PUT /api/admin/matches/:id — sửa: hoàn tác stats cũ, áp dụng mới. */
export const updateMatchHandler: Handler = async (request, env: Env, params) => {
  const admin = await requireAdmin(env.DB, request);
  const matchId = params['1'];
  const old = await loadLineup(env.DB, matchId);
  if (!old) throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy trận');

  const { date, result, team1, team2, note } = await parsePayload(request);
  const ids1: number[] = [];
  const ids2: number[] = [];
  for (const n of team1) ids1.push(await resolvePlayer(env.DB, n));
  for (const n of team2) ids2.push(await resolvePlayer(env.DB, n));
  const nu: Lineup = { result, team1: ids1, team2: ids2 };

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare('DELETE FROM match_players WHERE match_id = ?1').bind(matchId),
    env.DB.prepare('UPDATE matches SET date = ?1, result = ?2, note = ?3, updated_at = datetime(\'now\') WHERE id = ?4')
      .bind(date, result, note, matchId),
  ];
  for (const pid of ids1) stmts.push(env.DB.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?1, ?2, 1)').bind(matchId, pid));
  for (const pid of ids2) stmts.push(env.DB.prepare('INSERT INTO match_players (match_id, player_id, team) VALUES (?1, ?2, 2)').bind(matchId, pid));
  stmts.push(...statStatements(env.DB, old, -1)); // hoàn tác
  stmts.push(...statStatements(env.DB, nu, 1));  // áp dụng mới
  stmts.push(
    env.DB
      .prepare("INSERT INTO match_events (match_id, actor_user_id, action, payload) VALUES (?1, ?2, 'update', ?3)")
      .bind(matchId, admin.id, JSON.stringify({ date, result, team1, team2, note }))
  );

  await env.DB.batch(stmts);
  return Response.json({ success: true, match: { id: matchId, date, result } });
};

/** DELETE /api/admin/matches/:id — xoá + hoàn tác stats. */
export const deleteMatchHandler: Handler = async (request, env: Env, params) => {
  const admin = await requireAdmin(env.DB, request);
  const matchId = params['1'];
  const old = await loadLineup(env.DB, matchId);
  if (!old) throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy trận');

  const stmts: D1PreparedStatement[] = [];
  stmts.push(...statStatements(env.DB, old, -1));
  stmts.push(env.DB.prepare('DELETE FROM matches WHERE id = ?1').bind(matchId)); // CASCADE match_players
  stmts.push(
    env.DB
      .prepare("INSERT INTO match_events (match_id, actor_user_id, action, payload) VALUES (?1, ?2, 'delete', ?3)")
      .bind(matchId, admin.id, JSON.stringify(old))
  );

  await env.DB.batch(stmts);
  return Response.json({ success: true, deleted: matchId });
};
