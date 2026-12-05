// Admin: POST /api/admin/players | PUT /api/admin/players/:id | DELETE /api/admin/players/:id
//        POST /api/admin/players/bulk-att | GET /api/admin/summary
import { ApiError, readJson, requireInt, requireString } from '../lib/http';
import { requireAdmin } from '../lib/auth';
import { normName, slugify } from '../lib/norm';
import { resolvePlayer } from '../lib/match-service';
import type { Env } from '../lib/env';
import type { Handler } from '../worker';

const STATUSES = ['Không đá', 'Đội 1', 'Đội 2'] as const;

/** POST /api/admin/players — thêm cầu thủ mới. */
export const createPlayerHandler: Handler = async (request, env: Env) => {
  await requireAdmin(env.DB, request);
  const body = await readJson<{ name?: string; status?: string }>(request);
  const name = requireString(body.name, 'name', 80);
  const status = body.status && (STATUSES as readonly string[]).includes(body.status) ? body.status : 'Không đá';
  const slug = slugify(name);
  const exists = await env.DB.prepare('SELECT id FROM players WHERE slug = ?1').bind(slug).first();
  if (exists) throw new ApiError(409, 'DUPLICATE', 'Cầu thủ đã tồn tại (trùng slug)');
  const r = await env.DB
    .prepare('INSERT INTO players (name, slug, status, is_guest) VALUES (?1, ?2, ?3, 0)')
    .bind(name, slug, status)
    .run();
  const id = r.meta.last_row_id as unknown as number;
  await env.DB.prepare('INSERT INTO player_aliases (alias, player_id) VALUES (?1, ?2)').bind(normName(name), id).run();
  return Response.json({ success: true, player: { id, name, slug } }, { status: 201 });
};

/** PUT /api/admin/players/:id — sửa thủ công (giữ bất biến g = w+l+d, pts tự do). */
export const updatePlayerHandler: Handler = async (request, env: Env, params) => {
  const admin = await requireAdmin(env.DB, request);
  const id = requireInt(params['1'], 'id', 1);
  const cur = await env.DB.prepare('SELECT * FROM players WHERE id = ?1').bind(id).first<{
    name: string; slug: string; status: string; pts: number; w: number; l: number; d: number; att: number; pen: number;
  }>();
  if (!cur) throw new ApiError(404, 'NOT_FOUND', 'Không tìm thấy cầu thủ');

  const body = await readJson<Record<string, unknown>>(request);
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : cur.name;
  const status = typeof body.status === 'string' && (STATUSES as readonly string[]).includes(body.status) ? body.status : cur.status;
  const w = body.w !== undefined ? requireInt(body.w, 'w') : cur.w;
  const l = body.l !== undefined ? requireInt(body.l, 'l') : cur.l;
  const d = body.d !== undefined ? requireInt(body.d, 'd') : cur.d;
  const att = body.att !== undefined ? requireInt(body.att, 'att') : cur.att;
  const pen = body.pen !== undefined ? requireInt(body.pen, 'pen') : cur.pen;
  const pts = body.pts !== undefined ? requireInt(body.pts, 'pts') : cur.pts;
  const g = w + l + d;

  const newSlug = slugify(name);
  const slugTaken = newSlug !== cur.slug
    ? await env.DB.prepare('SELECT id FROM players WHERE slug = ?1 AND id != ?2').bind(newSlug, id).first()
    : null;
  if (slugTaken) throw new ApiError(409, 'DUPLICATE', 'Tên mới trùng slug cầu thủ khác');

  const stmts: D1PreparedStatement[] = [
    env.DB
      .prepare(`UPDATE players SET name=?1, slug=?2, status=?3, pts=?4, g=?5, w=?6, l=?7, d=?8, att=?9, pen=?10, updated_at=datetime('now') WHERE id=?11`)
      .bind(name, newSlug, status, pts, g, w, l, d, att, pen, id),
  ];
  if (normName(name) !== normName(cur.name)) {
    stmts.push(env.DB.prepare('INSERT OR IGNORE INTO player_aliases (alias, player_id) VALUES (?1, ?2)').bind(normName(name), id));
  }
  stmts.push(
    env.DB.prepare("INSERT INTO match_events (actor_user_id, action, payload) VALUES (?1, 'player_update', ?2)")
      .bind(admin.id, JSON.stringify({ id, before: cur, after: { name, status, pts, g, w, l, d, att, pen } }))
  );
  await env.DB.batch(stmts);
  return Response.json({ success: true, player: { id, name, slug: newSlug, g, w, l, d, att, pen, pts, status } });
};

