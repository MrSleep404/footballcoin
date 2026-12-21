export type LeagueCode = "PL" | "PD" | "SA" | "BL1" | "FL1" | "CL";
export type Outcome = "home" | "draw" | "away";
export type FormResult = "W" | "D" | "L";
export type MatchStatus = "scheduled" | "finished";

export interface TeamInfo {
  name: string;
  nameEn: string;
  crest?: string;
  rank: number;
  form: FormResult[];
  goalsFor?: number;
  goalsAgainst?: number;
}

export interface Prediction {
  prob: Record<Outcome, number>;
  score: { home: number; away: number };
  confidence: number;
  pick: Outcome;
  reasons: string[];
  factors: string[];
  risk: string;
}

export interface MatchResult {
  homeGoals: number;
  awayGoals: number;
  status: string;
}

export interface H2HItem {
  date: string;
  home: string;
  away: string;
  score: string;
}

export interface H2HInfo {
  played: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  last: H2HItem[];
}

export interface WeatherInfo {
  temp: number | null;
  precip: number | null;
  wind: number | null;
}

export interface InjuryItem {
  player: string;
  type: string;
  reason: string;
}

export interface InjuryInfo {
  date?: string;
  home: InjuryItem[];
  away: InjuryItem[];
}

export interface MarketInfo {
  bookmaker?: string;
  capturedAt?: string;
  prob: Record<Outcome, number>;
}

export interface NewsItem {
  title: string;
  summary: string;
  link: string;
  published: string;
  source: string;
}

export interface TieInfo {
  leg: number;
  total: number;
  firstLeg?: { home: number; away: number };
  aggregate?: { home: number; away: number };
}

/** 欧冠淘汰赛阶段 */
export type KnockoutStage = "PLAY_OFFS" | "LAST_16" | "QUARTER_FINALS" | "SEMI_FINALS" | "FINAL";

export interface Match {
  id: string;
  league: LeagueCode;
  leagueName: string;
  kickoff: string;
  status: MatchStatus;
  matchday?: number;
  venue?: string;
  stage?: KnockoutStage | null;
  neutral?: boolean | null;
  tie?: TieInfo;
  home: TeamInfo;
  away: TeamInfo;
  prediction: Prediction;
  degraded: boolean;
  result: MatchResult | null;
  h2h?: H2HInfo;
  weather?: WeatherInfo;
  injuries?: InjuryInfo;
  market?: MarketInfo;
  news?: NewsItem[];
}

/** 仅赛程、尚未生成预测的比赛 */
export interface FixtureMatch {
  id: string;
  league: LeagueCode;
  leagueName: string;
  kickoff: string;
  home: Pick<TeamInfo, "name" | "crest" | "rank">;
  away: Pick<TeamInfo, "name" | "crest" | "rank">;
  stage?: KnockoutStage | null;
}

export interface BracketTeam {
  id?: number | null;
  name: string;
  crest?: string;
}

export interface BracketLeg {
  index: number;
  kickoff: string;
  home: string;
  away: string;
  homeGoals: number | null;
  awayGoals: number | null;
  status: string;
}

export interface BracketTie {
  id: string;
  home: BracketTeam;
  away: BracketTeam;
  legs: BracketLeg[];
  aggregate: { home: number | null; away: number | null };
  winner: "home" | "away" | null;
  finished: boolean;
}

export interface BracketStage {
  code: KnockoutStage;
  name: string;
  ties: BracketTie[];
}

export interface BracketFile {
  schemaVersion: number;
  season: number;
  updatedAt: string;
  stages: BracketStage[];
}

export interface FixtureDayFile {
  schemaVersion: number;
  date: string;
  generatedAt: string;
  matchCount: number;
  matches: FixtureMatch[];
}

export interface MatchDayFile {
  schemaVersion: number;
  date: string;
  generatedAt: string;
  source: string;
  model: string;
  matchCount: number;
  degradedCount: number;
  matches: Match[];
}

export interface LeagueOption {
  code: LeagueCode;
  name: string;
}

export interface IndexFile {
  schemaVersion: number;
  updatedAt: string;
  latest: string;
  earliest: string;
  dates: string[];
  resultDates: string[];
  /** 仅有赛程、尚未生成预测的日期 */
  fixtureDates: string[];
  /** 已归档的积分榜历史快照日期（排名走势图用） */
  standingsHistoryDates?: string[];
  leagues: LeagueOption[];
}

/** 球队 -> 参赛日期索引，用于球队详情页按需加载比赛数据 */
export interface TeamIndexFile {
  schemaVersion: number;
  updatedAt: string;
  teams: Record<string, string[]>;
}

