export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SESSION_SECRET: string;
  ADMIN_INIT_TOKEN?: string;
  ENV?: string;
}