/** DELETE /api/admin/players/:id — chỉ cho phép nếu chưa đá trận nào. */
export const deletePlayerHandler: Handler = async (request, env: Env, params) => {
  const admin = await requireAdmin(env.DB, request);
  const id = requireInt(params['1'], 'id', 1);
  const played = await env.DB.prepare('SELECT COUNT(*) AS n FROM match_players WHERE player_id = ?1').bind(id).first<{ n: number }>();
  if ((played?.n ?? 0) > 0) throw new ApiError(409, 'HAS_MATCHES', 'Cầu thủ đã tham gia trận — không thể xoá');
  const stmts = [
    env.DB.prepare('DELETE FROM player_aliases WHERE player_id = ?1').bind(id),
    env.DB.prepare('DELETE FROM players WHERE id = ?1').bind(id),
    env.DB.prepare("INSERT INTO match_events (actor_user_id, action, payload) VALUES (?1, 'player_delete', ?2)").bind(admin.id, JSON.stringify({ id })),
  ];
  await env.DB.batch(stmts);
  return Response.json({ success: true, deleted: id });
};

/** POST /api/admin/players/bulk-att — cộng chuyên cần: att+1 và pts+1. */
export const bulkAttHandler: Handler = async (request, env: Env) => {
  const admin = await requireAdmin(env.DB, request);
  const body = await readJson<{ names?: string[] }>(request);
  if (!Array.isArray(body.names) || !body.names.length) throw new ApiError(422, 'VALIDATION', 'Cần ít nhất 1 tên');
  if (body.names.length > 100) throw new ApiError(422, 'VALIDATION', 'Tối đa 100 cầu thủ mỗi lần');

  const ids: number[] = [];
  for (const raw of body.names) ids.push(await resolvePlayer(env.DB, requireString(raw, 'names[]', 80)));

  const stmts: D1PreparedStatement[] = ids.map(id =>
    env.DB
      .prepare(`UPDATE players SET att = att + 1, pts = pts + 1, updated_at = datetime('now') WHERE id = ?1`)
      .bind(id)
  );
  stmts.push(
    env.DB.prepare("INSERT INTO match_events (actor_user_id, action, payload) VALUES (?1, 'bulk_att', ?2)")
      .bind(admin.id, JSON.stringify({ names: body.names }))
  );
  await env.DB.batch(stmts);
  return Response.json({ success: true, updated: ids.length });
};

/** GET /api/admin/summary — số liệu dashboard. */
export const summaryHandler: Handler = async (request, env: Env) => {
  await requireAdmin(env.DB, request);
  const [players, guests, matches, lastMatch, users] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM players WHERE is_guest = 0').first<{ n: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM players WHERE is_guest = 1').first<{ n: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM matches').first<{ n: number }>(),
    env.DB.prepare('SELECT date, result FROM matches ORDER BY date DESC, id DESC LIMIT 1').first<{ date: string; result: string }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>(),
  ]);
  return Response.json({
    success: true,
    summary: {
      players: players?.n ?? 0,
      guests: guests?.n ?? 0,
      matches: matches?.n ?? 0,
      lastMatch: lastMatch ?? null,
      admins: users?.n ?? 0,
    },
  });
};
