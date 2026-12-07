import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const startedAt = Date.now();
const SCALE_FILES = 120;
const SCALE_KB = 8 * 1024;

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DATA = join(ROOT, "data");
const MATCH_DIR = join(DATA, "matches");
const RESULT_DIR = join(DATA, "results");
const FIXTURE_DIR = join(DATA, "fixtures");

const LEAGUES = [
  { code: "PL", name: "英超" },
  { code: "PD", name: "西甲" },
  { code: "SA", name: "意甲" },
  { code: "BL1", name: "德甲" },
  { code: "FL1", name: "法甲" },
  { code: "CL", name: "欧冠" },
];

function beijingNow() {
  return new Date(Date.now() + 8 * 3600_000).toISOString().replace("Z", "+08:00");
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function listDates(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /^\d{4}-\d{2}-\d{2}\.json$/.test(name))
    .map((name) => name.replace(".json", ""))
    .sort();
}

function rate(hit, total) {
  return total === 0 ? 0 : Math.round((hit / total) * 1000) / 10;
}

const dates = listDates(MATCH_DIR);
const resultDates = listDates(RESULT_DIR);
const fixtureDates = listDates(FIXTURE_DIR).filter((date) => {
  try {
    const file = readJson(join(FIXTURE_DIR, `${date}.json`));
    return (file.matches?.length ?? 0) > 0;
  } catch {
    return false;
  }
});

if (dates.length === 0) {
  console.warn("警告：data/matches 下没有数据文件");
}

const index = {
  schemaVersion: 1,
  updatedAt: beijingNow(),
  latest: dates.at(-1) ?? "",
  earliest: dates[0] ?? "",
  dates,
  resultDates,
  fixtureDates,
  leagues: LEAGUES,
};

writeFileSync(join(DATA, "index.json"), `${JSON.stringify(index, null, 2)}\n`, "utf8");

const overall = {
  total: 0,
  outcomeHit: 0,
  outcomeRate: 0,
  scoreHit: 0,
  scoreRate: 0,
  marketTotal: 0,
  marketOutcomeHit: 0,
  marketOutcomeRate: 0,
};
const leagueStats = new Map(
  LEAGUES.map((league) => [
    league.code,
    {
      league: league.code,
      total: 0,
      outcomeHit: 0,
      outcomeRate: 0,
      scoreHit: 0,
      scoreRate: 0,
      marketTotal: 0,
      marketOutcomeHit: 0,
      marketOutcomeRate: 0,
    },
  ]),
);

function argmax(prob) {
  return prob.home >= prob.draw && prob.home >= prob.away
    ? "home"
    : prob.away >= prob.draw
      ? "away"
      : "draw";
}

// id 形如 PL-2026-12-05-MUN-COV，去掉日期段得到「联赛+队名」键，用于跨天比赛兜底匹配
function stripDate(id) {
  const parts = String(id).split("-");
  return [parts[0], ...parts.slice(4)].join("-");
}

// 全局预测索引：跨日期文件收集，先按 id 精确匹配，失败再按「联赛+队名」兜底
const matchById = new Map();
const matchByTeam = new Map();
for (const date of dates) {
  const day = readJson(join(MATCH_DIR, `${date}.json`));
  for (const match of day.matches) {
    matchById.set(match.id, match);
    matchByTeam.set(stripDate(match.id), match);
  }
}

for (const date of resultDates) {
  const resultFile = readJson(join(RESULT_DIR, `${date}.json`));
  for (const result of resultFile.results) {
    const match = matchById.get(result.id) || matchByTeam.get(stripDate(result.id));
    if (!match) continue;
    const prediction = match.prediction;
    const outcomeHit = prediction.pick === result.outcome ? 1 : 0;
    const scoreHit =
      prediction.score.home === result.homeGoals && prediction.score.away === result.awayGoals ? 1 : 0;
    const marketProb = match.market?.prob;
    const hasMarket =
      marketProb &&
      [marketProb.home, marketProb.draw, marketProb.away].every((value) => Number.isFinite(value));
    const marketHit = hasMarket && argmax(marketProb) === result.outcome ? 1 : 0;

    overall.total += 1;
    overall.outcomeHit += outcomeHit;
    overall.scoreHit += scoreHit;
    if (hasMarket) {
      overall.marketTotal += 1;
      overall.marketOutcomeHit += marketHit;
    }

    const league = leagueStats.get(match.league);
    if (league) {
      league.total += 1;
      league.outcomeHit += outcomeHit;
      league.scoreHit += scoreHit;
      if (hasMarket) {
        league.marketTotal += 1;
        league.marketOutcomeHit += marketHit;
      }
    }
  }
}

overall.outcomeRate = rate(overall.outcomeHit, overall.total);
overall.scoreRate = rate(overall.scoreHit, overall.total);
overall.marketOutcomeRate = rate(overall.marketOutcomeHit, overall.marketTotal);

const byLeague = [...leagueStats.values()].map((league) => ({
  ...league,
  outcomeRate: rate(league.outcomeHit, league.total),
  scoreRate: rate(league.scoreHit, league.total),
  marketOutcomeRate: rate(league.marketOutcomeHit, league.marketTotal),
}));

const stats = {
  schemaVersion: 1,
  updatedAt: beijingNow(),
  overall,
  byLeague,
};

writeFileSync(join(DATA, "stats.json"), `${JSON.stringify(stats, null, 2)}\n`, "utf8");

console.log(
  `✓ 生成索引：${dates.length} 个预测日期，${resultDates.length} 个赛果日期；命中统计 ${overall.total} 场`,
);

const sumBytes = (dir, list) =>
  list.reduce((sum, date) => sum + statSync(join(dir, `${date}.json`)).size, 0);
const matchBytes = sumBytes(MATCH_DIR, dates);
const resultBytes = sumBytes(RESULT_DIR, resultDates);
const totalKb = Math.round((matchBytes + resultBytes) / 1024);
console.log(
  `· 数据规模：预测 ${dates.length} 个文件 / ${Math.round(matchBytes / 1024)} KB，赛果 ${resultDates.length} 个 / ${Math.round(resultBytes / 1024)} KB，合计 ${totalKb} KB，耗时 ${Date.now() - startedAt} ms`,
);
if (dates.length > SCALE_FILES || totalKb > SCALE_KB) {
  console.warn(
    `⚠ 数据规模已达阈值（预测文件 > ${SCALE_FILES} 个或合计 > ${SCALE_KB} KB），按技术方案 12.4 评估是否启用按赛季分目录`,
  );
}
