<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { loadIndex, loadMatchDayWithResults, loadSeasonSplits, loadStandings, loadStandingsTrend, loadTeamIndex } from "../api/data";
import type { IndexFile, LeagueCode, Match, SeasonSplitsFile, SeasonVenueRecord, StandingsRow, StandingsTrendFile } from "../types";
import { LEAGUE_COLOR, LEAGUE_NAME, formatKickoff, outcomeFromScore } from "../utils/format";
import { setPageMeta } from "../utils/seo";
import FormDots from "../components/FormDots.vue";
import StateEmpty from "../components/StateEmpty.vue";
import StateError from "../components/StateError.vue";
import TeamCrest from "../components/TeamCrest.vue";

const route = useRoute();

const index = ref<IndexFile | null>(null);
const row = ref<StandingsRow | null>(null);
const league = ref<LeagueCode | null>(null);
const matches = ref<Match[]>([]);
const trend = ref<StandingsTrendFile | null>(null);
const seasonSplits = ref<SeasonSplitsFile | null>(null);
const loading = ref(true);
const error = ref("");

const teamName = computed(() => String(route.params.name ?? ""));

const backTo = computed(() =>
  league.value ? { name: "standings", query: { league: league.value } } : { name: "standings" },
);

async function init() {
  loading.value = true;
  error.value = "";
  finishedLimit.value = defaultPage();
  const name = teamName.value;
  if (!name) {
    loading.value = false;
    return;
  }
  try {
    const [idx, standings, seasonTrend, teamIndex, splits] = await Promise.all([
      loadIndex(),
      loadStandings(),
      loadStandingsTrend(),
      loadTeamIndex(),
      loadSeasonSplits(),
    ]);
    index.value = idx;
    trend.value = seasonTrend;
    seasonSplits.value = splits;

    // 定位球队所在的联赛与积分榜行
    let found: { row: StandingsRow; code: LeagueCode } | null = null;
    for (const lg of standings.leagues) {
      const r = lg.table.find((item) => item.name === name);
      if (r) {
        found = { row: r, code: lg.code };
        break;
      }
    }
    row.value = found?.row ?? null;
    league.value = found?.code ?? null;

    if (found && league.value && route.params.name === name) {
      setPageMeta(
        `${found.row.name} · ${LEAGUE_NAME[league.value]}赛程、排名与预测 | FootballCoin`,
        `${found.row.name} 本赛季 ${found.row.played} 场 ${found.row.won} 胜 ${found.row.draw} 平 ${found.row.lost} 负，积 ${found.row.points} 分排名第 ${found.row.rank}。查看赛程、胜平负概率与历史交锋记录。`,
      );
    }

    // 优先按球队索引只加载相关日期，索引缺失时回退到全部日期
    const resultDates = idx.resultDates ?? [];
    const dates = teamIndex?.teams[name] ?? idx.dates;
    const days = await Promise.all(
      dates.map((date) => loadMatchDayWithResults(date, resultDates).catch(() => null)),
    );
    const list: Match[] = [];
    for (const day of days) {
      if (!day) continue;
      for (const match of day.matches) {
        if (match.home.name === name || match.away.name === name) list.push(match);
      }
    }
    list.sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
    matches.value = list;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

function matchScore(match: Match): string {
  if (match.result) return `${match.result.homeGoals} : ${match.result.awayGoals}`;
  return `${match.prediction.score.home} : ${match.prediction.score.away}`;
}

function matchOutcomeHit(match: Match): boolean | null {
  if (!match.result) return null;
  const actual = outcomeFromScore(match.result.homeGoals, match.result.awayGoals);
  return actual === match.prediction.pick;
}

const upcoming = computed(() => matches.value.filter((match) => !match.result));

const nextMatch = computed(() => upcoming.value[0] ?? null);

/** 英文队名兼容性比较：数据源的队名可能是全称或简称 */
function looseName(a: string, b: string): boolean {
  const x = a.toLowerCase().replace(/[^a-z]/g, "");
  const y = b.toLowerCase().replace(/[^a-z]/g, "");
  return x.length > 2 && y.length > 2 && (x.includes(y) || y.includes(x));
}

interface H2HRow {
  key: string;
  date: string;
  opponent: string;
  venue: "主" | "客" | null;
  score: string;
  result: "W" | "D" | "L" | null;
}

/** 下一场对手的历史交锋，按本队视角整理 */
const h2hCard = computed(() => {
  const match = nextMatch.value;
  const info = match?.h2h;
  if (!match || !info || info.played <= 0) return null;

  const isHome = match.home.name === teamName.value;
  const teamEn = isHome ? match.home.nameEn : match.away.nameEn;
  const opponentName = isHome ? match.away.name : match.home.name;
  const opponentEn = isHome ? match.away.nameEn : match.home.nameEn;

  const rows: H2HRow[] = info.last.slice(0, 5).map((item, i) => {
    const [hg, ag] = item.score.split("-").map(Number);
    const asHome = looseName(item.home, teamEn) ? true : looseName(item.away, teamEn) ? false : null;
    const rawOpponent = asHome === null ? `${item.home} vs ${item.away}` : asHome ? item.away : item.home;
    let score = item.score;
    let result: "W" | "D" | "L" | null = null;
    if (asHome !== null) {
      const gf = asHome ? hg : ag;
      const ga = asHome ? ag : hg;
      if (Number.isFinite(gf) && Number.isFinite(ga)) {
        score = `${gf}-${ga}`;
        result = gf > ga ? "W" : gf === ga ? "D" : "L";
      }
    }
    return {
      key: `${item.date}-${i}`,
      date: item.date.slice(0, 10),
      // 数据源用的是英文队名，能对应上时换成中文，避免同队重复展示两种名字
      opponent:
        asHome !== null && looseName(asHome ? item.away : item.home, opponentEn)
          ? opponentName
          : rawOpponent,
      venue: asHome === null ? null : asHome ? "主" : "客",
      score,
      result,
    };
  });

  return {
    opponent: opponentName,
    played: info.played,
    wins: isHome ? info.homeWins : info.awayWins,
    draws: info.draws,
    losses: isHome ? info.awayWins : info.homeWins,
    rows,
  };
});

const finished = computed(() =>
  matches.value
    .filter((match) => match.result)
    .sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff)),
);

