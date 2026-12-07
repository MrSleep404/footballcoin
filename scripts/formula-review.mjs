import fs from "node:fs";
import path from "node:path";
import { argmax, brier, calibrate, computeLeagueAvg, outcomeOf, predict } from "./formula.mjs";

// 用法：node scripts/formula-review.mjs [--k=8] [--ha=1.07] [--temp=2]
const args = Object.fromEntries(
  process.argv.slice(2).map((item) => {
    const [key, value] = item.replace(/^--/, "").split("=");
    return [key, value];
  }),
);
const K = Number(args.k ?? 8);
const HA = Number(args.ha ?? 1.07);
const TEMP = Number(args.temp ?? 2);

const MATCH_DIR = "data/matches";
const RESULT_DIR = "data/results";
const OUT = "docs/formula-review.csv";

// 联赛均值
const standings = JSON.parse(fs.readFileSync("data/standings.json", "utf8"));
const leagueAvg = computeLeagueAvg(standings);

// id 形如 PL-2026-12-05-MUN-COV，去掉日期段得到「联赛+队名」键，用于跨天比赛兜底匹配
const stripDate = (id) => {
  const parts = String(id).split("-");
  return [parts[0], ...parts.slice(4)].join("-");
};

// 赛果
const resultMap = new Map();
const resultByTeam = new Map();
if (fs.existsSync(RESULT_DIR)) {
  for (const f of fs.readdirSync(RESULT_DIR).filter((x) => x.endsWith(".json"))) {
    const j = JSON.parse(fs.readFileSync(path.join(RESULT_DIR, f), "utf8"));
    for (const r of j.results || []) {
      resultMap.set(r.id, r);
      resultByTeam.set(stripDate(r.id), r);
    }
  }
}

// 同一比赛保留最新生成版本
const byId = new Map();
for (const f of fs.readdirSync(MATCH_DIR).filter((x) => x.endsWith(".json"))) {
  const j = JSON.parse(fs.readFileSync(path.join(MATCH_DIR, f), "utf8"));
  for (const m of j.matches || []) {
    const prev = byId.get(m.id);
    if (!prev || j.generatedAt > prev.generatedAt) byId.set(m.id, { match: m, generatedAt: j.generatedAt });
  }
}

const rows = [];
for (const { match: m, generatedAt } of byId.values()) {
  if (!m.stats || !m.prediction?.prob) continue;
  const raw = predict(m, leagueAvg, { k: K, ha: HA });
  if (!raw) continue;
  const f = { ...raw, ...calibrate(raw, TEMP) };
  const result = resultMap.get(m.id) || resultByTeam.get(stripDate(m.id));
  const actual = result ? outcomeOf(result) : "";
  const top = Math.max(f.home, f.draw, f.away);
  const margin = top - f.draw;
  const market = m.market?.prob || null;
  const marketDraw = market ? market.draw : null;
  // 平局专项策略：市场给出强平局信号时，才允许把首选改为平局
  const drawSignal =
    marketDraw != null && marketDraw >= 29 && f.draw >= 27
      ? "high"
      : marketDraw != null && marketDraw >= 27 && f.draw >= 27 && margin <= 10
        ? "watch"
        : "";
  const formulaPick = argmax(f);
  const strategyPick = drawSignal === "high" ? "draw" : formulaPick;
  rows.push({
    date: m.kickoff.slice(0, 10),
    league: m.league,
    home: m.home.name,
    away: m.away.name,
    formula: `${f.home}/${f.draw}/${f.away}`,
    model: `${m.prediction.prob.home}/${m.prediction.prob.draw}/${m.prediction.prob.away}`,
    market: m.market?.prob ? `${m.market.prob.home}/${m.market.prob.draw}/${m.market.prob.away}` : "",
    formulaPick,
    modelPick: argmax(m.prediction.prob),
    marketPick: m.market?.prob ? argmax(m.market.prob) : "",
    actualScore: result ? `${result.homeGoals}-${result.awayGoals}` : "",
    actual,
    formulaHit: result ? (formulaPick === actual ? 1 : 0) : "",
    modelHit: result ? (argmax(m.prediction.prob) === actual ? 1 : 0) : "",
    marketHit: result && m.market?.prob ? (argmax(m.market.prob) === actual ? 1 : 0) : "",
    formulaBrier: result ? brier(f, actual).toFixed(4) : "",
    modelBrier: result ? brier(m.prediction.prob, actual).toFixed(4) : "",
    marketBrier: result && m.market?.prob ? brier(m.market.prob, actual).toFixed(4) : "",
    lambda: `${f.lambdaH.toFixed(2)}/${f.lambdaA.toFixed(2)}`,
    drawSignal,
    strategyPick,
    strategyHit: result ? (strategyPick === actual ? 1 : 0) : "",
    generatedAt,
  });
}

