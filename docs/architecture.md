# Kiến trúc Hiện tại & Kiến trúc Đích — FC ĂN SÁNG

> Tài liệu Phase 1 — phân tích hiện trạng, không thay đổi mã nguồn.

## 1. Tổng quan dự án

FC ĂN SÁNG là website thống kê nội bộ của một đội bóng đá phong trào ("Ăn Sáng Premier League 2026"): bảng xếp hạng cầu thủ, lịch sử trận đấu, trang cầu thủ, và một trang admin để nhập kết quả trận.

- **Repo**: https://github.com/thanhbv2/fc-an-sang
- **Deploy hiện tại**: GitHub Pages (https://thanhbv2.github.io/fc-an-sang/)
- **Ngôn ngữ**: tiếng Việt

## 2. Kiến trúc hiện tại

### 2.1. Frontend — 100% static, không framework

| File | Vai trò |
|---|---|
| `index.html` | Trang chính: BXH, chuỗi phong độ (streak), Cầu Thủ Của Tháng (POTM), tab Top of Month |
| `player.html` | Trang chi tiết cầu thủ (theo `?id=<slug>`), timeline lịch sử thi đấu |
| `matches.html` | Lịch sử trận đấu, nhóm theo ngày |
| `admin.html` | Trang admin: thêm trận, sửa cầu thủ, cộng điểm chuyên cần (att) hàng loạt |
| `data/standings.js` | Global `STANDINGS` — 67 cầu thủ, thống kê tổng hợp |
| `data/matches.js` | Global `MATCHES` — ~95–104 trận, mỗi trận 2 đội (danh sách tên cầu thủ) + kết quả |
| `images/` | `logo.jpg`, `team-banner.jpg` (static) |

Công nghệ: HTML tĩnh + **Tailwind CSS qua CDN** (`cdn.tailwindcss.com`) + Google Fonts (Anton, Hanken Grotesk) + Material Symbols + Google Analytics (G-B1XSVS2NHJ). Vanilla JS, render bằng innerHTML. Không build step, không package.json, không bundler.

`.github/workflows/` tồn tại nhưng **trống** — GitHub Pages đang chạy từ branch, không có CI.

### 2.2. Mô hình dữ liệu hiện tại (hardcode trong JS)

**STANDINGS** (67 bản ghi):
```
rank, name, pts (điểm), g (trận), w (thắng), l (thua), d (hòa),
att (điểm chuyên cần, "C"), pen (phạt, "P"), status ("Không đá" / "Đội 1" / "Đội 2")
```

**MATCHES** (~95 trận, thêm mới ở đầu mảng):
```
id ("match-<timestamp>"), date (YYYY-MM-DD),
team1: { players: [tên...] }, team2: { players: [tên...] },
result: "D1_WIN" | "D2_WIN" | "DRAW" (legacy: "home" | "away"),
note
```

**Quan trọng**: STANDINGS là dữ liệu *tổng hợp đã tính sẵn* (pts, w, l, d), KHÔNG phải kết quả tính từ MATCHES. `pts` được cộng thủ công khi thêm trận: thắng +3, hòa +2, thua +1, cộng thêm `att`, trừ `pen`. Frontend chỉ hiển thị.

Tên cầu thủ nối 2 dataset bằng **chuỗi tên thường (không ID)**, có hàm `norm()` để chuẩn hoá dấu. Có lỗi chính tả trong dữ liệu (vd "Kieen Y Tá" trong 1 trận).

### 2.3. Logic nghiệp vụ trong frontend

1. **BXH**: lọc theo tên, sắp xếp theo cột, hiển thị rank/pts/w/d/l/att/pen.
2. **Streak**: duyệt MATCHES (mới nhất trước), tính chuỗi thắng/thua liên tiếp ≥ 5 trận.
3. **Top of Month / POTM**: nhóm MATCHES theo tháng, tính W×3 + D×2 + L×1, top 10/1.
4. **Player page**: timeline W/L/D theo từng trận của cầu thủ, điều hướng prev/next.
5. **Matches page**: nhóm theo ngày, badge thắng/thua/hòa.

### 2.4. Admin hiện tại (admin.html)

- Form thêm trận: chọn ngày, click chọn cầu thủ vào Đội 1/Đội 2, chọn kết quả, ghi chú.
- Preview, "Copy Code" (sinh đoạn JS để paste tay vào `matches.js`).
- **`saveMatch()` đã gọi `fetch('api/save-match', ...)`** và form sửa cầu thủ gọi `fetch('/api/update-player', ...)` — tức trang đã được viết sẵn để gọi backend, nhưng **backend không tồn tại** (GitHub Pages chỉ static) → hiện tại luôn lỗi, workflow thực tế là "Copy Code" + sửa file tay.
- Sửa cầu thủ: đổi tên, pts, w, l, d, att, pen (g auto = w+l+d).
- Cộng att hàng loạt (checklist) — gọi `/api/update-player` từng người.

### 2.5. Vấn đề & rủi ro hiện tại

- Dữ liệu và logic nghiệp vụ nằm trong code frontend; cập nhật đòi hỏi push code.
- Admin "lưu" không hoạt động (không có server), admin.html **không có bất kỳ bảo vệ nào** — bất kỳ ai cũng mở được.
- Không có khái niệm user/đăng nhập.
- Tailwind CDN (production warning), nhưng giữ nguyên theo yêu cầu bảo toàn UI.
- Không có tests, không có package.json.

## 3. Kiến trúc đích (Cloudflare Free Tier)

```
┌────────────────────────────────────────────────────┐
│ Cloudflare Pages                                     │
│  ┌──────────────────────────┐  ┌─────────────────┐ │
│  │ Static assets (giữ nguyên)│  │ Pages Functions  │ │
│  │ index/player/matches/admin│  │ /functions/api/* │ │
│  │ data/ (fallback) images/ │  │  ├── auth        │ │
│  └──────────────────────────┘  │  ├── players     │ │
│                                │  ├── matches      │ │
│                                │  └── standings    │ │
│  ┌───────────────────────────────────────────────┐ │
│  │ D1 (SQLite)  ◄── Drizzle ORM, migrations      │ │
│  └───────────────────────────────────────────────┘ │
│  KV (session store) — tuỳ chọn, xem §5             │
└────────────────────────────────────────────────────┘
GitHub integration: push main → auto deploy
```

### 3.1. Frontend (bảo toàn)

- Giữ nguyên 4 trang HTML, CSS inline, Tailwind CDN, ảnh.
- Thay `<script src="data/standings.js">` + `data/matches.js` bằng **data loader** async gọi API, gán vào `window.STANDINGS` / `window.MATCHES` rồi chạy các script render hiện tại (đúng nguyên tắc "không rewrite"). Với API fail → fallback về file static cũ (chống downtime).
- API base: cùng origin `/api/...`, không cần CORS.

### 3.2. Backend — Pages Functions

- `functions/api/[[route]].ts` hoặc cấu trúc thư mục per-endpoint (khuyến nghị per-file cho rõ ràng).
- Middleware chain: JSON parse → validate (zod-lite / validator tự viết, không nặng dependency) → auth (cookie session) → handler → error envelope thống nhất.
- Toàn bộ query D1 qua **prepared statements**.

### 3.3. Database — D1

Entities thực sự của nghiệp vụ (KHÔNG products/orders/categories — đây là website đội bóng, không phải e-commerce):

- `players` (từ STANDINGS): name, slug, pts, g, w, l, d, att, pen, status, is_active
- `matches`: date, result, note
- `match_teams` / `match_players`: quan hệ trận–cầu thủ, phía đội nào
- `users` (admin): email, password_hash, role, session
- `sessions`: token, expiry (hoặc KV)
- `match_events` (audit log, tuỳ chọn)

Chi tiết đầy đủ ở `docs/database-design.md` (Phase 2).

### 3.4. Auth

- 1–2 admin thật sự dùng website → **cookie session + bcrypt/PBKDF2** (Web Crypto chỉ có PBKDF2; bcrypt qua `bcryptjs` chạy được trên worker). HttpOnly, Secure, SameSite=Lax. Rate limit login bằng D1 (đơn giản) hoặc Cloudflare WAF rule.
- Trang public (index/player/matches) **không** cần auth.

### 3.5. Không dùng R2

Không có nhu cầu upload ảnh trong nghiệp vụ hiện tại (avatar sinh từ ui-avatars.com, ảnh logo/banner tĩnh). Bỏ R2 khỏi phạm vi. Nếu sau này muốn upload ảnh cầu thủ → mở rộng Phase sau.

## 4. Sơ đồ luồng dữ liệu đích

```
index.html ──fetch /api/standings──► functions/api/standings.ts ──D1──► players
matches.html ─fetch /api/matches─► functions/api/matches.ts ──D1──► matches + match_players
admin.html ──fetch POST /api/matches (auth cookie)─► validate + transaction:
             insert match, insert match_players, cập nhật players (pts/w/l/d/g)
             ──► trả về standings mới, FE reload
```

## 5. Quyết định kỹ thuật

| Hạng mục | Quyết định | Lý do |
|---|---|---|
| Drizzle ORM | **Có** | Type-safe, sinh migration SQL, hỗ trợ D1 chính thức |
| R2 | Không | Không nhu cầu upload |
| KV | Chưa | Session lưu D1 bảng `sessions` đủ; KV chỉ nếu cần scale |
| Tailwind | Giữ CDN | Bảo toàn UI, không thêm build step |
| Frontend framework | Không | Yêu cầu không rewrite |
| Build | Không cần (static) | Pages deploy trực tiếp từ repo, Functions compile tự động |
