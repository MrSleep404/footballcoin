import { readdirSync, readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { argmax, brier, calibrate, computeLeagueAvg, predict } from "./formula.mjs";

const startedAt = Date.now();
const SCALE_FILES = 120;
const SCALE_KB = 8 * 1024;

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DATA = join(ROOT, "data");
const MATCH_DIR = join(DATA, "matches");
const RESULT_DIR = join(DATA, "results");
const FIXTURE_DIR = join(DATA, "fixtures");
const STANDINGS_HISTORY_DIR = join(DATA, "standings-history");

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
const standingsHistoryDates = listDates(STANDINGS_HISTORY_DIR);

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
  standingsHistoryDates,
  leagues: LEAGUES,
};

writeFileSync(join(DATA, "index.json"), `${JSON.stringify(index, null, 2)}\n`, "utf8");

// 联赛场均进球先验，供公式概率复算（口径与 formula-review.mjs 一致）
const standingsPath = join(DATA, "standings.json");
const leagueAvg = existsSync(standingsPath) ? computeLeagueAvg(readJson(standingsPath)) : new Map();

const overall = {
  total: 0,
  outcomeHit: 0,
  outcomeRate: 0,
  scoreHit: 0,
  scoreRate: 0,
  marketTotal: 0,
  marketOutcomeHit: 0,
  marketOutcomeRate: 0,
  formulaTotal: 0,
  formulaHit: 0,
  formulaRate: 0,
  formulaBrier: 0,
  modelBrier: 0,
  marketBrier: 0,
  formulaBrierSum: 0,
  modelBrierSum: 0,
  marketBrierSum: 0,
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
      formulaTotal: 0,
      formulaHit: 0,
      formulaRate: 0,
      formulaBrier: 0,
      modelBrier: 0,
      marketBrier: 0,
      formulaBrierSum: 0,
      modelBrierSum: 0,
      marketBrierSum: 0,
    },
  ]),
);

// id 形如 PL-2026-12-05-MUN-COV，去掉日期段得到「联赛+队名」键，用于跨天比赛兜底匹配
function stripDate(id) {
  const parts = String(id).split("-");
  return [parts[0], ...parts.slice(4)].join("-");
}

// 全局预测索引：跨日期文件收集，先按 id 精确匹配，失败再按「联赛+队名」兜底
const matchById = new Map();
const matchByTeam = new Map();
// 球队 -> 参赛日期，球队详情页据此只拉取相关日期的文件
const teamDates = new Map();
for (const date of dates) {
  const day = readJson(join(MATCH_DIR, `${date}.json`));
  for (const match of day.matches) {
    matchById.set(match.id, match);
    matchByTeam.set(stripDate(match.id), match);
    for (const name of [match.home.name, match.away.name]) {
      if (!teamDates.has(name)) teamDates.set(name, []);
      const list = teamDates.get(name);
      if (list.at(-1) !== date) list.push(date);
    }
  }
}

writeFileSync(
  join(DATA, "team-index.json"),
  `${JSON.stringify(
    { schemaVersion: 1, updatedAt: index.updatedAt, teams: Object.fromEntries(teamDates) },
    null,
    2,
  )}\n`,
  "utf8",
);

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

    // 公式概率：先泊松复算再温度校准，口径与 formula-review.mjs 一致
    const rawFormula = predict(match, leagueAvg);
    let formulaHit = 0;
    let formulaBrierVal = 0;
    let hasFormula = false;
    if (rawFormula) {
      const calibrated = calibrate(rawFormula);
      formulaHit = argmax(calibrated) === result.outcome ? 1 : 0;
      formulaBrierVal = brier(calibrated, result.outcome);
      hasFormula = true;
    }

    overall.total += 1;
    overall.outcomeHit += outcomeHit;
    overall.scoreHit += scoreHit;
    overall.modelBrierSum += brier(prediction.prob, result.outcome);
    if (hasMarket) {
      overall.marketTotal += 1;
      overall.marketOutcomeHit += marketHit;
      overall.marketBrierSum += brier(marketProb, result.outcome);
    }
    if (hasFormula) {
      overall.formulaTotal += 1;
      overall.formulaHit += formulaHit;
      overall.formulaBrierSum += formulaBrierVal;
    }

    const league = leagueStats.get(match.league);
    if (league) {
      league.total += 1;
      league.outcomeHit += outcomeHit;
      league.scoreHit += scoreHit;
      league.modelBrierSum += brier(prediction.prob, result.outcome);
      if (hasMarket) {
        league.marketTotal += 1;
        league.marketOutcomeHit += marketHit;
        league.marketBrierSum += brier(marketProb, result.outcome);
      }
      if (hasFormula) {
        league.formulaTotal += 1;
        league.formulaHit += formulaHit;
        league.formulaBrierSum += formulaBrierVal;
      }
    }
  }
}