/** 已结束比赛：PC 默认 10 场、移动端默认 5 场，每次展开追加 10 场 */
const DESKTOP_PAGE = 10;
const MOBILE_PAGE = 5;
const PAGE_STEP = 10;
const desktopQuery = typeof window === "undefined" ? null : window.matchMedia("(min-width: 860px)");
const isDesktop = ref(desktopQuery?.matches ?? true);
const defaultPage = () => (isDesktop.value ? DESKTOP_PAGE : MOBILE_PAGE);
const finishedLimit = ref(defaultPage());
const visibleFinished = computed(() => finished.value.slice(0, finishedLimit.value));
const hasMoreFinished = computed(() => finished.value.length > finishedLimit.value);
const remainingFinished = computed(() => Math.max(finished.value.length - finishedLimit.value, 0));

function showMoreFinished() {
  finishedLimit.value += PAGE_STEP;
}

function syncPageSize() {
  isDesktop.value = desktopQuery?.matches ?? true;
  finishedLimit.value = defaultPage();
}

const groups = computed(() => [
  { key: "upcoming", title: "未赛", items: upcoming.value, total: upcoming.value.length },
  { key: "finished", title: "已结束", items: visibleFinished.value, total: finished.value.length },
]);

const seasonStats = computed(() => {
  const played = row.value?.played ?? 0;
  return {
    winRate: played ? Math.round((row.value!.won / played) * 100) : 0,
    avgFor: played ? (row.value!.goalsFor / played).toFixed(2) : "0.00",
    avgAgainst: played ? (row.value!.goalsAgainst / played).toFixed(2) : "0.00",
  };
});

