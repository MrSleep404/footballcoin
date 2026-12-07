// 公式预测口径：与 scripts/formula-review.mjs、scripts/build-index.mjs 共用，避免命中率/Brier 口径漂移。
// 参数来源：docs/技术方案.md §15.4.6 与公式复盘约定（k=8、主场系数 ha=1.07、温度 T=2.0）。

export const K = 8;
export const HA = 1.07;
export const TEMP = 2.0;
const LAMBDA_MIN = 0.25;
const LAMBDA_MAX = 3;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// 泊松概率质量函数，k 上限 8（比分 0-8 覆盖绝大多数场景）
const FACTORIALS = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const pois = (lambda, k) => (Math.exp(-lambda) * lambda ** k) / FACTORIALS[k];

/**
 * 从 standings.json 计算各联赛场均进球（联赛均值先验）。
 * standings.leagues 为数组，逐项用 code 作 key。
 */
export function computeLeagueAvg(standings) {
  const map = new Map();
  for (const league of standings?.leagues ?? []) {
    let gf = 0;
    let played = 0;
    for (const row of league.table ?? []) {
      gf += row.goalsFor ?? 0;
      played += row.played ?? 0;
    }
    map.set(league.code, played ? gf / played : 1.35);
  }
  return map;
}

function parseStats(text) {
  const out = { recent: [] };
  if (!text) return out;
  let m = text.match(/样本 (\d+) 场）：场均进 ([\d.]+) \/ 失 ([\d.]+)/);
  if (m) out.total = { played: +m[1], gf: +m[2], ga: +m[3] };
  m = text.match(/主场 (\d+) 场：场均进 ([\d.]+) \/ 失 ([\d.]+)/);
  if (m) out.home = { played: +m[1], gf: +m[2], ga: +m[3] };
  m = text.match(/客场 (\d+) 场：场均进 ([\d.]+) \/ 失 ([\d.]+)/);
  if (m) out.away = { played: +m[1], gf: +m[2], ga: +m[3] };
  for (const r of text.matchAll(/(\d{4}-\d{2}-\d{2}) (主|客) (\d+)-(\d+) vs .+? ([WDL])/g)) {
    out.recent.push({ gf: +r[3], ga: +r[4] });
  }
  return out;
}

const recentNet = (s) =>
  s.recent.length ? s.recent.reduce((a, r) => a + r.gf - r.ga, 0) / s.recent.length : null;

function injuryFactor(injuries, side) {
  const list = (injuries && injuries[side]) || [];
  const out = list.filter((p) => (p.type || "").toLowerCase().includes("missing")).length;
  if (out === 0) return 1;
  if (out <= 2) return 0.97;
  if (out <= 4) return 0.94;
  return 0.9;
}

function weatherFactor(w) {
  if (!w) return 1;
  let f = 1;
  if ((w.precip ?? 0) > 60) f *= 0.95;
  if ((w.wind ?? 0) > 30) f *= 0.97;
  if ((w.temp ?? 10) < 0) f *= 0.98;
  return f;
}

function restFactor(text) {
  const m = String(text || "").match(/([\d.]+) 天(?:前|后)/);
  if (!m) return 1;
  const days = Math.abs(parseFloat(m[1]));
  if (days <= 2) return 0.92;
  if (days <= 3) return 0.95;
  return 1;
}

/**
 * 基于进失球统计 + 排名先验 + 主场系数，计算胜/平/负概率（未做温度校准）。
 * 返回 null 表示该场缺少必要的 stats 字段，无法复算公式概率。
 */
