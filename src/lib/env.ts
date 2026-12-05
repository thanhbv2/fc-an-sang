export interface Env {
  DB: D1Database;
  SESSION_SECRET: string;
  ADMIN_INIT_TOKEN?: string;
  ENV?: string;
}