export interface ResultItem {
  id: string;
  league: LeagueCode;
  homeGoals: number;
  awayGoals: number;
  outcome: Outcome;
  status: string;
  updatedAt: string;
}

export interface ResultFile {
  schemaVersion: number;
  date: string;
  generatedAt: string;
  results: ResultItem[];
}

export interface StandingsRow {
  rank: number;
  name: string;
  tla: string;
  crest?: string;
  played: number;
  won: number;
  draw: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  form: FormResult[];
}

export interface StandingsLeague {
  code: LeagueCode;
  name: string;
  matchday?: number | null;
  table: StandingsRow[];
}

export interface StandingsFile {
  schemaVersion: number;
  updatedAt: string;
  leagues: StandingsLeague[];
}

export interface LeagueStats {
  league: LeagueCode;
  total: number;
  outcomeHit: number;
  outcomeRate: number;
  scoreHit: number;
  scoreRate: number;
  marketTotal?: number;
  marketOutcomeHit?: number;
  marketOutcomeRate?: number;
  /** 公式概率（泊松复算 + 温度校准）的样本数与命中率 */
  formulaTotal?: number;
  formulaHit?: number;
  formulaRate?: number;
  /** Brier 分数（0=完美 ~ 2=最差），越小越好 */
  formulaBrier?: number;
  modelBrier?: number;
  marketBrier?: number;
}

export interface StatsFile {
  schemaVersion: number;
  updatedAt: string;
  overall: Omit<LeagueStats, "league">;
  byLeague: LeagueStats[];
}

/** 射手/助攻榜单条记录 */
export interface ScorerItem {
  rank: number;
  player: string;
  team: string;
  teamTla?: string;
  crest?: string;
  goals: number;
  assists: number;
  played?: number;
}

export interface ScorerLeague {
  league: LeagueCode;
  name: string;
  scorers: ScorerItem[];
}

export interface ScorersFile {
  schemaVersion: number;
  updatedAt: string;
  leagues: ScorerLeague[];
}

/** 积分榜历史快照（排名走势图用，仅保留排名/队名/积分） */
export interface StandingsSnapshotRow {
  rank: number;
  name: string;
  points: number;
}

export interface StandingsSnapshotLeague {
  code: LeagueCode;
  table: StandingsSnapshotRow[];
}

export interface StandingsSnapshot {
  schemaVersion: number;
  date: string;
  leagues: StandingsSnapshotLeague[];
}

export interface StandingsTrendRound {
  round: number;
  /** 与 teams 下标一一对应；null 表示该队本轮尚未出场 */
  points: (number | null)[];
}

export interface StandingsTrendLeague {
  code: LeagueCode;
  name: string;
  /** 球队顺序按最后一轮排名排列 */
  teams: string[];
  rounds: StandingsTrendRound[];
}

export interface StandingsTrendFile {
  schemaVersion: number;
  season: number;
  updatedAt: string;
  source: string;
  leagues: StandingsTrendLeague[];
}

/** UEFA 国家系数排名（欧战积分） */
export interface UefaCoefficientCountry {
  rank: number;
  country: string;
  countryZh: string;
  iso2: string;
  /** 与 seasons 一一对应的近 5 季得分 */
  scores: number[];
  total: number;
  teams: number;
}

export interface UefaCoefficientsFile {
  schemaVersion: number;
  /** 例如 2026/27 */
  season: string;
  updatedAt: string;
  source: string;
  /** 例如 ["22/23", "23/24", "24/25", "25/26", "26/27"] */
  seasons: string[];
  countries: UefaCoefficientCountry[];
}

/** 球队在某一赛事、某一主客场身份的胜平负与进失球 */
export interface SeasonVenueRecord {
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
}

export interface SeasonTeamSplit {
  home: SeasonVenueRecord;
  away: SeasonVenueRecord;
}

/** 本赛季全部已结束比赛按「联赛 × 球队」聚合的主客场战绩 */
export interface SeasonSplitsFile {
  schemaVersion: number;
  season: string;
  startDate: string;
  updatedAt: string;
  leagues: Partial<Record<LeagueCode, Record<string, SeasonTeamSplit>>>;
}

/** 本赛季尚未开赛的比赛，用于积分榜的整季剩余赛程推演 */
export interface SeasonFixture {
  id: string;
  /** 开球时间（UTC ISO） */
  kickoff: string;
  /** 北京日期 */
  date: string;
  league: LeagueCode;
  home: string;
  away: string;
}

export interface SeasonFixturesFile {
  schemaVersion: number;
  season: string;
  startDate: string;
  updatedAt: string;
  matches: SeasonFixture[];
}

