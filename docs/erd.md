# ERD — FC ĂN SÁNG (D1 / SQLite)

```mermaid
erDiagram
    players {
        INTEGER id PK
        TEXT name "NOT NULL"
        TEXT slug "NOT NULL UNIQUE"
        TEXT status "Không đá / Đội 1 / Đội 2"
        INTEGER pts "điểm tổng hợp, DEFAULT 0"
        INTEGER g "trận, DEFAULT 0"
        INTEGER w "thắng, DEFAULT 0"
        INTEGER l "thua, DEFAULT 0"
        INTEGER d "hòa, DEFAULT 0"
        INTEGER att "chuyên cần, DEFAULT 0"
        INTEGER pen "phạt, DEFAULT 0"
        INTEGER is_guest "DEFAULT 0"
        TEXT created_at
        TEXT updated_at
    }

    matches {
        TEXT id PK "match-<timestamp> giữ từ hệ cũ"
        TEXT date "YYYY-MM-DD"
        TEXT result "D1_WIN | D2_WIN | DRAW"
        TEXT note "DEFAULT ''"
        TEXT created_at
        TEXT updated_at
    }

    match_players {
        INTEGER id PK
        TEXT match_id FK "ON DELETE CASCADE"
        INTEGER player_id FK "ON DELETE CASCADE"
        INTEGER team "1 | 2"
    }

    player_aliases {
        INTEGER id PK
        TEXT alias "NOT NULL UNIQUE — dạng đã chuẩn hoá"
        INTEGER player_id FK "ON DELETE CASCADE"
    }

    users {
        INTEGER id PK
        TEXT email "NOT NULL UNIQUE"
        TEXT password_hash "PBKDF2/bcrypt"
        TEXT role "admin | editor"
        TEXT created_at
        TEXT last_login_at
    }

    sessions {
        TEXT token PK
        INTEGER user_id FK "ON DELETE CASCADE"
        TEXT expires_at
        TEXT created_at
    }

    match_events {
        INTEGER id PK
        TEXT match_id "nullable — khoá khi xoá trận"
        INTEGER actor_user_id
        TEXT action "create | update | delete | bulk_att"
        TEXT payload "JSON"
        TEXT created_at
    }

    matches ||--o{ match_players : "có"
    players ||--o{ match_players : "tham gia"
    players ||--o{ player_aliases : "được gọi bằng"
    users ||--o{ sessions : "đăng nhập"
    users ||--o{ match_events : "thao tác"
```

## Ghi chú

- `rank` **không phải cột** — tính động bằng `ORDER BY pts DESC` (đã kiểm chứng: pts giảm dần monotonic trên 67 cầu thủ hiện tại).
- `match_players` giải quyết quan hệ many-to-many trận↔cầu thủ, cột `team` thay cho 2 bảng team.
- `player_aliases` lưu các biến thể tên đã chuẩn hoá ("hai tra da" → Hải Trà Đá) để admin nhập sai chính tả vẫn map đúng.
- `is_guest=1`: cầu thủ chỉ xuất hiện trong trận, không nằm BXH (hiện có ~13 người như vậy trong dữ liệu cũ).
