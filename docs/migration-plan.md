# Kế hoạch Migration — Static Site → Cloudflare Pages + Functions + D1

> Phase 1 output. Không file nào bị thay đổi trong phase này.

## Nguyên tắc xuyên suốt

1. **Không rewrite frontend** — các trang HTML hiện tại giữ nguyên cấu trúc, chỉ thay nguồn dữ liệu (script tag → fetch).
2. **Mọi thay đổi có rollback**: file `data/*.js` được giữ lại làm fallback offline.
3. Không chạy migration/seed lên D1 production khi chưa được phê duyệt.
4. Mỗi phase kết thúc: tổng kết, danh sách file, rủi ro, test, xin approval.

---

## Phase 1 — Phân tích (HOÀN TÀT)

Xem `docs/architecture.md`. Không sửa code.

## Phase 2 — Thiết kế database + migrations

1. `docs/database-design.md` — schema chi tiết, index, constraint.
2. `docs/erd.md` — ERD Mermaid.
3. `drizzle.config.ts`, schema Drizzle (`src/db/schema.ts`).
4. Migration SQL: `0001_init.sql` (players, matches, match_players, users, sessions).
5. `migrations/seed.sql` — import 67 players + ~95 matches hiện có (chuyển đổi từ `data/*.js` bằng script Node `scripts/import-legacy-data.mjs`, chạy local, output SQL — không đụng production).
6. Quy ước slug hoá tên (dùng đúng hàm `slug()` hiện có, đảm bảo URL `player.html?id=...` cũ không gãy).

**Cần quyết định ở Phase 2** (sẽ hỏi trước khi làm):
- `players.pts` v.v. là dữ liệu tổng hợp được cập nhật mỗi trận (giữ như hiện tại, tính = base + att − pen) hay tính lại hoàn toàn từ matches? → Khuyến nghị: **giữ mô hình hiện tại** (server update tổng hợp khi thêm trận, đúng logic admin đang định nghĩa), vì dữ liệu lịch sử không suy ra được đủ (att/pen gán tay).

## Phase 3 — Cấu hình Cloudflare + dev environment

Files tạo mới:
- `package.json` (wrangler, drizzle-kit, vitest, @cloudflare/workers-types)
- `wrangler.jsonc` — binding D1 tên `DB` (ID để placeholder `<CREATE_VIA_DASHBOARD>` — **không bịa ID**), env preview/production
- `functions/` skeleton + middleware dùng chung
- `.dev.vars.example` (SESSION_SECRET, ADMIN_INIT_TOKEN)
- `.gitignore` (node_modules, .wrangler, .dev.vars)
- `tsconfig.json`

Lệnh chuẩn bị:
```
npm i
npx wrangler login
npx wrangler d1 create fc-an-sang-db   # rồi điền database_id vào wrangler.jsonc
```
Local: `npx wrangler pages dev . --d1 DB=...` hoặc `wrangler pages dev` với file `.wrangler/` state.

## Phase 4 — Backend API + bảo mật

Endpoints (chỉ những gì nghiệp vụ cần):

```
Public:
GET  /api/standings            → danh sách players + rank tính theo pts
GET  /api/matches              → matches (mới trước), ?limit&before
GET  /api/matches/:id
GET  /api/players/:slug        → player + lịch sử trận (timeline)
GET  /api/players/:slug/months → thống kê theo tháng (Top of Month, POTM)

Admin (cookie session):
POST /api/auth/login | POST /api/auth/logout | GET /api/auth/me
POST /api/admin/matches            → thêm trận + transaction cập nhật players
PUT  /api/admin/matches/:id        → sửa kết quả/lineup (recalc)
DELETE /api/admin/matches/:id      → xoá + rollback stats
PUT  /api/admin/players/:id        → sửa thông tin/stats
POST /api/admin/players/bulk-att   → cộng att hàng loạt
POST /api/admin/players            → thêm cầu thủ
GET  /api/admin/summary            → số liệu dashboard
POST /api/admin/init               → tạo admin đầu tiên (chạy 1 lần, cần ADMIN_INIT_TOKEN, đóng sau khi có user)
```

Bảo mật: PBKDF2-SHA256 (Web Crypto) hoặc bcryptjs; HttpOnly + Secure + SameSite cookie; session 7 ngày; rate limit login (5 lần/phút/IP qua bảng D1 hoặc Turnstile); validate input (date hợp lệ, result enum, players tồn tại, mỗi cầu thủ chỉ 1 đội); error envelope `{ success:false, error }` khớp format admin.html đang dùng.