/** 主客场战绩，仅按本站已完赛场次统计 */
const homeAway = computed(() => {
  const tally = () => ({ w: 0, d: 0, l: 0 });
  const home = tally();
  const away = tally();
  for (const match of finished.value) {
    if (!match.result) continue;
    const isHome = match.home.name === teamName.value;
    const bucket = isHome ? home : away;
    const gf = isHome ? match.result.homeGoals : match.result.awayGoals;
    const ga = isHome ? match.result.awayGoals : match.result.homeGoals;
    if (gf > ga) bucket.w += 1;
    else if (gf === ga) bucket.d += 1;
    else bucket.l += 1;
  }
  return { home, away, total: finished.value.length };
});

interface SplitRow {
  key: string;
  label: string;
  home: SeasonVenueRecord;
  away: SeasonVenueRecord;
}

function addRecords(items: SeasonVenueRecord[]): SeasonVenueRecord {
  return items.reduce(
    (sum, item) => ({
      w: sum.w + item.w,
      d: sum.d + item.d,
      l: sum.l + item.l,
      gf: sum.gf + item.gf,
      ga: sum.ga + item.ga,
    }),
    { w: 0, d: 0, l: 0, gf: 0, ga: 0 },
  );
}

/** 本赛季整季主客场：按所属联赛与欧冠分项，再给出合计 */
const splitRows = computed<SplitRow[]>(() => {
  const file = seasonSplits.value;
  const code = league.value;
  const tla = row.value?.tla;
  if (!file || !code || !tla) return [];

  const domestic = file.leagues[code]?.[tla];
  const europe = code === "CL" ? null : file.leagues.CL?.[tla];
  if (!domestic && !europe) return [];

  const rows: SplitRow[] = [];
  if (domestic) rows.push({ key: code, label: LEAGUE_NAME[code], ...domestic });
  if (europe) rows.push({ key: "CL", label: LEAGUE_NAME.CL, ...europe });
  if (rows.length > 1) {
    rows.push({
      key: "total",
      label: "合计",
      home: addRecords(rows.map((item) => item.home)),
      away: addRecords(rows.map((item) => item.away)),
    });
  }
  return rows;
});

const splitPlayed = computed(() =>
  splitRows.value
    .filter((item) => item.key !== "total")
    .reduce((sum, item) => sum + item.home.w + item.home.d + item.home.l + item.away.w + item.away.d + item.away.l, 0),
);

const predictionStats = computed(() => {
  const total = finished.value.length;
  const hits = finished.value.filter((match) => matchOutcomeHit(match)).length;
  const exact = finished.value.filter(
    (match) =>
      match.result &&
      match.prediction.score.home === match.result.homeGoals &&
      match.prediction.score.away === match.result.awayGoals,
  ).length;
  const confidence = matches.value.length
    ? Math.round(matches.value.reduce((sum, match) => sum + match.prediction.confidence, 0) / matches.value.length)
    : 0;
  return { total, hits, exact, confidence, rate: total ? Math.round((hits / total) * 100) : 0 };
});

interface RankPoint {
  round: number;
  rank: number | null;
}

/** 该队逐轮名次，末轮用实时积分榜名次校准 */
const rankHistory = computed<RankPoint[]>(() => {
  const code = league.value;
  if (!trend.value || !code) return [];
  const leagueTrend = trend.value.leagues.find((item) => item.code === code);
  if (!leagueTrend) return [];
  const index = leagueTrend.teams.indexOf(teamName.value);
  if (index < 0) return [];

  const rounds: RankPoint[] = leagueTrend.rounds.map((round) => {
    const entries = leagueTrend.teams
      .map((_, i) => ({ i, points: round.points[i] }))
      .filter((item) => item.points !== null);
    entries.sort((a, b) => (b.points as number) - (a.points as number) || a.i - b.i);
    const rank = entries.findIndex((item) => item.i === index) + 1;
    return { round: round.round, rank: rank > 0 ? rank : null };
  });

  const last = rounds.length - 1;
  if (last >= 0 && row.value) rounds[last] = { ...rounds[last], rank: row.value.rank };
  return rounds;
});