rows.sort((a, b) => a.date.localeCompare(b.date) || a.league.localeCompare(b.league));

const header = [
  "date", "league", "home", "away",
  "formula_home_draw_away", "model_home_draw_away", "market_home_draw_away",
  "formula_pick", "model_pick", "market_pick",
  "actual_score", "actual_outcome",
  "formula_hit", "model_hit", "market_hit",
  "formula_brier", "model_brier", "market_brier",
  "lambda_home_away", "draw_signal", "formula_strategy_pick", "formula_strategy_hit",
  "generated_at",
];
const lines = [header.join(",")];
for (const r of rows) {
  lines.push([
    r.date, r.league, r.home, r.away,
    r.formula, r.model, r.market,
    r.formulaPick, r.modelPick, r.marketPick,
    r.actualScore, r.actual,
    r.formulaHit, r.modelHit, r.marketHit,
    r.formulaBrier, r.modelBrier, r.marketBrier,
    r.lambda, r.drawSignal, r.strategyPick, r.strategyHit,
    r.generatedAt,
  ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `\ufeff${lines.join("\n")}`, "utf8");

const finished = rows.filter((r) => r.actual);
console.log(`已写入 ${OUT}`);
console.log(`总场次 ${rows.length}，有赛果 ${finished.length}，参数 k=${K} ha=${HA}`);

if (finished.length) {
  const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const hit = (key) => ((finished.filter((r) => r[key] === 1).length / finished.length) * 100).toFixed(1);
  const b = (key) => avg(finished.filter((r) => r[key] !== "").map((r) => Number(r[key]))).toFixed(4);
  console.log(
    `命中率 公式 ${hit("formulaHit")}% 公式+平局策略 ${hit("strategyHit")}% 模型 ${hit("modelHit")}% 市场 ${hit("marketHit")}%`,
  );
  console.log(`Brier 公式 ${b("formulaBrier")} 模型 ${b("modelBrier")} 市场 ${b("marketBrier")}`);

  const triggered = finished.filter((r) => r.drawSignal === "high");
  const drawHits = triggered.filter((r) => r.actual === "draw").length;
  const lost = triggered.filter((r) => r.formulaHit === 1).length;
  console.log(
    `平局策略 触发 ${triggered.length} 场，平局命中 ${drawHits} 场，净变化 ${drawHits - lost >= 0 ? "+" : ""}${drawHits - lost}；预警 ${finished.filter((r) => r.drawSignal === "watch").length} 场`,
  );

  const buckets = [[50, 60], [60, 70], [70, 80], [80, 101]];
  for (const [lo, hi] of buckets) {
    const group = finished.filter((r) => {
      const p = Math.max(...r.formula.split("/").map(Number));
      return p >= lo && p < hi;
    });
    if (!group.length) continue;
    const rate = (group.filter((r) => r.formulaHit === 1).length / group.length) * 100;
    console.log(`公式最高概率 ${lo}-${hi - 1}%：${group.length} 场，实际命中 ${rate.toFixed(1)}%`);
  }
}