Khởi tạo admin an toàn: `POST /api/admin/init` yêu cầu header `X-Init-Token` lấy từ biến môi trường `ADMIN_INIT_TOKEN` (đặt qua `wrangler pages secret put`), token tự vô hiệu sau khi tạo user đầu tiên. **Không tạo sẵn admin/password công khai.**

## Phase 5 — Frontend integration

1. Tạo `js/data-loader.js`: fetch `/api/standings`, `/api/matches`, gán `window.STANDINGS`/`window.MATCHES` (giữ nguyên shape hiện tại, có `rank`, `team1.players`…), rồi dispatch event để chạy render scripts. Fallback: load `data/*.js` cũ nếu API lỗi.
2. Sửa 3 trang public: thay 2 script tag bằng loader + giữ script data làm `defer` fallback.
3. `admin.html`: sửa 2 URL fetch hiện có (`api/save-match` → `POST /api/admin/matches`; `/api/update-player` → `PUT /api/admin/players/:id`) + thêm màn hình login khớp thiết kế cam/nâu hiện tại; loading/error states.
4. Duyệt toàn bộ trang trên mobile + desktop, so sánh pixel với bản GitHub Pages.

## Phase 6 — Admin dashboard (nâng cấp, chỉ khi cần)

admin.html hiện có đã phủ >80% nhu cầu (thêm trận, sửa cầu thủ, bulk att). Chỉ bổ sung: login, danh sách trận để sửa/xoá, thống kê nhanh. Không thêm modules không có trong nghiệp vụ (orders, banners… không tồn tại).

## Phase 7 — Tests + kiểm chứng

- `vitest` + `@cloudflare/vitest-pool-workers` (D1 local thật):
  - Schema/migrations áp dụng sạch.
  - Import legacy data: 67 players, ~95 matches khớp 100%.
  - Auth: login đúng/sai, rate limit, cookie flags, /me.
  - CRUD match: transaction cộng điểm đúng (th3/2/1), recalc khi sửa, rollback khi xoá.
  - Validation: result sai enum, player không tồn tại, cầu thủ 2 đội.
- Kiểm thử frontend: deploy preview Pages, so sánh output BXH/Top-of-Month/POTM giữa bản cũ (GitHub Pages) và bản mới — số liệu phải trùng.

## Phase 8 — Production deployment

1. Tạo D1 production, điền binding, chạy migration + import seed (CHỈ SAU APPROVAL).
2. Connect repo `thanhbv2/fc-an-sang` → Pages, branch `main`, build: none, output: `/`.
3. Secrets production: `SESSION_SECRET`, `ADMIN_INIT_TOKEN`.
4. Chạy `/api/admin/init`, tạo admin, đổi/khoá token.
5. DNS custom domain (tuỳ chọn). Giữ GitHub Pages chạy song song vài ngày rồi mới chuyển.
6. `docs/deployment-guide.md`, `docs/security.md`, `docs/api-specification.md`, README.

---

## Rủi ro & mitigations

| Rủi ro | Mitigation |
|---|---|
| Sai lệch số liệu khi import (tên sai chính tả "Kieen Y Tá", format legacy `home/away`) | Script import có báo cáo mismatch; FE giữ hàm `norm()`; Phase 7 so sánh chéo |
| STANDINGS tổng hợp không suy ra được từ matches | Giữ model "server update khi thêm trận" như hiện tại |
| Free tier D1 giới hạn (5GB, 5M reads/day) — dư nhiều cho site này | Không cần hành động |
| Tailwind CDN deprecate | Giữ (yêu cầu bảo toàn UI); ghi chú lại, có thể self-host sau |
| Mất dữ liệu khi recalc khi sửa/xoá trận | Audit log + confirm dialog + chỉ admin |
| Breaking URL `player.html?id=slug` | Slug sinh từ cùng thuật toán hiện tại |

## Thứ tự thực hiện / chốt điểm

Phase 2 bắt đầu sau approval của bạn. Câu hỏi cần chốt trước Phase 2:
1. Đồng ý phương án "stats tổng hợp cập nhật transactionally" thay vì "tính toàn bộ từ matches"?
2. Có muốn giữ cả `data/*.js` làm fallback vĩnh viễn hay chỉ giai đoạn chuyển đổi?
3. Tên domain D1: `fc-an-sang-db`?