const spark = computed(() => {
  const points = rankHistory.value.filter(
    (item): item is { round: number; rank: number } => item.rank !== null,
  );
  if (points.length < 2) return null;

  const width = 260;
  const height = 88;
  const padTop = 8;
  const padBottom = 16;
  const padLeft = 2;
  const labelWidth = 30;
  const plotRight = width - labelWidth;
  const plotBottom = height - padBottom;

  const ranks = points.map((item) => item.rank);
  const best = Math.min(...ranks);
  const worst = Math.max(...ranks);
  // 纵轴只框住该队自身的名次区间，中游球队的波动也能占满高度
  const top = Math.max(1, best - 1);
  const bottom = Math.max(top + 1, worst + 1);

  const x = (i: number) => padLeft + (i * (plotRight - padLeft)) / (points.length - 1);
  const y = (rank: number) => padTop + ((rank - top) / (bottom - top)) * (plotBottom - padTop);
  const coords = points.map((item, i) => ({ ...item, cx: x(i), cy: y(item.rank) }));
  const line = coords
    .map((item, i) => `${i === 0 ? "M" : "L"}${item.cx.toFixed(1)},${item.cy.toFixed(1)}`)
    .join(" ");
  const area =
    `${line} L${coords[coords.length - 1].cx.toFixed(1)},${plotBottom} ` +
    `L${coords[0].cx.toFixed(1)},${plotBottom} Z`;

  // 三条横向参考线：最佳、区间中点、最差
  const tickRanks = [...new Set([top, Math.round((top + bottom) / 2), bottom])].sort((a, b) => a - b);
  const ticks = tickRanks.map((rank) => ({ rank, y: Number(y(rank).toFixed(1)) }));

  const first = coords[0];
  const last = coords[coords.length - 1];
  // 与上一轮名次对比（名次数字变小代表上升）
  const prev = coords[coords.length - 2];
  const diff = prev.rank - last.rank;
  return {
    width,
    height,
    line,
    area,
    first,
    last,
    best,
    ticks,
    labelX: width - 2,
    plotLeft: padLeft,
    plotRight,
    rounds: coords.length,
    deltaText: diff > 0 ? `较上轮 ↑${diff} 位` : diff < 0 ? `较上轮 ↓${-diff} 位` : "与上轮持平",
    deltaClass: diff > 0 ? "up" : diff < 0 ? "down" : "flat",
  };
});

const trendLink = computed(() =>
  league.value
    ? { name: "standings", query: { league: league.value, view: "trend" } }
    : { name: "standings" },
);

const recent = computed(() => finished.value.slice(0, 5));

function resultOf(match: Match): "W" | "D" | "L" | null {
  if (!match.result) return null;
  const isHome = match.home.name === teamName.value;
  const gf = isHome ? match.result.homeGoals : match.result.awayGoals;
  const ga = isHome ? match.result.awayGoals : match.result.homeGoals;
  return gf > ga ? "W" : gf === ga ? "D" : "L";
}

function resultClass(match: Match): string {
  return resultOf(match)?.toLowerCase() ?? "";
}

function opponentOf(match: Match): { name: string; crest?: string } {
  return match.home.name === teamName.value ? match.away : match.home;
}

onMounted(() => {
  desktopQuery?.addEventListener("change", syncPageSize);
  void init();
});
onBeforeUnmount(() => desktopQuery?.removeEventListener("change", syncPageSize));
watch(() => route.params.name, () => void init());
</script>

