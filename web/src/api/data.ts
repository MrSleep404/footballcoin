import type {
  BracketFile,
  FixtureDayFile,
  FixtureMatch,
  IndexFile,
  LeagueCode,
  MatchDayFile,
  ResultFile,
  ScorersFile,
  SeasonFixturesFile,
  SeasonSplitsFile,
  StandingsFile,
  StandingsSnapshot,
  StandingsTrendFile,
  StatsFile,
  TeamIndexFile,
  UefaCoefficientsFile,
} from "../types";

const BASE = `${import.meta.env.BASE_URL}data`;

export class DataNotFoundError extends Error {
  constructor(path: string) {
    super(`数据不存在：${path}`);
    this.name = "DataNotFoundError";
  }
}

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE}${path}`, { cache: "no-store" });
  if (response.status === 404) throw new DataNotFoundError(path);
  if (!response.ok) throw new Error(`请求 ${path} 失败（HTTP ${response.status}）`);
  // 部署平台对缺失文件可能回退为 index.html，按不存在处理
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) throw new DataNotFoundError(path);
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error(`解析 ${path} 失败`);
  }
}

const dayCache = new Map<string, MatchDayFile>();

export function loadIndex(): Promise<IndexFile> {
  return fetchJson<IndexFile>("/index.json");
}

/** 球队 -> 参赛日期索引，缺失时返回 null，由调用方回退到全部日期 */
export async function loadTeamIndex(): Promise<TeamIndexFile | null> {
  try {
    const file = await fetchJson<TeamIndexFile>("/team-index.json");
    return file.teams ? file : null;
  } catch {
    return null;
  }
}

/** 加载本赛季全部已结束比赛的主客场分项，文件缺失时返回 null，由调用方回退到本站统计 */
let seasonSplitsPromise: Promise<SeasonSplitsFile | null> | null = null;

export function loadSeasonSplits(): Promise<SeasonSplitsFile | null> {
  if (!seasonSplitsPromise) {
    seasonSplitsPromise = fetchJson<SeasonSplitsFile>("/season-splits.json")
      .then((file) => (file.leagues ? file : null))
      .catch(() => null);
  }
  return seasonSplitsPromise;
}

/** 加载本赛季剩余赛程，文件缺失时返回 null，由调用方回退到本站 fixtures */
let seasonFixturesPromise: Promise<SeasonFixturesFile | null> | null = null;

export function loadSeasonFixtures(): Promise<SeasonFixturesFile | null> {
  if (!seasonFixturesPromise) {
    seasonFixturesPromise = fetchJson<SeasonFixturesFile>("/season-fixtures.json")
      .then((file) => (file.matches?.length ? file : null))
      .catch(() => null);
  }
  return seasonFixturesPromise;
}

export async function loadMatchDay(date: string): Promise<MatchDayFile> {
  const cached = dayCache.get(date);
  if (cached) return cached;
  const day = await fetchJson<MatchDayFile>(`/matches/${date}.json`);
  dayCache.set(date, day);
  return day;
}

export function loadStats(): Promise<StatsFile> {
  return fetchJson<StatsFile>("/stats.json");
}

const fixtureCache = new Map<string, FixtureDayFile>();

/** 加载指定日期的赛程（该日期尚未生成预测时使用） */
export async function loadFixtures(date: string): Promise<FixtureDayFile> {
  const cached = fixtureCache.get(date);
  if (cached) return cached;
  const day = await fetchJson<FixtureDayFile>(`/fixtures/${date}.json`);
  fixtureCache.set(date, day);
  return day;
}

export function loadStandings(): Promise<StandingsFile> {
  return fetchJson<StandingsFile>("/standings.json");
}

export function loadScorers(): Promise<ScorersFile> {
  return fetchJson<ScorersFile>("/scorers.json");
}

/** 加载积分榜历史快照（按日期升序），用于排名走势图 */
export async function loadStandingsHistory(): Promise<StandingsSnapshot[]> {
  const index = await loadIndex();
  const dates = index.standingsHistoryDates ?? [];
  const snapshots = await Promise.all(
    dates.map(async (date) => {
      try {
        return await fetchJson<StandingsSnapshot>(`/standings-history/${date}.json`);
      } catch {
        return null;
      }
    }),
  );
  return snapshots
    .filter((snapshot): snapshot is StandingsSnapshot => snapshot !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** 加载赛季逐轮走势（新方案），文件缺失时返回 null，由调用方回退到每日快照 */
export async function loadStandingsTrend(): Promise<StandingsTrendFile | null> {
  try {
    const file = await fetchJson<StandingsTrendFile>("/standings-season.json");
    return file.leagues?.length ? file : null;
  } catch {
    return null;
  }
}

/** 加载 UEFA 国家系数排名，文件缺失时返回 null */
export async function loadUefaCoefficients(): Promise<UefaCoefficientsFile | null> {
  try {
    const file = await fetchJson<UefaCoefficientsFile>("/uefa-coefficients.json");
    return file.countries?.length ? file : null;
  } catch {
    return null;
  }
}

/** 加载全部未来赛程（跨日期拍平），用于夺冠/降级模拟 */
export async function loadAllFixtures(): Promise<FixtureMatch[]> {
  const index = await loadIndex();
  const days = await Promise.all(index.fixtureDates.map((date) => loadFixtures(date)));
  return days.flatMap((day) => day.matches);
}

const bracketCache = new Map<string, BracketFile>();

/** 加载指定赛事的淘汰赛对阵图 */
export async function loadBracket(code: LeagueCode = "CL"): Promise<BracketFile> {
  const key = code.toLowerCase();
  const cached = bracketCache.get(key);
  if (cached) return cached;
  const file = await fetchJson<BracketFile>(`/bracket/${key}.json`);
  bracketCache.set(key, file);
  return file;
}

const resultCache = new Map<string, ResultFile>();

/** 加载指定日期的赛果 */
export async function loadResult(date: string): Promise<ResultFile> {
  const cached = resultCache.get(date);
  if (cached) return cached;
  const file = await fetchJson<ResultFile>(`/results/${date}.json`);
  resultCache.set(date, file);
  return file;
}

/** 拉取指定日期的预测，并在存在赛果时合并进 result 字段 */
export async function loadMatchDayWithResults(date: string, resultDates: string[]): Promise<MatchDayFile> {
  const day = await loadMatchDay(date);
  if (!resultDates.includes(date)) return day;

  try {
    const results = await fetchJson<ResultFile>(`/results/${date}.json`);
    const byId = new Map(results.results.map((item) => [item.id, item]));
    return {
      ...day,
      matches: day.matches.map((match) => {
        const result = byId.get(match.id);
        if (!result) return match;
        return {
          ...match,
          result: { homeGoals: result.homeGoals, awayGoals: result.awayGoals, status: result.status },
        };
      }),
    };
  } catch {
    return day;
  }
}