export function predict(match, leagueAvg, options = {}) {
  const k = options.k ?? K;
  const ha = options.ha ?? HA;
  const avg = leagueAvg?.get(match.league) || 1.35;
  const hs = parseStats(match.stats?.statsHomeOwn);
  const as = parseStats(match.stats?.statsAwayOwn);
  if (!hs.total || !as.total) return null;

  const useHome = hs.home && hs.home.played >= 3;
  const useAway = as.away && as.away.played >= 3;
  const shrink = (v, played) => (v * played + k * avg) / (played + k);

  const hAtt = shrink(useHome ? hs.home.gf : hs.total.gf, useHome ? hs.home.played : hs.total.played);
  const hDef = shrink(useHome ? hs.home.ga : hs.total.ga, useHome ? hs.home.played : hs.total.played);
  const aAtt = shrink(useAway ? as.away.gf : as.total.gf, useAway ? as.away.played : as.total.played);
  const aDef = shrink(useAway ? as.away.ga : as.total.ga, useAway ? as.away.played : as.total.played);

  const rnH = recentNet(hs);
  const rnA = recentNet(as);
  const netH = (hs.total.gf - hs.total.ga) / Math.max(hs.total.played, 1);
  const netA = (as.total.gf - as.total.ga) / Math.max(as.total.played, 1);
  const fFormH = rnH == null ? 1 : clamp(1 + (rnH - netH) * 0.03, 0.88, 1.12);
  const fFormA = rnA == null ? 1 : clamp(1 + (rnA - netA) * 0.03, 0.88, 1.12);

  const diff = (match.away.rank || 10) - (match.home.rank || 10);
  const fRankH = 1 + clamp(diff * 0.004, -0.1, 0.1);
  const fRankA = 1 - clamp(diff * 0.004, -0.1, 0.1);

  const played = match.h2h?.played || 0;
  const fH2H = played ? 1 + clamp(((match.h2h.homeWins || 0) / played - 0.5) * 0.1, -0.05, 0.05) : 1;

  const lambdaH = clamp(
    ((hAtt * aDef) / avg) *
      ha *
      fFormH *
      fRankH *
      fH2H *
      injuryFactor(match.injuries, "home") *
      weatherFactor(match.weather) *
      restFactor(match.stats?.statsHomeLoad),
    LAMBDA_MIN,
    LAMBDA_MAX,
  );
  const lambdaA = clamp(
    ((aAtt * hDef) / avg / ha) *
      fFormA *
      fRankA *
      (2 - fH2H) *
      injuryFactor(match.injuries, "away") *
      weatherFactor(match.weather) *
      restFactor(match.stats?.statsAwayLoad),
    LAMBDA_MIN,
    LAMBDA_MAX,
  );

  let pw = 0;
  let pd = 0;
  let pl = 0;
  for (let i = 0; i <= 8; i += 1) {
    for (let j = 0; j <= 8; j += 1) {
      const p = pois(lambdaH, i) * pois(lambdaA, j);
      if (i > j) pw += p;
      else if (i === j) pd += p;
      else pl += p;
    }
  }
  const sum = pw + pd + pl;
  return {
    home: Math.round((pw / sum) * 100),
    draw: Math.round((pd / sum) * 100),
    away: Math.round((pl / sum) * 100),
    lambdaH,
    lambdaA,
  };
}

/** 温度校准：T>1 会压低极端概率，修正公式的过度自信 */
export function calibrate(p, temp = TEMP) {
  if (!temp || temp === 1) return p;
  const q = ["home", "draw", "away"].map((k) => Math.pow(Math.max(p[k], 1e-6) / 100, 1 / temp));
  const sum = q[0] + q[1] + q[2];
  return {
    home: Math.round((q[0] / sum) * 100),
    draw: Math.round((q[1] / sum) * 100),
    away: Math.round((q[2] / sum) * 100),
  };
}

export const argmax = (p) =>
  p.home >= p.draw && p.home >= p.away ? "home" : p.away >= p.draw ? "away" : "draw";

/** 三项概率的 Brier 分数，取值 0（完美）~ 2（最差），越小越好 */
export function brier(p, actual) {
  return ["home", "draw", "away"].reduce(
    (sum, k) => sum + (p[k] / 100 - (actual === k ? 1 : 0)) ** 2,
    0,
  );
}

export const outcomeOf = (r) =>
  r.homeGoals > r.awayGoals ? "home" : r.homeGoals < r.awayGoals ? "away" : "draw";
