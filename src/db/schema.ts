// Drizzle schema — FC ĂN SÁNG (D1 / SQLite)
// Phase 2. Cài drizzle-orm ở Phase 3; file này là nguồn sự thật cho `drizzle-kit generate`.
import { sqliteTable, text, integer, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const players = sqliteTable('players', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  status: text('status').notNull().default('Không đá'),
  pts: integer('pts').notNull().default(0),
  g: integer('g').notNull().default(0),
  w: integer('w').notNull().default(0),
  l: integer('l').notNull().default(0),
  d: integer('d').notNull().default(0),
  att: integer('att').notNull().default(0),
  pen: integer('pen').notNull().default(0),
  isGuest: integer('is_guest').notNull().default(0),
  createdAt: text('created_at').notNull().default("(datetime('now'))"),
  updatedAt: text('updated_at').notNull().default("(datetime('now'))"),
}, (t) => [
  uniqueIndex('uq_players_slug').on(t.slug),
  index('idx_players_pts').on(t.pts),
]);

export const matches = sqliteTable('matches', {
  id: text('id').primaryKey(),
  date: text('date').notNull(),
  result: text('result').notNull(), // D1_WIN | D2_WIN | DRAW
  note: text('note').notNull().default(''),
  createdAt: text('created_at').notNull().default("(datetime('now'))"),
  updatedAt: text('updated_at').notNull().default("(datetime('now'))"),
}, (t) => [
  index('idx_matches_date').on(t.date),
]);

export const matchPlayers = sqliteTable('match_players', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  playerId: integer('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  team: integer('team').notNull(), // 1 | 2
}, (t) => [
  uniqueIndex('uq_match_player').on(t.matchId, t.playerId),
  index('idx_mp_match').on(t.matchId),
  index('idx_mp_player').on(t.playerId),
]);

export const playerAliases = sqliteTable('player_aliases', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  alias: text('alias').notNull(), // normalized
  playerId: integer('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
}, (t) => [
  uniqueIndex('uq_alias').on(t.alias),
]);

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('admin'),
  createdAt: text('created_at').notNull().default("(datetime('now'))"),
  lastLoginAt: text('last_login_at'),
}, (t) => [
  uniqueIndex('uq_users_email').on(t.email),
]);

export const sessions = sqliteTable('sessions', {
  token: text('token').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull().default("(datetime('now'))"),
});

export const matchEvents = sqliteTable('match_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  matchId: text('match_id'),
  actorUserId: integer('actor_user_id'),
  action: text('action').notNull(), // create | update | delete | bulk_att
  payload: text('payload').notNull().default('{}'),
  createdAt: text('created_at').notNull().default("(datetime('now'))"),
});
