// 抓取本赛季五大联赛 + 欧冠的全部已结束比赛，写入 data/season-results.json
// 供球队详情页按「联赛 / 欧冠」统计主客场战绩（不依赖本站已收录的比赛日）
// 用法：node scripts/fetch-season-results.mjs（令牌读 workflow.env 的 FD_TOKEN）

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TARGET = join(ROOT, "data", "season-results.json");
const ENV_FILE = join(ROOT, "workflow.env");
const BASE_URL = "https://api.football-data.org/v4";
const LEAGUES = ["PL", "PD", "SA", "BL1", "FL1", "CL"];
const REQUEST_GAP = 7000;

function loadEnv() {
  const env = { ...process.env };
  if (!existsSync(ENV_FILE)) return env;
  for (const line of readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

const env = loadEnv();
const TOKEN = env.FD_TOKEN;
if (!TOKEN) {
  console.error("✗ 缺少 FD_TOKEN（可在 workflow.env 中配置）");
  process.exit(1);
}

function seasonInfo(now = new Date()) {
  // 北京时间 7 月切换赛季
  const bj = new Date(now.getTime() + 8 * 3600_000);
  const startYear = bj.getUTCMonth() >= 6 ? bj.getUTCFullYear() : bj.getUTCFullYear() - 1;
  return {
    season: `${startYear}/${String(startYear + 1).slice(-2)}`,
    startDate: `${startYear}-08-01`,
    queryYear: startYear,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchMatches(code, seasonYear, attempt = 1) {
  const url = `${BASE_URL}/competitions/${code}/matches?season=${seasonYear}`;
  const response = await fetch(url, {
    headers: { "X-Auth-Token": TOKEN, Accept: "application/json" },
  });
  if (response.status === 429 && attempt <= 3) {
    console.warn(`↷ ${code} 触发限流，${attempt * 8}s 后重试`);
    await sleep(attempt * 8000);
    return fetchMatches(code, seasonYear, attempt + 1);
  }
  if (!response.ok) throw new Error(`${code} 请求失败：HTTP ${response.status}`);
  return response.json();
}

function beijingDate(utcDate) {
  const date = new Date(utcDate);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

function tlaOf(team) {
  const tla = String(team?.tla ?? "").trim().toUpperCase();
  if (tla) return tla;
  return String(team?.name ?? "")
    .replace(/[^a-zA-Z]/g, "")
    .slice(0, 3)
    .toUpperCase();
}

function scoreOf(score) {
  const regular = score?.regularTime;
  const full = score?.fullTime;
  const pick =
    regular && regular.home !== null && regular.away !== null ? regular : full;
  if (!pick || pick.home === null || pick.away === null) return "";
  return `${pick.home}-${pick.away}`;
}

function normalizeMatch(league, match) {
  const date = beijingDate(match.utcDate);
  const home = tlaOf(match.homeTeam);
  const away = tlaOf(match.awayTeam);
  if (!date || !home || !away) return null;
  return {
    id: `${league}-${date}-${home}-${away}`,
    date,
    league,
    home,
    away,
    score: scoreOf(match.score),
    stage: league === "CL" && match.stage === "FINAL" ? "FINAL" : null,
  };
}

function contentHashOf(matches) {
  return createHash("md5").update(JSON.stringify(matches), "utf8").digest("hex");
}

async function main() {
  const { season, startDate, queryYear } = seasonInfo();
  const matches = [];

  for (let i = 0; i < LEAGUES.length; i += 1) {
    if (i > 0) await sleep(REQUEST_GAP);
    const code = LEAGUES[i];
    const body = await fetchMatches(code, queryYear);
    const all = Array.isArray(body?.matches) ? body.matches : [];
    let finished = 0;
    for (const match of all) {
      if (match?.status !== "FINISHED") continue;
      const row = normalizeMatch(code, match);
      if (!row || !row.score) continue;
      matches.push(row);
      finished += 1;
    }
    console.log(`· ${code}：共 ${all.length} 场，已结束 ${finished} 场`);
  }

  if (matches.length < 500) {
    throw new Error(`解析结果异常：仅 ${matches.length} 场，保留旧文件`);
  }

  matches.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const payload = {
    schemaVersion: 1,
    season,
    startDate,
    updatedAt: new Date(Date.now() + 8 * 3600_000).toISOString().replace("Z", "+08:00"),
    contentHash: contentHashOf(matches),
    matches,
  };
  writeFileSync(TARGET, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`✓ 已写入 ${matches.length} 场已结束比赛，赛季 ${season}`);
}

main().catch((error) => {
  console.error(`✗ ${error.message}`);
  process.exit(1);
});
