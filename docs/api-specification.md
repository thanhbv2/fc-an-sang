# API Specification — FC ĂN SÁNG

Base URL: `https://fc-an-sang.thanh-buivan1.workers.dev`

Mọi response JSON: `{ success: true, ... }` hoặc `{ success: false, error, code }`.

## Public

### GET /api/health
```json
{"success":true,"service":"fc-an-sang","db":"ok","players":81,"time":"..."}
```

### GET /api/standings
Danh sách 67 cầu thủ BXH, rank tính động. Shape khớp `STANDINGS` cũ (frontend thay thế được trực tiếp).
```json
{"success":true,"players":[{"rank":1,"name":"Nam Action","slug":"nam-action","pts":259,"g":130,"w":43,"l":48,"d":39,"att":8,"pen":4,"status":"Không đá"}, ...]}
```

### GET /api/matches[?limit=500]
Mới nhất trước. Shape khớp `MATCHES` cũ.
```json
{"success":true,"matches":[{"id":"match-...","date":"2026-12-05","team1":{"players":["..."]},"team2":{"players":["..."]},"result":"D2_WIN","note":""}]}
```

### GET /api/matches/:id — một trận.

### GET /api/players/:slug
```json
{"success":true,"player":{...},"matches":[{"id":"...","date":"...","result":"D2_WIN","myResult":"W"}]}
```
`myResult`: W/L/D — kết quả của chính cầu thủ đó trong trận.

## Auth

### POST /api/auth/login
`{"email":"...","password":"..."}` → Set-Cookie `fc_session` (HttpOnly, Secure, SameSite=Lax, 7 ngày). 5 thất bại/phút/IP+email → 429.
### POST /api/auth/logout — xoá session, clear cookie.
### GET /api/auth/me — user hiện tại hoặc 401.

### POST /api/admin/init (CHẾT — đã dùng)
Tạo admin đầu tiên, yêu cầu `X-Init-Token` = secret `ADMIN_INIT_TOKEN`. Sau khi có user, luôn 403/409.

## Admin (yêu cầu cookie session)

### POST /api/admin/matches
```json
{"date":"2026-12-05","result":"D1_WIN|D2_WIN|DRAW","team1":["Tên A"],"team2":["Tên B"],"note":""}
```
- Tên resolve qua alias (bỏ dấu); tên mới tự tạo guest player.
- Từ chối nếu cầu thủ trùng giữa/với 2 đội (422 OVERLAP).
- Transaction atomic: insert match + lineup + cộng stats (thắng +3pts/+1w, hòa +2/+1d, thua +1/+1l; g+1) + audit log.
- 201 `{"success":true,"match":{"id":"match-<ts>","date":...,"result":...}}`

### PUT /api/admin/matches/:id
Cùng payload — hoàn tác stats lineup cũ, áp dụng lineup mới, 1 transaction.

### DELETE /api/admin/matches/:id
Hoàn tác stats, CASCADE xoá lineup, audit log.

### POST /api/admin/players
`{"name":"...","status":"Không đá|Đội 1|Đội 2"}` → 201.

### PUT /api/admin/players/:id
Trường tuỳ ý: `name, status, pts, w, l, d, att, pen` (g = w+l+d tự tính; pts tự do — admin chịu trách nhiệm giữ bất biến `pts = 3w+2d+l+att−pen`).

### POST /api/admin/players/bulk-att
`{"names":["..."]}` → mỗi cầu thủ `att+1, pts+1` trong 1 batch.

### DELETE /api/admin/players/:id
Chỉ cho phép nếu cầu thủ chưa tham gia trận nào (409 HAS_MATCHES).

### GET /api/admin/summary
`{"players":67,"guests":14,"matches":103,"lastMatch":{...},"admins":1}`

## Mã lỗi

| code | status | ý nghĩa |
|---|---|---|
| VALIDATION | 422 | input sai định dạng |
| OVERLAP | 422 | cầu thủ trùng 2 đội |
| UNKNOWN_PLAYER | 422 | tên không resolve được (chế độ không auto-guest) |
| UNAUTHORIZED | 401 | chưa đăng nhập |
| BAD_CREDENTIALS | 401 | sai email/mật khẩu |
| RATE_LIMITED | 429 | vượt 5 login fail/phút |
| FORBIDDEN | 403 | init token sai |
| ALREADY_INITIALIZED | 409 | init đã chạy |
| NOT_FOUND | 404 | không tìm thấy |
| DUPLICATE | 409 | slug trùng |
| HAS_MATCHES | 409 | không xoá được player đã đá |
| INTERNAL | 500 | lỗi hệ thống (log ở wrangler tail) |