<template>
  <div class="team">
    <div class="back">
      <RouterLink :to="backTo">
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
          <path d="M13 8H4M8.5 3.5L4 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        返回积分榜
      </RouterLink>
    </div>

    <StateError v-if="error" :message="error" @retry="init" />

    <div v-else-if="loading" class="card loading">
      <div class="skeleton" style="width: 46%; height: 16px"></div>
      <div class="skeleton" style="width: 100%; height: 220px; margin-top: 16px"></div>
    </div>

    <StateEmpty
      v-else-if="!row"
      title="未找到该球队"
      description="球队可能尚未进入积分榜，或名称不一致。"
    />

    <template v-else>
      <header class="head" :style="{ '--league': league ? LEAGUE_COLOR[league] : 'var(--brand)' }">
        <div class="crest-wrap">
          <TeamCrest :name="row.name" :crest="row.crest" :size="54" />
        </div>
        <div class="meta">
          <div class="title-row">
            <h1>{{ row.name }}</h1>
            <span v-if="league" class="league-chip">
              <i aria-hidden="true"></i>
              {{ LEAGUE_NAME[league] }}
            </span>
          </div>
          <p class="summary">
            第 {{ row.rank }} 名 · {{ row.played }} 场 {{ row.won }} 胜 {{ row.draw }} 平 {{ row.lost }} 负 ·
            进 {{ row.goalsFor }} / 失 {{ row.goalsAgainst }}（{{ row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff }}）·
            {{ row.points }} 分
          </p>
          <FormDots class="form" :form="row.form" label="近况" />
        </div>
      </header>

      <div class="body-grid">
        <section class="card schedule">
          <h2>赛程与预测</h2>
          <StateEmpty
            v-if="matches.length === 0"
            title="暂无该队的预测比赛"
            description="该队暂无已生成的预测数据。"
          />
          <template v-else>
            <template v-for="group in groups" :key="group.key">
              <p class="group-title">{{ group.title }} · {{ group.total }}</p>
              <p v-if="group.total === 0" class="none">暂无{{ group.title }}比赛</p>
              <ul v-else class="list">
                <li v-for="match in group.items" :key="match.id" class="item">
                  <div class="row">
                    <span class="date numeric">{{ formatKickoff(match.kickoff) }}</span>
                    <span class="badge" :class="match.home.name === row!.name ? 'home' : 'away'">
                      {{ match.home.name === row!.name ? "主" : "客" }}
                    </span>
                    <span class="opponent">
                      <TeamCrest
                        :name="match.home.name === row!.name ? match.away.name : match.home.name"
                        :crest="match.home.name === row!.name ? match.away.crest : match.home.crest"
                        :size="20"
                      />
                      <span class="opp-name">{{ match.home.name === row!.name ? match.away.name : match.home.name }}</span>
                    </span>
                    <span class="score-label">{{ match.result ? "实际" : "预测" }}</span>
                    <span class="score numeric">{{ matchScore(match) }}</span>
                    <span v-if="match.result" class="tag" :class="matchOutcomeHit(match) ? 'ok' : 'miss'">
                      {{ matchOutcomeHit(match) ? "命中" : "未中" }}
                    </span>
                  </div>
                  <div class="sub-row">
                    <span
                      class="prob"
                      :title="`主胜 ${match.prediction.prob.home}% · 平 ${match.prediction.prob.draw}% · 客胜 ${match.prediction.prob.away}%`"
                    >
                      <i class="h" :style="{ width: `${match.prediction.prob.home}%` }"></i>
                      <i class="d" :style="{ width: `${match.prediction.prob.draw}%` }"></i>
                      <i class="a" :style="{ width: `${match.prediction.prob.away}%` }"></i>
                    </span>
                    <span class="prob-text numeric">
                      主 {{ match.prediction.prob.home }}% · 平 {{ match.prediction.prob.draw }}% · 客
                      {{ match.prediction.prob.away }}%
                    </span>
                    <span v-if="match.result" class="pred-score numeric">
                      赛前预测 {{ match.prediction.score.home }}:{{ match.prediction.score.away }}
                    </span>
                  </div>
                </li>
              </ul>
              <button
                v-if="group.key === 'finished' && hasMoreFinished"
                type="button"
                class="more"
                @click="showMoreFinished"
              >
                展开更多（还有 {{ remainingFinished }} 场）
              </button>
            </template>
          </template>
        </section>

        <aside class="side">
          <section v-if="h2hCard" class="card stat-card">
            <h2>与 {{ h2hCard.opponent }} 的交锋记录</h2>
            <p class="h2h-summary numeric">
              近 {{ h2hCard.played }} 次 · {{ h2hCard.wins }} 胜 {{ h2hCard.draws }} 平
              {{ h2hCard.losses }} 负
            </p>
            <ul class="recent recent-h2h">
              <li v-for="row in h2hCard.rows" :key="row.key">
                <span class="recent-date numeric">{{ row.date }}</span>
                <span v-if="row.venue" class="h2h-venue">{{ row.venue }}</span>
                <span class="recent-opp">{{ row.opponent }}</span>
                <span class="recent-score numeric">{{ row.score }}</span>
                <span v-if="row.result" class="recent-result" :class="row.result.toLowerCase()">
                  {{ row.result }}
                </span>
              </li>
            </ul>
            <p class="note">比分按本队进球-失球排列</p>
          </section>

          <section v-if="spark" class="card stat-card">
            <div class="spark-head">
              <h2>赛季排名走势</h2>
              <RouterLink class="spark-link" :to="trendLink">查看走势 →</RouterLink>
            </div>
            <svg
              class="spark"
              :viewBox="`0 0 ${spark.width} ${spark.height}`"
              role="img"
              :aria-label="`赛季排名走势：近 ${spark.rounds} 轮，当前第 ${row.rank} 名，最佳第 ${spark.best} 名`"
            >
              <line
                v-for="tick in spark.ticks"
                :key="`line-${tick.rank}`"
                class="spark-grid-line"
                :x1="spark.plotLeft"
                :x2="spark.plotRight"
                :y1="tick.y"
                :y2="tick.y"
              />
              <path :d="spark.area" class="spark-area" />
              <path :d="spark.line" class="spark-line" />
              <circle :cx="spark.first.cx" :cy="spark.first.cy" r="2.5" class="spark-dot start" />
              <circle :cx="spark.last.cx" :cy="spark.last.cy" r="3" class="spark-dot" />
              <text
                v-for="tick in spark.ticks"
                :key="`label-${tick.rank}`"
                class="spark-label"
                :x="spark.labelX"
                :y="tick.y"
                text-anchor="end"
                dominant-baseline="middle"
              >
                {{ tick.rank }}
              </text>
              <text class="spark-axis" :x="spark.plotLeft" :y="spark.height - 3" text-anchor="start">
                第{{ spark.first.round }}轮
              </text>
              <text class="spark-axis" :x="spark.plotRight" :y="spark.height - 3" text-anchor="end">
                第{{ spark.last.round }}轮
              </text>
            </svg>
            <p class="note">
              近 {{ spark.rounds }} 轮 · 当前第 {{ row.rank }} 名 · 最佳第 {{ spark.best }} 名
              <span class="spark-delta" :class="spark.deltaClass">{{ spark.deltaText }}</span>
            </p>
          </section>

          <section class="card stat-card">
            <h2>赛季数据</h2>
            <div class="stat-grid">
              <div class="stat">
                <b>{{ seasonStats.winRate }}%</b>
                <span>胜率</span>
              </div>
              <div class="stat">
                <b>{{ row.points }}</b>
                <span>积分 · 净胜球 {{ row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff }}</span>
              </div>
              <div class="stat">
                <b>{{ seasonStats.avgFor }}</b>
                <span>场均进球</span>
              </div>
              <div class="stat">
                <b>{{ seasonStats.avgAgainst }}</b>
                <span>场均失球</span>
              </div>
            </div>
          </section>

          <section class="card stat-card">
            <h2>主客场</h2>
            <template v-if="splitRows.length > 0">
              <dl class="split">
                <div
                  v-for="item in splitRows"
                  :key="item.key"
                  :class="{ 'split-total': item.key === 'total' }"
                >
                  <dt>{{ item.label }}</dt>
                  <dd class="numeric split-value">
                    主 {{ item.home.w }}-{{ item.home.d }}-{{ item.home.l }} · 客
                    {{ item.away.w }}-{{ item.away.d }}-{{ item.away.l }}
                  </dd>
                </div>
              </dl>
              <p class="note">本赛季已结束 {{ splitPlayed }} 场（不含中立场）</p>
            </template>
            <template v-else>
              <p v-if="homeAway.total === 0" class="none">暂无本站完赛样本</p>
              <dl v-else class="split">
                <div>
                  <dt>主场</dt>
                  <dd class="numeric">{{ homeAway.home.w }}-{{ homeAway.home.d }}-{{ homeAway.home.l }}</dd>
                </div>
                <div>
                  <dt>客场</dt>
                  <dd class="numeric">{{ homeAway.away.w }}-{{ homeAway.away.d }}-{{ homeAway.away.l }}</dd>
                </div>
              </dl>
              <p class="note">按本站已完赛 {{ homeAway.total }} 场统计</p>
            </template>
          </section>

          <section class="card stat-card">
            <h2>预测表现</h2>
            <p v-if="predictionStats.total === 0" class="none">暂无已完赛样本</p>
            <div v-else class="stat-grid">
              <div class="stat">
                <b>{{ predictionStats.rate }}%</b>
                <span>胜平负命中（{{ predictionStats.hits }}/{{ predictionStats.total }}）</span>
              </div>
              <div class="stat">
                <b>{{ predictionStats.exact }}</b>
                <span>比分命中</span>
              </div>
              <div class="stat">
                <b>{{ predictionStats.confidence }}%</b>
                <span>平均置信度</span>
              </div>
            </div>
          </section>

          <section v-if="recent.length" class="card stat-card">
            <h2>近期战绩</h2>
            <ul class="recent">
              <li v-for="match in recent" :key="match.id">
                <span class="recent-date numeric">{{ formatKickoff(match.kickoff).slice(0, 5) }}</span>
                <span class="recent-opp">{{ opponentOf(match).name }}</span>
                <span class="recent-score numeric">{{ matchScore(match) }}</span>
                <span class="recent-result" :class="resultClass(match)">{{ resultOf(match) }}</span>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.team {
  max-width: 980px;
  margin: 0 auto;
}

