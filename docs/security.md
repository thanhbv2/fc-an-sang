# Security — FC ĂN SÁNG

## Authentication
- **PBKDF2-SHA256, 100k vòng**, salt 16 byte random, format `pbkdf2$iter$salt$hash` (Web Crypto, chạy native trên Workers).
- **Session**: token 256-bit random, lưu bảng `sessions`, TTL 7 ngày, sweep khi hết hạn.
- **Cookie** `fc_session`: `HttpOnly; Secure; SameSite=Lax; Path=/`.
- **Rate limit login**: 5 thất bại / 60s / (IP + email), bảng `login_attempts`, dọn hàng cũ tự động.
- **Không có default admin.** Init 1 lần qua `POST /api/admin/init` + header `X-Init-Token` (secret Cloudflare `ADMIN_INIT_TOKEN`). Đã chạy — endpoint chết vĩnh viễn (users non-empty). Không password nào được commit.

## Authorization
- Mọi route `/api/admin/*` (trừ `/init`) check session qua `requireAdmin`, ngoài ra 401.
- Public read-only: standings/matches/players — không dữ liệu nhạy cảm.

## CSRF
- `SameSite=Lax` chặn cross-site POST.
- Mọi mutation yêu cầu `Content-Type: application/json` + body JSON (form cross-site không gửi được).
- Không dùng token trong URL/localStorage.

## Input validation & SQL
- Tất cả input qua validators (`requireString/requireInt/requireDate/requireEnum`), reject không decode.
- **Toàn bộ SQL dùng prepared statements + bind** — không có string concat.
- Bất biến dữ liệu: `g = w + l + d`; `pts = 3w + 2d + l + att − pen` (kiểm chứng trên 67/67 cầu thủ gốc); mọi mutation giữ bằng transaction batch (atomic).

## Secrets
- `SESSION_SECRET`, `ADMIN_INIT_TOKEN` là Cloudflare Worker secrets (`wrangler secret put`) — không nằm trong repo, không expose cho frontend.
- Lỗi trong quá trình phát triển: init token từng bị commit 1 commit (~10 phút) — đã gỡ khỏi repo, **admin đã được tạo + token đã rotate** ngay sau đó, endpoint init đã chết ⇒ rủi ro thực tế = 0. Bài học: không ghi secret ra file trong repo.

## Audit
- `match_events` ghi mọi thao tác admin (create/update/delete match, player update, bulk_att, admin_init) kèm payload + user.

## Attack surface còn lại (đã cân nhắc)
- Admin endpoint không có CSRF token riêng — chấp nhận được vì Lax + JSON-only (same-origin admin.html).
- Không có 2FA — 1-2 admin, mật khẩu ≥ 10 ký tự; có thể nâng cấp Turnstile nếu bị brute-force (hiện rate limit đã chặn).
- D1 không encrypt-at-rest tuỳ chọn — Cloudflare mặc định mã hoá.
