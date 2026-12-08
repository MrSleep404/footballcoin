// 聚合本赛季全部已结束比赛的球队主客场战绩，写入 web/public/data/season-splits.json
// 主数据源：data/season-results.json（工作流每轮产出）
// 兜底：data/results/*.json（本站已收录的赛果），按 id 去重
// 用法：node scripts/build-season.mjs

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DATA = join(ROOT, "data");
const RESULT_DIR = join(DATA, "results");
const TARGET_DIR = join(ROOT, "web", "public", "data");
const TARGET = join(TARGET_DIR, "season-splits.json");

const LEAGUES = new Set(["PL", "PD", "SA", "BL1", "FL1", "CL"]);

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function emptyBucket() {
  return { w: 0, d: 0, l: 0, gf: 0, ga: 0 };
}

/** id 形如 PL-2026-12-05-MUN-COV，拆出联赛、日期与双方 tla */
function parseId(id) {
  const parts = String(id).split("-");
  if (parts.length < 6) return null;
  const [league, year, month, day, home, away] = parts;
  if (!LEAGUES.has(league)) return null;
  return { league, date: `${year}-${month}-${day}`, home, away };
}

function parseScore(score) {
  const match = String(score ?? "").match(/^(\d+)-(\d+)$/);
  if (!match) return null;
  return { homeGoals: Number(match[1]), awayGoals: Number(match[2]) };
}

const matches = new Map();

const seasonFile = join(DATA, "season-results.json");
let season = "";
let updatedAt = "";
let startDate = "";

if (existsSync(seasonFile)) {
  const file = readJson(seasonFile);
  season = file.season ?? "";
  updatedAt = file.updatedAt ?? "";
  startDate = file.startDate ?? "";
  for (const item of file.matches ?? []) {
    const score = parseScore(item.score);
    if (!item.id || !item.date || !item.home || !item.away || !score) continue;
    matches.set(item.id, {
      id: item.id,
      date: item.date,
      league: item.league,
      home: item.home,
      away: item.away,
      ...score,
      neutral: item.league === "CL" && item.stage === "FINAL",
    });
  }
}

// 兜底补齐本站已收录、但整季文件暂未覆盖的赛果
if (existsSync(RESULT_DIR)) {
  for (const name of readdirSync(RESULT_DIR)) {
    if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(name)) continue;
    let file;
    try {
      file = readJson(join(RESULT_DIR, name));
    } catch {
      continue;
    }
    for (const result of file.results ?? []) {
      if (matches.has(result.id)) continue;
      const parsed = parseId(result.id);
      if (!parsed) continue;
      if (!Number.isFinite(result.homeGoals) || !Number.isFinite(result.awayGoals)) continue;
      matches.set(result.id, {
        id: result.id,
        date: parsed.date,
        league: parsed.league,
        home: parsed.home,
        away: parsed.away,
        homeGoals: result.homeGoals,
        awayGoals: result.awayGoals,
        neutral: false,
      });
    }
  }
}

const leagues = {};
for (const match of matches.values()) {
  if (match.neutral) continue;
  const table = (leagues[match.league] ??= {});
  const homeRow = (table[match.home] ??= { home: emptyBucket(), away: emptyBucket() });
  const awayRow = (table[match.away] ??= { home: emptyBucket(), away: emptyBucket() });

  homeRow.home.gf += match.homeGoals;
  homeRow.home.ga += match.awayGoals;
  awayRow.away.gf += match.awayGoals;
  awayRow.away.ga += match.homeGoals;

  if (match.homeGoals > match.awayGoals) {
    homeRow.home.w += 1;
    awayRow.away.l += 1;
  } else if (match.homeGoals === match.awayGoals) {
    homeRow.home.d += 1;
    awayRow.away.d += 1;
  } else {
    homeRow.home.l += 1;
    awayRow.away.w += 1;
  }
}

const payload = {
  schemaVersion: 1,
  season,
  startDate,
  updatedAt: updatedAt || new Date().toISOString(),
  leagues,
};

mkdirSync(TARGET_DIR, { recursive: true });
writeFileSync(TARGET, `${JSON.stringify(payload)}\n`, "utf8");

const teams = Object.values(leagues).reduce((sum, table) => sum + Object.keys(table).length, 0);
console.log(`✓ 生成主客场分项：${matches.size} 场赛果，${teams} 条球队-联赛记录`);