const roundBrier = (value) => Math.round(value * 10000) / 10000;
function finalizeStats(obj) {
  obj.outcomeRate = rate(obj.outcomeHit, obj.total);
  obj.scoreRate = rate(obj.scoreHit, obj.total);
  obj.marketOutcomeRate = rate(obj.marketOutcomeHit, obj.marketTotal);
  obj.formulaRate = rate(obj.formulaHit, obj.formulaTotal);
  obj.formulaBrier = roundBrier(obj.formulaBrierSum / Math.max(obj.formulaTotal, 1));
  obj.modelBrier = roundBrier(obj.modelBrierSum / Math.max(obj.total, 1));
  obj.marketBrier = roundBrier(obj.marketBrierSum / Math.max(obj.marketTotal, 1));
  delete obj.formulaBrierSum;
  delete obj.modelBrierSum;
  delete obj.marketBrierSum;
  return obj;
}

finalizeStats(overall);
const byLeague = [...leagueStats.values()].map(finalizeStats);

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

// ---- 站点 SEO：robots.txt 与 sitemap.xml ----
// 站点地址优先取 SITE_URL，其次从 git remote 推导（GitHub Pages 约定）
function resolveSiteUrl() {
  const fromEnv = (process.env.SITE_URL ?? "").trim();
  if (fromEnv) return fromEnv.replace(/\/?$/, "/");
  try {
    const remote = execFileSync("git", ["remote", "get-url", "origin"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .trim()
      .replace(/\.git$/, "");
    const match = remote.match(/github\.com[:/]([^/]+)\/([^/]+)$/);
    if (!match) return "";
    const [, owner, repo] = match;
    const host = owner.toLowerCase();
    return repo === `${owner}.github.io`
      ? `https://${host}.github.io/`
      : `https://${host}.github.io/${repo}/`;
  } catch {
    return "";
  }
}

const siteUrl = resolveSiteUrl();
const PUBLIC_DIR = join(ROOT, "web", "public");
mkdirSync(PUBLIC_DIR, { recursive: true });

const sitemapRoutes = [
  { path: "", changefreq: "daily", priority: "1.0" },
  { path: "#/standings", changefreq: "daily", priority: "0.8" },
  { path: "#/results", changefreq: "daily", priority: "0.7" },
  { path: "#/stats", changefreq: "weekly", priority: "0.6" },
  { path: "#/about", changefreq: "monthly", priority: "0.3" },
];

if (existsSync(standingsPath)) {
  const standings = readJson(standingsPath);
  for (const league of standings.leagues ?? []) {
    for (const row of league.table ?? []) {
      sitemapRoutes.push({
        path: `#/team/${league.code}/${encodeURIComponent(row.name)}`,
        changefreq: "weekly",
        priority: "0.5",
      });
    }
  }
}

if (siteUrl) {
  const lastmod = index.updatedAt.slice(0, 10);
  const urls = sitemapRoutes
    .map(
      (route) =>
        `  <url>\n    <loc>${siteUrl}${route.path}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${route.changefreq}</changefreq>\n    <priority>${route.priority}</priority>\n  </url>`,
    )
    .join("\n");
  writeFileSync(
    join(PUBLIC_DIR, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    "utf8",
  );
}

writeFileSync(
  join(PUBLIC_DIR, "robots.txt"),
  `User-agent: *\nAllow: /\n${siteUrl ? `\nSitemap: ${siteUrl}sitemap.xml\n` : ""}`,
  "utf8",
);
console.log(
  siteUrl
    ? `✓ 生成 robots.txt 与 sitemap.xml：${sitemapRoutes.length} 条地址（${siteUrl}）`
    : "✓ 生成 robots.txt（未识别站点地址，跳过 sitemap）",
);