.body-grid {
  display: grid;
  gap: 12px;
}

.side {
  display: grid;
  gap: 12px;
}

@media (min-width: 860px) {
  .body-grid {
    grid-template-columns: minmax(0, 1fr) 300px;
    align-items: start;
  }
}

.back {
  margin-bottom: 12px;
  font-size: 12px;
}

.back a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-muted);
}

.back a:hover {
  color: var(--brand);
}

.loading {
  padding: 20px;
}

.skeleton {
  border-radius: 6px;
  background: linear-gradient(90deg, var(--surface-2), var(--surface-3), var(--surface-2));
  background-size: 200% 100%;
  animation: shimmer 1.4s linear infinite;
}

@keyframes shimmer {
  to {
    background-position: -200% 0;
  }
}

.head {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.crest-wrap {
  flex: none;
}

.meta {
  min-width: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.title-row h1 {
  margin: 0;
  font-size: 24px;
  letter-spacing: -0.3px;
}

.league-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 700;
}

.league-chip i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--league);
}

.summary {
  margin: 6px 0 0;
  color: var(--text-muted);
  font-size: 12px;
}

.form {
  margin-top: 8px;
}

.card {
  padding: 16px 18px;
}

.card h2 {
  margin: 0 0 12px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
  text-transform: uppercase;
}

