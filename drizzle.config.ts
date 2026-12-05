// Drizzle Kit config — FC ĂN SÁNG
// Lưu ý: schema hiện tại được duy trì bằng migration SQL tay trong migrations/
// (0001_init.sql). Nếu đổi schema: sửa src/db/schema.ts rồi chạy
//   npx drizzle-kit generate  → sinh SQL mới → review → npx wrangler d1 migrations apply
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './migrations',
});
