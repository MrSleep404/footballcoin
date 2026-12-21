import type { StandingsLeague } from "../types";

/** 模拟输入的赛程：兼容本站 fixtures（队名）与整季赛程（TLA） */
export interface SimFixtureSide {
  name?: string;
  tla?: string;
}

export interface SimFixtureInput {
  league: string;
  kickoff: string;
  home: SimFixtureSide | string;
  away: SimFixtureSide | string;
}

export interface SimZoneConfig {
  /** 欧冠 / 直接晋级名额（累积阈值） */
  ucl: number;
  /** 欧联 / 附加赛门槛名额（累积阈值） */
  uel: number;
  /** 欧协联名额（累积阈值） */
  uecl: number;
  /** 降级名额 */
  relegation: number;
}

export interface SimTeamRow {
  rank: number;
  name: string;
  crest?: string;
  /** 当前积分 */
  points: number;
  /** 模拟后平均最终积分 */
  expectedPoints: number;
  /** 平均最终排名 */
  expectedRank: number;
  /** 夺冠 / 榜首概率（%） */
  champion: number;
  /** 欧冠资格 / 直接晋级概率（%） */
  ucl: number;
  /** 欧联 / 附加赛门槛累积概率（%） */
  uel: number;
  /** 欧协联累积概率（%） */
  uecl: number;
  /** 降级概率（%） */
  relegation: number;
}

export interface SimOutcome {
  iterations: number;
  /** 模拟覆盖的未来比赛场次 */
  matchCount: number;
  teams: SimTeamRow[];
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

/**
 * 轻量夺冠/降级蒙特卡洛模拟。
 * 口径：仅基于「当前积分 + fixtures 里未来约 30 天赛程」有限推演，非完整赛季；
 * 每场胜负用「排名先验 + 主场系数」抽样（与预测兜底公式一致），积分相同按当前净胜球/进球排序。
 */
export function runSimulation(
  league: StandingsLeague,
  fixtures: SimFixtureInput[],
  config: SimZoneConfig,
  iterations = 2000,
): SimOutcome {
  const table = league.table;
  const total = table.length;
  if (total === 0) return { iterations, matchCount: 0, teams: [] };

  const byName = new Map(table.map((row) => [row.name, row]));
  const byTla = new Map(table.map((row) => [String(row.tla ?? "").toUpperCase(), row]));

  const resolveTeam = (side: SimFixtureSide | string | undefined) => {
    if (!side) return undefined;
    if (typeof side === "string") {
      return byTla.get(side.toUpperCase()) ?? byName.get(side);
    }
    if (side.name && byName.has(side.name)) return byName.get(side.name);
    const tla = String(side.tla ?? "").toUpperCase();
    return tla ? byTla.get(tla) : undefined;
  };

  // 解析剩余赛程，映射到积分榜下标；已开赛的比赛不再参与，避免重复计入
  const now = Date.now();
  const games: { home: number; away: number; homeRank: number; awayRank: number }[] = [];
  for (const fixture of fixtures) {
    if (fixture.league !== league.code) continue;
    if (Date.parse(fixture.kickoff) <= now) continue;
    const home = resolveTeam(fixture.home);
    const away = resolveTeam(fixture.away);
    if (!home || !away) continue;
    games.push({
      home: table.indexOf(home),
      away: table.indexOf(away),
      homeRank: home.rank,
      awayRank: away.rank,
    });
  }

  const startPoints = table.map((row) => row.points);
  const rankSum = new Array(total).fill(0);
  const pointsSum = new Array(total).fill(0);
  const champion = new Array(total).fill(0);
  const ucl = new Array(total).fill(0);
  const uel = new Array(total).fill(0);
  const uecl = new Array(total).fill(0);
  const relegation = new Array(total).fill(0);

  for (let it = 0; it < iterations; it += 1) {
    const simPoints = startPoints.slice();
    for (const game of games) {
      // 排名先验 + 主场系数（与预测兜底公式一致的胜平负概率）
      const homeProb = clamp(45 + (game.awayRank - game.homeRank) * 1.2, 15, 70);
      const drawProb = 27;
      const roll = Math.random() * 100;
      if (roll < homeProb) {
        simPoints[game.home] += 3;
      } else if (roll < homeProb + drawProb) {
        simPoints[game.home] += 1;
        simPoints[game.away] += 1;
      } else {
        simPoints[game.away] += 3;
      }
    }

    // 按积分降序，同分按当前净胜球、进球排序（模拟不更新净胜球，仅用当前值近似）
    const order = table
      .map((_, index) => index)
      .sort(
        (a, b) =>
          simPoints[b] - simPoints[a] ||
          table[b].goalDiff - table[a].goalDiff ||
          table[b].goalsFor - table[a].goalsFor,
      );

    for (let pos = 0; pos < total; pos += 1) {
      const team = order[pos];
      const rank = pos + 1;
      rankSum[team] += rank;
      pointsSum[team] += simPoints[team];
      if (rank === 1) champion[team] += 1;
      if (rank <= config.ucl) ucl[team] += 1;
      if (rank <= config.uel) uel[team] += 1;
      if (rank <= config.uecl) uecl[team] += 1;
      if (config.relegation > 0 && rank > total - config.relegation) relegation[team] += 1;
    }
  }

  const pct = (count: number) => Math.round((count / iterations) * 1000) / 10;
  const teams: SimTeamRow[] = table.map((row, index) => ({
    rank: row.rank,
    name: row.name,
    crest: row.crest,
    points: row.points,
    expectedPoints: Math.round((pointsSum[index] / iterations) * 10) / 10,
    expectedRank: Math.round((rankSum[index] / iterations) * 10) / 10,
    champion: pct(champion[index]),
    ucl: pct(ucl[index]),
    uel: pct(uel[index]),
    uecl: pct(uecl[index]),
    relegation: pct(relegation[index]),
  }));

  return { iterations, matchCount: games.length, teams };
}