.list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.group-title {
  margin: 4px 0 2px;
  color: var(--text-dim);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
}

.none {
  margin: 2px 0 8px;
  color: var(--text-dim);
  font-size: 12px;
}

.more {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 40px;
  margin: 6px 0 4px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: transparent;
  color: var(--text-dim);
  font-size: 12px;
  cursor: pointer;
}

.more:hover {
  border-color: var(--text-dim);
  color: var(--text);
}

.item {
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
}

.row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.sub-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.prob {
  display: flex;
  flex: none;
  width: 120px;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--surface-2);
}

.prob i {
  display: block;
  height: 100%;
}

.prob .h {
  background: var(--home);
}

.prob .d {
  background: var(--draw);
}

.prob .a {
  background: var(--away);
}

.prob-text {
  color: var(--text-dim);
  font-size: 11px;
}

.pred-score {
  margin-left: auto;
  color: var(--text-dim);
  font-size: 11px;
}

.score-label {
  flex: none;
  color: var(--text-dim);
  font-size: 10px;
}

.item:last-child {
  border-bottom: none;
}

.date {
  flex: none;
  width: 62px;
  color: var(--text-dim);
  font-size: 12px;
  font-weight: 600;
}

.badge {
  flex: none;
  width: 20px;
  height: 20px;
  display: inline-grid;
  place-items: center;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 800;
}

