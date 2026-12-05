# Thiết kế Database — Cloudflare D1 (SQLite)

> Phase 2. Schema chỉ chứa các thực thể nghiệp vụ thật của FC ĂN SÁNG. Không có products/orders/categories (không thuộc nghiệp vụ).

## 0. Quy ước chung

- Thời gian: TEXT ISO8601 UTC (`datetime('now')`), D1 không có kiểu datetime riêng.
- Xoá mềm: KHÔNG dùng — dữ liệu nhỏ, `match_events` làm audit trail thay thế.
- Mọi FK bật `ON DELETE CASCADE`; mỗi connection D1 phải `PRAGMA foreign_keys = ON` (dùng chung qua helper).
- `rank` của cầu thủ tính động: `ROW_NUMBER() OVER (ORDER BY pts DESC)` — đã kiểm chứng pts giảm dần monotonic trên toàn bộ dữ liệu hiện có.

## 1. Bảng

### players — cầu thủ (67 bản ghi seed + guests)

| Cột | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | INTEGER | PK AUTOINCREMENT | |
| name | TEXT | NOT NULL | Tên hiển thị gốc (ví dụ "Tùng Lùn") |
| slug | TEXT | NOT NULL, UNIQUE | Sinh bằng thuật toán `slug()` của frontend (bỏ dấu, đ→d) — giữ URL `player.html?id=...` cũ |
| status | TEXT | NOT NULL DEFAULT 'Không đá', CHECK IN ('Không đá','Đội 1','Đội 2') | Dùng cho filter Đội 1/Đội 2 như hệ cũ |
| pts | INTEGER | NOT NULL DEFAULT 0 | Điểm tổng hợp (snapshot, cập nhật transaction khi thêm/sửa/xoá trận) |
| g, w, l, d | INTEGER | NOT NULL DEFAULT 0 | Trận/thắng/thua/hòa; g = w+l+d (bất biến, trigger CHECK) |
| att | INTEGER | NOT NULL DEFAULT 0 | Điểm chuyên cần (cộng tay) |
| pen | INTEGER | NOT NULL DEFAULT 0 | Điểm phạt (trừ) |
| is_guest | INTEGER | NOT NULL DEFAULT 0 | 1 = khách mời, chỉ xuất hiện trong matches |
| created_at / updated_at | TEXT | NOT NULL DEFAULT now | |

Index: `idx_players_pts (pts DESC)`, `idx_players_slug (slug)` (unique đã tạo).

Bất biến: `g = w + l + d` — kiểm tra ở tầng API (trigger SQLite trong D1 khó debug, validate trong transaction).

### matches — trận đấu (104 bản ghi seed)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id | TEXT | PK — giữ `match-<timestamp>` từ hệ cũ |
| date | TEXT | NOT NULL, CHECK `GLOB '____-__-__'` |
| result | TEXT | NOT NULL, CHECK IN ('D1_WIN','D2_WIN','DRAW') — chuẩn hoá `home`→D1_WIN, `away`→D2_WIN khi import |
| note | TEXT | NOT NULL DEFAULT '' |
| created_at / updated_at | TEXT | DEFAULT now |

Index: `idx_matches_date (date DESC)`.

### match_players — lineup (trận ↔ cầu thủ, nhiều-nhiều)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id | INTEGER | PK AUTOINCREMENT |
| match_id | TEXT | FK → matches.id, CASCADE |
| player_id | INTEGER | FK → players.id, CASCADE |
| team | INTEGER | NOT NULL CHECK IN (1,2) |

UNIQUE (match_id, player_id) — một cầu thủ không thể ở 2 đội trong cùng 1 trận.
Index: match_id, player_id.

### player_aliases — biến thể tên đã chuẩn hoá

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id | INTEGER | PK |
| alias | TEXT | NOT NULL UNIQUE — đã norm (bỏ dấu, lowercase) |
| player_id | INTEGER | FK → players.id, CASCADE |

Mục đích: khi admin nhập "Hai Trà Đá", norm → "hai tra da" → map tới "Hải Trà Đá". Seed tự sinh alias cho mọi tên chuẩn + các biến thể gặp trong dữ liệu cũ.

### users — quản trị viên

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id | INTEGER | PK |
| email | TEXT | NOT NULL UNIQUE (case-insensitive, lưu lowercase) |
| password_hash | TEXT | NOT NULL — `pbkdf2$sha256$<iter>$<salt-b64>$<hash-b64>` |
| role | TEXT | NOT NULL DEFAULT 'admin', CHECK IN ('admin','editor') |
| created_at | TEXT | |
| last_login_at | TEXT | NULL |

Không có user thường — site public không cần đăng nhập.

### sessions — phiên đăng nhập

| Cột | Kiểu | Ghi chú |
|---|---|---|
| token | TEXT | PK — 32 bytes random, hex |
| user_id | INTEGER | FK → users.id, CASCADE |
| expires_at | TEXT | NOT NULL — TTL 7 ngày |
| created_at | TEXT | |

Dọn dẹp: mọi request auth sweep `DELETE FROM sessions WHERE expires_at < datetime('now')`.

### match_events — audit log

| Cột | Kiểu |
|---|---|
| id INTEGER PK |
| match_id TEXT NULL (không FK — vẫn giữ sau khi trận bị xoá) |
| actor_user_id INTEGER NULL |
| action TEXT — 'create' / 'update' / 'delete' / 'bulk_att' |
| payload TEXT — JSON snapshot thay đổi |
| created_at TEXT |

## 2. Transaction khi thêm trận (lõi nghiệp vụ)

```
BEGIN
1. INSERT match
2. Với mỗi player: resolve tên (alias) → INSERT match_players
3. UPDATE players:
   - 2 đội: g+1
   - đội thắng: pts+3, w+1; đội thua: pts+1, l+1; hòa: pts+2, d+1
4. INSERT match_events (action='create', payload JSON)
COMMIT
```
Sửa trận: đọc trận cũ → hoàn tác (trừ) stats theo lineup cũ → áp dụng lineup/result mới trong cùng transaction.
Xoá trận: hoàn tác stats + DELETE (CASCADE xóa match_players).

## 3. Migration files

- `migrations/0001_init.sql` — schema (bảng + index, bảng `d1_migrations` do Wrangler tự quản).
- `migrations/0002_seed_data.sql` — sinh tự động bởi `scripts/import-legacy-data.mjs` từ `data/standings.js` + `data/matches.js`.

## 4. Quyết định đã chốt (theo approval Phase 1)

1. **Giữ mô hình stats tổng hợp** cập nhật transactionally — pts/att/pen là dữ liệu lịch sử gán tay, không suy ra lại được.
2. **Giữ `data/*.js` trong repo** làm fallback offline cho frontend.
3. Tên D1: `fc-an-sang-db`.
