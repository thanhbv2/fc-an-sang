# FC ĂN SÁNG — Website + API

Site thống kê đội bóng đá phong trào "Ăn Sáng Premier League". Static frontend (giữ nguyên từ GitHub Pages) + backend Cloudflare Pages Functions + D1.

## Kiến trúc

- **Frontend**: HTML/CSS/JS tĩnh tại root repo (`index.html`, `player.html`, `matches.html`, `admin.html`).
- **Backend**: Cloudflare Pages Functions (`functions/api/**`), TypeScript, không framework.
- **Database**: Cloudflare D1 (SQLite), Drizzle schema tại `src/db/schema.ts`, migration tại `migrations/`.
- Docs chi tiết: `docs/architecture.md`, `docs/database-design.md`, `docs/erd.md`, `docs/migration-plan.md`.

## Setup local

```bash
npm install
npx wrangler login

# 1. Tạo D1 (chỉ lần đầu; sau đó điền database_id vào wrangler.jsonc)
npx wrangler d1 create fc-an-sang-db

# 2. Biến môi trường local
cp .dev.vars.example .dev.vars   # sửa giá trị

# 3. Áp dụng migration + seed vào D1 local (.wrangler state)
npx wrangler d1 migrations apply fc-an-sang-db --local

# 4. Chạy dev server (static + functions, http://localhost:8788)
npm run dev
```

Kiểm tra: `curl http://localhost:8788/api/health`

## Sinh lại seed từ dữ liệu legacy

```bash
node scripts/import-legacy-data.mjs   # → migrations/0002_seed_data.sql
```

## Lệnh D1

```bash
npx wrangler d1 migrations apply fc-an-sang-db --local    # local
npx wrangler d1 migrations apply fc-an-sang-db --remote   # PRODUCTION — cần approval
npx wrangler d1 execute fc-an-sang-db --local --command "SELECT COUNT(*) FROM players"
```

## Deploy

- Production: GitHub integration (push `main` → Cloudflare Pages auto deploy).
- Manual: `npm run deploy`.
- Secrets: `npx wrangler pages secret put SESSION_SECRET` / `ADMIN_INIT_TOKEN`.

## Test

```bash
npm test
```
