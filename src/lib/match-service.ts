// Nghiệp vụ trận đấu: resolve tên cầu thủ + transaction cập nhật stats.
// Bất biến (kiểm chứng trên 67/67 cầu thủ): pts = 3w + 2d + l + att - pen
import { ApiError } from './http';
import { normName, slugify } from './norm';

export type Result = 'D1_WIN' | 'D2_WIN' | 'DRAW';

export interface PlayerRow {
  id: number;
  name: string;
  slug: string;
  status: string;
  pts: number;
  g: number;
  w: number;
  l: number;
  d: number;
  att: number;
  pen: number;
  is_guest: number;
}

export function outcomeFor(team: 1 | 2, result: Result): 'win' | 'lose' | 'draw' {
  if (result === 'DRAW') return 'draw';
  if (result === 'D1_WIN') return team === 1 ? 'win' : 'lose';
  return team === 2 ? 'win' : 'lose';
}

/** Tìm/ tạo player từ tên (qua alias đã chuẩn hoá). */
export async function resolvePlayer(db: D1Database, name: string, isGuest = true): Promise<number> {
  const norm = normName(name);
  if (!norm) throw new ApiError(422, 'VALIDATION', 'Tên cầu thủ trống');
  const hit = await db
    .prepare(
      `SELECT p.id FROM player_aliases a JOIN players p ON p.id = a.player_id WHERE a.alias = ?1`
    )
    .bind(norm)
    .first<{ id: number }>();
  if (hit) return hit.id;

  if (!isGuest) throw new ApiError(422, 'UNKNOWN_PLAYER', `Không tìm thấy cầu thủ: ${name}`);

  // tạo guest player
  const insert = await db
    .prepare('INSERT INTO players (name, slug, is_guest) VALUES (?1, ?2, 1)')
    .bind(name, slugify(name))
    .run();
  const id = insert.meta.last_row_id as unknown as number;
  await db.prepare('INSERT INTO player_aliases (alias, player_id) VALUES (?1, ?2)').bind(norm, id).run();
  return id;
}

export interface Lineup {
  result: Result;
  team1: number[]; // player ids
  team2: number[];
}

/** Batch statements cập nhật stats: dir=+1 áp dụng, dir=-1 hoàn tác. */
export function statStatements(db: D1Database, lineup: Lineup, dir: 1 | -1): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  const add = (ids: number[], team: 1 | 2) => {
    const outcome = outcomeFor(team, lineup.result);
    for (const id of ids) {
      const dPts = outcome === 'win' ? 3 : outcome === 'draw' ? 2 : 1;
      const dW = outcome === 'win' ? 1 : 0;
      const dL = outcome === 'lose' ? 1 : 0;
      const dD = outcome === 'draw' ? 1 : 0;
      stmts.push(
        db
          .prepare(
            `UPDATE players
                SET pts = pts + ?1, g = g + ?2, w = w + ?3, l = l + ?4, d = d + ?5, updated_at = datetime('now')
              WHERE id = ?6`
          )
          .bind(dPts * dir, dir, dW * dir, dL * dir, dD * dir, id)
      );
    }
  };
  add(lineup.team1, 1);
  add(lineup.team2, 2);
  return stmts;
}

/** Đọc lineup hiện tại của 1 trận. */
export async function loadLineup(db: D1Database, matchId: string): Promise<Lineup | null> {
  const m = await db.prepare('SELECT result FROM matches WHERE id = ?1').bind(matchId).first<{ result: Result }>();
  if (!m) return null;
  const rows = await db
    .prepare('SELECT player_id, team FROM match_players WHERE match_id = ?1')
    .bind(matchId)
    .all<{ player_id: number; team: number }>();
  const team1: number[] = [];
  const team2: number[] = [];
  for (const r of rows.results ?? []) (r.team === 1 ? team1 : team2).push(r.player_id);
  return { result: m.result, team1, team2 };
}

/** Kiểm tra lineup input: không trùng giữa 2 đội / trong 1 đội. */
export function assertNoOverlap(team1: string[], team2: string[]): void {
  const seen = new Map<string, string>();
  for (const n of [...team1, ...team2]) {
    const norm = normName(n);
    if (seen.has(norm)) {
      throw new ApiError(422, 'OVERLAP', `Cầu thủ "${n}" xuất hiện nhiều hơn một lần (trùng với "${seen.get(norm)}")`);
    }
    seen.set(norm, n);
  }
}
