// Import legacy data (data/standings.js + data/matches.js) → migrations/0002_seed_data.sql
// Chạy: node scripts/import-legacy-data.mjs
// Chỉ đọc dữ liệu cũ, không chạm database. Sinh SQL + báo cáo kiểm chứng.

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

function loadGlobal(file, varName) {
  let src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  // data/matches.js bắt đầu bằng ký tự '6' thừa — bỏ nếu có
  src = src.replace(/^\s*\d+\s*\/\//, '//');
  return new Function(`${src}; return ${varName};`)();
}

// Chuẩn hoá tên — đúng thuật toán norm() của frontend
function norm(n) {
  return n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd').replace(/\s+/g, ' ').trim();
}
// Slug — đúng thuật toán slug() của frontend
function slug(n) {
  return n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
function esc(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

const STANDINGS = loadGlobal('data/standings.js', 'STANDINGS');
const MATCHES = loadGlobal('data/matches.js', 'MATCHES');

// ── 1. Players ──────────────────────────────────────────────────────────
const players = []; // {id, name, slug, ..., aliases:Set}
const byNorm = new Map(); // norm -> player
const report = { slugCollisions: [], gMismatch: [], statMismatch: [], unresolved: [], guests: [], synthIds: [] };

let nextId = 1;
for (const p of STANDINGS) {
  const s = slug(p.name);
  if (players.some(x => x.slug === s)) report.slugCollisions.push(p.name);
  const rec = {
    id: nextId++, name: p.name, slug: s, status: p.status || 'Không đá',
    pts: p.pts ?? 0, g: p.g ?? 0, w: p.w ?? 0, l: p.l ?? 0, d: p.d ?? 0,
    att: p.att ?? 0, pen: p.pen ?? 0, isGuest: 0,
  };
  players.push(rec);
  byNorm.set(norm(p.name), rec);
}

// ── 2. Resolve tên trong matches ───────────────────────────────────────
function resolveName(raw) {
  const n = norm(raw);
  if (byNorm.has(n)) return byNorm.get(n);
  return null;
}

const guestNames = [];
for (const m of MATCHES) {
  for (const side of ['team1', 'team2']) {
    const list = (m[side] && m[side].players) || m.home || m.away || [];
    for (const raw of list) {
      if (resolveName(raw)) continue;
      const n = norm(raw);
      if (!guestNames.some(g => norm(g) === n)) guestNames.push(raw);
    }
  }
}

// Guest → player mới (is_guest=1, stats 0)
// Alias thủ công: biến thể tên trong matches KHÔNG khớp norm() với tên chuẩn
const manualAlias = {
  'kieen y ta': 'Kiên Y Tá', // lỗi chính tả trong match 2026-11-21
};
for (const raw of guestNames) {
  const key = norm(raw);
  const canonical = manualAlias[key];
  if (canonical) {
    // map về player có sẵn, không tạo guest
    const p = byNorm.get(norm(canonical));
    if (!p) throw new Error(`manualAlias trỏ tới tên không tồn tại: ${canonical}`);
    byNorm.set(key, p); // biến thể này resolve về p
    continue;
  }
  const rec = {
    id: nextId++, name: raw, slug: slug(raw), status: 'Không đá',
    pts: 0, g: 0, w: 0, l: 0, d: 0, att: 0, pen: 0, isGuest: 1,
  };
  players.push(rec);
  byNorm.set(key, rec);
  report.guests.push(raw);
}

// ── 3. Kiểm chứng chéo: w/l/d từ MATCHES so với STANDINGS ───────────────
const calc = {};
for (const m of MATCHES) {
  const t1 = (m.team1 && m.team1.players) || m.home || [];
  const t2 = (m.team2 && m.team2.players) || m.away || [];
  const r = m.result === 'home' ? 'D1_WIN' : m.result === 'away' ? 'D2_WIN' : m.result;
  for (const raw of t1) { const c = calc[raw] ??= { w: 0, l: 0, d: 0 }; if (r === 'D1_WIN') c.w++; else if (r === 'D2_WIN') c.l++; else c.d++; }
  for (const raw of t2) { const c = calc[raw] ??= { w: 0, l: 0, d: 0 }; if (r === 'D2_WIN') c.w++; else if (r === 'D1_WIN') c.l++; else c.d++; }
}
for (const p of players) {
  if (p.isGuest) continue;
  const c = calc[Object.keys(calc).find(k => norm(k) === norm(p.name))] || { w: 0, l: 0, d: 0 };
  if (c.w !== p.w || c.l !== p.l || c.d !== p.d) {
    report.statMismatch.push(`${p.name}: DB(w=${p.w},l=${p.l},d=${p.d}) vs calc(w=${c.w},l=${c.l},d=${c.d})`);
  }
}

// Chuẩn hoá bất biến g = w + l + d (hiệu chỉnh sai lệch lịch sử)
for (const p of players) {
  const sum = p.w + p.l + p.d;
  if (p.g !== sum) {
    report.gMismatch.push(`${p.name}: g=${p.g} → ${sum} (w+l+d)`);
    p.g = sum;
  }
}

// ── 4. Sinh SQL ─────────────────────────────────────────────────────────
const out = [];
out.push('-- 0002_seed_data.sql — SINH TỰ ĐỘNG bởi scripts/import-legacy-data.mjs');
out.push('-- Nguồn: data/standings.js + data/matches.js — ĐỪNG SỬA TAY.');
out.push(`-- Sinh lúc: ${new Date().toISOString()}`);
out.push('');
out.push('PRAGMA foreign_keys = ON;');
out.push('-- D1 execute --file chạy batch transactional ngầm, không dùng BEGIN/COMMIT');
out.push('');

out.push('-- Players');
for (const p of players) {
  out.push(`INSERT INTO players (id, name, slug, status, pts, g, w, l, d, att, pen, is_guest) VALUES (${p.id}, ${esc(p.name)}, ${esc(p.slug)}, ${esc(p.status)}, ${p.pts}, ${p.g}, ${p.w}, ${p.l}, ${p.d}, ${p.att}, ${p.pen}, ${p.isGuest});`);
}
out.push('');

out.push('-- Aliases (norm của tên chuẩn + biến thể gặp trong dữ liệu cũ)');
const aliasSet = new Map();
for (const p of players) aliasSet.set(norm(p.name), p);
for (const [alias, p] of aliasSet) {
  out.push(`INSERT INTO player_aliases (alias, player_id) VALUES (${esc(alias)}, ${p.id});`);
}
out.push('');

out.push('-- Matches + lineups');
// Bỏ qua trận có lineup 2 đội trùng nhau (lỗi copy-paste dữ liệu cũ)
const skippedCorrupt = [];
const usedIds = new Set();
for (const m of MATCHES) {
  const t1r = (m.team1 && m.team1.players) || m.home || [];
  const t2r = (m.team2 && m.team2.players) || m.away || [];
  const n1 = new Set(t1r.map(norm));
  if (t2r.some(p => n1.has(norm(p)))) {
    skippedCorrupt.push(`${m.date}: ${t2r.filter(p => n1.has(norm(p))).length} cầu thủ trùng cả 2 đội`);
    continue;
  }
  let id = m.id;
  if (!id) {
    // 9 trận tháng 7/2026 không có id trong dữ liệu cũ → sinh id deterministic từ date
    const ts = Math.floor(new Date(m.date + 'T12:00:00Z').getTime());
    id = 'match-' + ts;
    let bump = 0;
    while (usedIds.has(id)) { bump++; id = 'match-' + (ts - bump); }
    report.synthIds.push(`${m.date} → ${id}`);
  }
  if (usedIds.has(id)) throw new Error(`Trùng id sau khi sinh: ${id}`);
  usedIds.add(id);
  m.id = id;
  const r = m.result === 'home' ? 'D1_WIN' : m.result === 'away' ? 'D2_WIN' : m.result;
  const date = m.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad date in ${m.id}: ${date}`);
  out.push(`INSERT INTO matches (id, date, result, note) VALUES (${esc(m.id)}, ${esc(date)}, ${esc(r)}, ${esc(m.note || '')});`);
  const t1 = (m.team1 && m.team1.players) || m.home || [];
  const t2 = (m.team2 && m.team2.players) || m.away || [];
  for (const raw of t1) {
    const p = resolveName(raw) || byNorm.get(norm(raw));
    if (!p) { report.unresolved.push(`${m.id}: ${raw}`); continue; }
    out.push(`INSERT INTO match_players (match_id, player_id, team) VALUES (${esc(m.id)}, ${p.id}, 1);`);
  }
  for (const raw of t2) {
    const p = resolveName(raw) || byNorm.get(norm(raw));
    if (!p) { report.unresolved.push(`${m.id}: ${raw}`); continue; }
    out.push(`INSERT INTO match_players (match_id, player_id, team) VALUES (${esc(m.id)}, ${p.id}, 2);`);
  }
}
out.push('');

fs.writeFileSync(path.join(ROOT, 'migrations', '0002_seed_data.sql'), out.join('\n') + '\n');

// ── 5. Báo cáo ─────────────────────────────────────────────────────────
console.log(`Players: ${players.length} (${players.filter(p => p.isGuest).length} guests)`);
console.log(`Matches: ${MATCHES.length}`);
console.log(`Match_players rows: ${out.filter(l => l.startsWith('INSERT INTO match_players')).length}`);
console.log(`\n-- Slug collisions: ${report.slugCollisions.length ? report.slugCollisions.join(', ') : 'none'}`);
console.log(`-- g != w+l+d: ${report.gMismatch.length ? '\n   ' + report.gMismatch.join('\n   ') : 'none'}`);
console.log(`-- Guests created: ${report.guests.join(', ')}`);
console.log(`-- Unresolved names: ${report.unresolved.length}`);
console.log(`-- Synth ids (trận không có id): ${report.synthIds.length ? report.synthIds.join(', ') : 'none'}`);
console.log(`-- Corrupt matches SKIPPED (2 đội trùng lineup): ${skippedCorrupt.join(' | ') || 'none'}`);
console.log(`-- Stats mismatch (DB snapshot vs recompute from ${MATCHES.length} stored matches):`);
console.log(`   ${report.statMismatch.length} players differ — expected: file chỉ chứa ~vài tháng gần đây, snapshot standings là dữ liệu nhiều năm.`);
console.log(report.statMismatch.slice(0, 5).map(s => '   ' + s).join('\n'));
console.log('\nOK → migrations/0002_seed_data.sql');