.badge.home {
  background: rgba(53, 224, 140, 0.14);
  color: var(--home);
}

.badge.away {
  background: rgba(63, 169, 255, 0.14);
  color: #3fa9ff;
}

.opponent {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.opp-name {
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.score {
  flex: none;
  font-family: var(--font-mono);
  font-size: 15px;
  font-weight: 800;
}

.tag {
  flex: none;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 9px;
  font-weight: 800;
  line-height: 15px;
}

.tag.ok {
  background: rgba(53, 224, 140, 0.14);
  color: var(--home);
}

.tag.miss {
  background: var(--surface-2);
  color: var(--text-dim);
}

.h2h-summary {
  margin: -4px 0 10px;
  color: var(--text-muted);
  font-size: 12px;
}

.h2h-venue {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 4px;
  background: var(--surface-2);
  color: var(--text-dim);
  font-size: 10px;
  font-weight: 700;
}

.spark-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.spark-head h2 {
  margin: 0;
}

.spark-link {
  flex: none;
  color: var(--brand);
  font-size: 11px;
}

.spark {
  width: 100%;
  height: auto;
  margin-top: 6px;
}

.spark-grid-line {
  stroke: rgba(148, 163, 184, 0.12);
  stroke-width: 1;
}

.spark-label,
.spark-axis {
  fill: var(--text-dim);
  font-family: var(--font-mono);
  font-size: 10px;
}

.spark-area {
  fill: rgba(199, 249, 75, 0.1);
}

.spark-line {
  fill: none;
  stroke: var(--brand);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.spark-dot {
  fill: var(--brand);
}

.spark-dot.start {
  fill: var(--surface);
  stroke: var(--brand);
  stroke-width: 1.6;
}

.spark-delta {
  margin-left: 6px;
  font-weight: 700;
}

.spark-delta.up {
  color: var(--home);
}

.spark-delta.down {
  color: var(--danger);
}

.spark-delta.flat {
  color: var(--text-dim);
}

.recent {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.recent li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.recent-date {
  flex: none;
  width: 40px;
  color: var(--text-dim);
  font-size: 11px;
}

.recent-h2h .recent-date {
  width: 66px;
}

.recent-opp {
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.recent-score {
  font-weight: 700;
}

.recent-result {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 800;
}

.recent-result.w {
  background: rgba(53, 224, 140, 0.14);
  color: var(--home);
}

.recent-result.d {
  background: rgba(244, 183, 64, 0.14);
  color: var(--draw);
}

.recent-result.l {
  background: var(--surface-2);
  color: var(--text-dim);
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;
}

.stat b {
  display: block;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.3px;
}

.stat span {
  display: block;
  margin-top: 2px;
  color: var(--text-dim);
  font-size: 11px;
  line-height: 1.4;
}

.split {
  display: grid;
  gap: 8px;
  margin: 0;
}

.split div {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.split dt {
  color: var(--text-muted);
  font-size: 12px;
}

.split dd {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
}

.split-value {
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
}

.split-total {
  padding-top: 8px;
  border-top: 1px dashed var(--border);
}

.split-total dt {
  color: var(--text);
  font-weight: 700;
}

.note {
  margin-top: 8px;
  color: var(--text-dim);
  font-size: 10px;
}

@media (max-width: 640px) {
  .back a {
    padding: 6px 2px;
    margin: -6px -2px;
  }

  .spark-link {
    padding: 4px 6px;
    margin: -4px -6px;
  }

  .row {
    gap: 8px;
  }

  .date {
    width: 54px;
    font-size: 11px;
  }

  .score-label {
    display: none;
  }

  .prob {
    width: 90px;
  }
}
</style>
