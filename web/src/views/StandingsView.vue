<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { loadAllFixtures, loadScorers, loadSeasonFixtures, loadStandings, loadStandingsHistory, loadStandingsTrend, loadUefaCoefficients } from "../api/data";
import type {
  FixtureMatch,
  LeagueCode,
  ScorerItem,
  ScorersFile,
  SeasonFixture,
  StandingsFile,
  StandingsLeague,
  StandingsSnapshot,
  StandingsTrendFile,
  UefaCoefficientsFile,
} from "../types";
import { LEAGUE_COLOR, LEAGUE_NAME, formatGeneratedAt } from "../utils/format";
import BracketBoard from "../components/BracketBoard.vue";
import FormDots from "../components/FormDots.vue";
import ScorersBoard from "../components/ScorersBoard.vue";
import SimulationBoard from "../components/SimulationBoard.vue";
import StateEmpty from "../components/StateEmpty.vue";
import StateError from "../components/StateError.vue";
import TeamCrest from "../components/TeamCrest.vue";
import UefaCoefficients from "../components/UefaCoefficients.vue";

// 走势图依赖 ECharts，切到「走势」时才加载，避免影响积分榜首屏
const TrendBoard = defineAsyncComponent(() => import("../components/TrendBoard.vue"));

const route = useRoute();

// 射手/助攻榜暂时关闭：暂无可用数据源（football-data 免费版无 scorers，API-Football 免费版限制赛季）。
// 接入数据源后把这里改成 true 即可恢复入口。
const SHOW_SCORERS = false;

const CODES: LeagueCode[] = ["PL", "PD", "SA", "BL1", "FL1", "CL"];

function queryCode(): LeagueCode | null {
  const value = String(route.query.league ?? "");
  return (CODES as string[]).includes(value) ? (value as LeagueCode) : null;
}

type TabCode = LeagueCode | "COEF";

const data = ref<StandingsFile | null>(null);
const loading = ref(true);
const error = ref("");
const active = ref<TabCode>(queryCode() ?? "PL");
const requestedView = String(route.query.view ?? "");
const view = ref<"table" | "bracket" | "sim" | "scorers" | "trend">(
  requestedView === "knockout" ? "bracket" : requestedView === "trend" ? "trend" : "table",
);
const fixtures = ref<FixtureMatch[]>([]);
const seasonFixtures = ref<SeasonFixture[] | null>(null);
const fixturesLoading = ref(false);
const scorers = ref<ScorersFile | null>(null);
const scorersLoading = ref(false);
const history = ref<StandingsSnapshot[] | null>(null);
const seasonTrend = ref<StandingsTrendFile | null>(null);
const historyLoading = ref(false);
const coefficients = ref<UefaCoefficientsFile | null>(null);
const coefficientsLoading = ref(false);

const leagues = computed<StandingsLeague[]>(() => data.value?.leagues ?? []);
const domesticCount = computed(() => leagues.value.filter((item) => item.code !== "CL").length);
const current = computed(() => {
  if (active.value === "COEF") return null;
  return leagues.value.find((item) => item.code === active.value) ?? leagues.value[0] ?? null;
});

const activeScorers = computed<ScorerItem[] | null>(() => {
  const league = scorers.value?.leagues.find((item) => item.league === active.value);
  return league?.scorers ?? null;
});

interface ZoneRule {
  ucl: number;
  uel: number;
  uecl: number;
  relegation: number;
}

// 按各联赛常规名额划分（杯赛冠军占用的欧联/欧协联名额未单独扣除）
const ZONE_RULES: Record<LeagueCode, ZoneRule> = {
  PL: { ucl: 4, uel: 5, uecl: 6, relegation: 3 },
  PD: { ucl: 4, uel: 5, uecl: 6, relegation: 3 },
  SA: { ucl: 4, uel: 5, uecl: 6, relegation: 3 },
  BL1: { ucl: 4, uel: 5, uecl: 6, relegation: 2 },
  FL1: { ucl: 3, uel: 4, uecl: 5, relegation: 2 },
  CL: { ucl: 8, uel: 24, uecl: 0, relegation: 0 },
};

function zone(league: LeagueCode, rank: number, total: number): string {
  if (league === "CL") {
    if (rank <= 8) return "ucl";
    if (rank <= 24) return "playoff";
    return "out";
  }
  const rule = ZONE_RULES[league];
  if (rank <= rule.ucl) return "ucl";
  if (rank <= rule.uel) return "uel";
  if (rank <= rule.uecl) return "uecl";
  if (rule.relegation > 0 && rank > total - rule.relegation) return "relegation";
  return "";
}

async function init() {
  loading.value = true;
  error.value = "";
  try {
    const file = await loadStandings();
    data.value = file;
    if (
      active.value !== "COEF" &&
      file.leagues.length > 0 &&
      !file.leagues.some((item) => item.code === active.value)
    ) {
      active.value = file.leagues[0].code;
      view.value = "table";
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

function selectLeague(code: LeagueCode) {
  active.value = code;
  view.value = "table";
}

function selectCoefficients() {
  active.value = "COEF";
  view.value = "table";
  void ensureCoefficients();
}

async function ensureFixtures() {
  if (fixtures.value.length > 0 || fixturesLoading.value) return;
  fixturesLoading.value = true;
  try {
    const [all, season] = await Promise.all([loadAllFixtures(), loadSeasonFixtures()]);
    fixtures.value = all;
    seasonFixtures.value = season?.matches ?? null;
  } catch {
    fixtures.value = [];
  } finally {
    fixturesLoading.value = false;
  }
}

async function ensureScorers() {
  if (scorers.value || scorersLoading.value) return;
  scorersLoading.value = true;
  try {
    scorers.value = await loadScorers();
  } catch {
    scorers.value = null;
  } finally {
    scorersLoading.value = false;
  }
}

async function ensureCoefficients() {
  if (coefficients.value || coefficientsLoading.value) return;
  coefficientsLoading.value = true;
  try {
    coefficients.value = await loadUefaCoefficients();
  } catch {
    coefficients.value = null;
  } finally {
    coefficientsLoading.value = false;
  }
}

async function ensureHistory() {
  if (history.value || historyLoading.value) return;
  historyLoading.value = true;
  try {
    // 赛季逐轮文件优先；缺失时回退到每日快照，两者都不影响页面其他视图
    const [trend, snapshots] = await Promise.all([
      loadStandingsTrend(),
      loadStandingsHistory().catch(() => [] as StandingsSnapshot[]),
    ]);
    seasonTrend.value = trend;
    history.value = snapshots;
  } catch {
    seasonTrend.value = null;
    history.value = [];
  } finally {
    historyLoading.value = false;
  }
}

function setView(next: "table" | "bracket" | "sim" | "scorers" | "trend") {
  view.value = next;
  if (next === "sim") void ensureFixtures();
  if (next === "scorers" && SHOW_SCORERS) void ensureScorers();
  if (next === "trend") void ensureHistory();
}

onMounted(async () => {
  await init();
  // 直接带 view 参数进入时，补齐对应视图的数据
  if (view.value === "trend") void ensureHistory();
  if (view.value === "sim") void ensureFixtures();
  if (view.value === "scorers" && SHOW_SCORERS) void ensureScorers();
});
</script>

<template>
  <div class="standings">
    <header class="head">
      <span class="eyebrow">Standings</span>
      <h1>五大联赛、欧冠与欧战积分</h1>
      <p>排名与积分来自 football-data.org，随每日预测任务自动更新；欧冠联赛阶段为 36 队单表，淘汰赛阶段以对阵图展示；欧战积分为各国近 5 季系数，来自 kassiesa.net。</p>
      <p v-if="data?.updatedAt" class="updated numeric">更新于 {{ formatGeneratedAt(data.updatedAt) }}</p>
    </header>

    <StateError v-if="error" :message="error" @retry="init" />

    <div v-else-if="loading" class="card loading">
      <div class="skeleton" style="width: 42%; height: 16px"></div>
      <div class="skeleton" style="width: 100%; height: 260px; margin-top: 18px"></div>
    </div>

    <StateEmpty
      v-else-if="leagues.length === 0"
      title="暂无积分榜数据"
      description="下一次预测任务运行后会自动生成。"
    />

    <template v-else>
      <div class="tabs" role="tablist" aria-label="选择赛事">
        <template v-for="(league, index) in leagues" :key="league.code">
          <span
            v-if="index === domesticCount && domesticCount > 0"
            class="divider"
            aria-hidden="true"
            >欧战</span
          >
          <button
            type="button"
            role="tab"
            class="tab"
            :class="{ active: league.code === active }"
            :aria-selected="league.code === active"
            :style="{ '--league': LEAGUE_COLOR[league.code] }"
            @click="selectLeague(league.code)"
          >
            <i aria-hidden="true"></i>
            {{ league.name || LEAGUE_NAME[league.code] }}
            <span v-if="league.matchday" class="md numeric">第 {{ league.matchday }} 轮</span>
          </button>
        </template>
        <button
          type="button"
          role="tab"
          class="tab"
          :class="{ active: active === 'COEF' }"
          :aria-selected="active === 'COEF'"
          style="--league: var(--brand)"
          @click="selectCoefficients()"
        >
          <i aria-hidden="true"></i>
          欧战积分
        </button>
      </div>

      <div v-if="active !== 'COEF'" class="switch" role="tablist" aria-label="视图">
        <button
          type="button"
          role="tab"
          :class="{ active: view === 'table' }"
          :aria-selected="view === 'table'"
          @click="setView('table')"
        >
          积分
        </button>
        <button
          v-if="active === 'CL'"
          type="button"
          role="tab"
          :class="{ active: view === 'bracket' }"
          :aria-selected="view === 'bracket'"
          @click="setView('bracket')"
        >
          淘汰赛
        </button>
        <button
          v-if="SHOW_SCORERS"
          type="button"
          role="tab"
          :class="{ active: view === 'scorers' }"
          :aria-selected="view === 'scorers'"
          @click="setView('scorers')"
        >
          射手
        </button>
        <button
          type="button"
          role="tab"
          :class="{ active: view === 'trend' }"
          :aria-selected="view === 'trend'"
          @click="setView('trend')"
        >
          走势
        </button>
        <button
          type="button"
          role="tab"
          :class="{ active: view === 'sim' }"
          :aria-selected="view === 'sim'"
          @click="setView('sim')"
        >
          模拟
        </button>
      </div>

      <BracketBoard v-if="active === 'CL' && view === 'bracket'" code="CL" />

      <template v-else-if="view === 'sim' && current">
        <div v-if="fixturesLoading" class="card loading">
          <div class="skeleton" style="width: 42%; height: 16px"></div>
          <div class="skeleton" style="width: 100%; height: 260px; margin-top: 18px"></div>
        </div>
        <SimulationBoard
          v-else
          :league="current"
          :fixtures="fixtures"
          :season-fixtures="seasonFixtures"
          :config="ZONE_RULES[current.code]"
        />
      </template>

      <ScorersBoard v-else-if="SHOW_SCORERS && view === 'scorers' && current" :scorers="activeScorers" :loading="scorersLoading" />

      <TrendBoard
        v-else-if="view === 'trend' && current"
        :league="current.code"
        :history="history"
        :season="seasonTrend"
        :latest="current.table"
        :loading="historyLoading"
      />

      <UefaCoefficients
        v-else-if="active === 'COEF'"
        :file="coefficients"
        :loading="coefficientsLoading"
      />

      <section
        v-else-if="current"
        class="card table-card"
        :style="{ '--league': LEAGUE_COLOR[current.code] }"
      >
        <table>
          <thead>
            <tr>
              <th scope="col" class="rank-col">#</th>
              <th scope="col">球队</th>
              <th scope="col" class="num">场</th>
              <th scope="col" class="num hide-sm">胜</th>
              <th scope="col" class="num hide-sm">平</th>
              <th scope="col" class="num hide-sm">负</th>
              <th scope="col" class="num hide-md">进/失</th>
              <th scope="col" class="num hide-md">净</th>
              <th scope="col" class="num">积分</th>
              <th scope="col" class="hide-sm">近 5 场</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in current.table" :key="row.rank">
              <td class="rank-col">
                <span
                  class="zone"
                  :class="zone(current.code, row.rank, current.table.length)"
                  aria-hidden="true"
                ></span>
                <span class="numeric rank">{{ row.rank }}</span>
              </td>
              <td>
                <div class="team">
                  <TeamCrest :name="row.name" :crest="row.crest" :size="22" />
                  <RouterLink class="name" :to="{ name: 'team', params: { league: current.code, name: row.name } }">{{ row.name }}</RouterLink>
                </div>
              </td>
              <td class="num numeric">{{ row.played }}</td>
              <td class="num numeric hide-sm">{{ row.won }}</td>
              <td class="num numeric hide-sm">{{ row.draw }}</td>
              <td class="num numeric hide-sm">{{ row.lost }}</td>
              <td class="num numeric hide-md">{{ row.goalsFor }}/{{ row.goalsAgainst }}</td>
              <td
                class="num numeric hide-md"
                :class="{ plus: row.goalDiff > 0, minus: row.goalDiff < 0 }"
              >
                {{ row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff }}
              </td>
              <td class="num numeric points">{{ row.points }}</td>
              <td class="hide-sm"><FormDots :form="row.form" /></td>
            </tr>
          </tbody>
        </table>

        <p class="legend">
          <template v-if="current.code === 'CL'">
            <span><i class="zone ucl" aria-hidden="true"></i> 直接晋级 16 强</span>
            <span><i class="zone playoff" aria-hidden="true"></i> 附加赛</span>
            <span><i class="zone out" aria-hidden="true"></i> 淘汰</span>
          </template>
          <template v-else>
            <span><i class="zone ucl" aria-hidden="true"></i> 欧冠</span>
            <span><i class="zone uel" aria-hidden="true"></i> 欧联</span>
            <span><i class="zone uecl" aria-hidden="true"></i> 欧协联</span>
            <span><i class="zone relegation" aria-hidden="true"></i> 降级区</span>
          </template>
          <span class="src">数据来源：football-data.org</span>
        </p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.standings {
  max-width: 920px;
  margin: 0 auto;
}

.head {
  margin-bottom: 14px;
}

.eyebrow {
  display: block;
  margin-bottom: 4px;
  color: var(--brand);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 2px;
  text-transform: uppercase;
}

.head h1 {
  margin: 0 0 6px;
  font-size: 24px;
  letter-spacing: -0.3px;
}

.head p {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.7;
}

.updated {
  margin-top: 4px;
  color: var(--text-dim);
  font-size: 11px;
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

.tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 12px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: none;
}

.tabs::-webkit-scrollbar {
  display: none;
}

.divider {
  flex: 0 0 auto;
  align-self: center;
  padding: 0 2px 0 8px;
  color: var(--text-dim);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.5px;
}

.tab {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s, background 0.15s;
}

.tab i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--league);
}

.tab .md {
  color: var(--text-dim);
  font-size: 10px;
  font-weight: 600;
}

.tab:hover {
  border-color: var(--border-strong);
  color: var(--text);
}

.tab.active {
  border-color: var(--league);
  background: var(--surface-2);
  color: var(--text);
}

.switch {
  display: inline-flex;
  gap: 2px;
  margin-bottom: 12px;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface);
}

.switch button {
  padding: 5px 16px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.switch button:hover {
  color: var(--text);
  background: var(--surface-2);
}

.switch button.active {
  background: var(--brand);
  color: var(--brand-ink);
}

.table-card {
  overflow: hidden;
  padding: 0;
}

.table-card table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

thead th {
  padding: 10px 8px;
  border-bottom: 1px solid var(--border);
  color: var(--text-dim);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  text-align: left;
  white-space: nowrap;
}

tbody td {
  padding: 8px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

tbody tr:last-child td {
  border-bottom: none;
}

tbody tr:hover {
  background: var(--surface-2);
}

.num {
  text-align: right;
}

thead th:last-child,
tbody td:last-child {
  width: 126px;
  padding-right: 10px;
  text-align: center;
}

tbody td:last-child .form {
  justify-content: center;
}

.rank-col {
  position: relative;
  width: 46px;
  padding-left: 14px !important;
  text-align: left;
}

.zone {
  display: inline-block;
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: transparent;
}

.rank-col .zone {
  position: absolute;
  top: 50%;
  left: 6px;
  margin-top: -7px;
}

.zone.ucl {
  background: #3fa9ff;
}

.zone.uel {
  background: #ff9f43;
}

.zone.uecl {
  background: #2dd4bf;
}

.zone.playoff {
  background: #8b6cff;
}

.zone.out {
  background: var(--surface-3);
}

.zone.relegation {
  background: var(--danger);
}

.rank {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 700;
}

.team {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.name {
  overflow: hidden;
  color: var(--text);
  font-weight: 700;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.name:hover {
  color: var(--brand);
}

.points {
  font-size: 14px;
  font-weight: 800;
}

.plus {
  color: var(--home);
}

.minus {
  color: var(--danger);
}

.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  margin: 0;
  padding: 10px 14px;
  border-top: 1px solid var(--border);
  color: var(--text-dim);
  font-size: 10px;
}

.legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.legend .zone {
  height: 10px;
}

.src {
  margin-left: auto;
}

@media (max-width: 1024px) {
  .hide-md {
    display: none;
  }
}

@media (max-width: 720px) {
  .hide-sm {
    display: none;
  }

  .tab {
    padding: 8px 13px;
  }

  .switch button {
    padding: 8px 16px;
  }

  .head h1 {
    font-size: 21px;
  }

  thead th,
  tbody td {
    padding: 8px 6px;
  }

  .rank-col {
    width: 40px;
    padding-left: 12px !important;
  }

  .name {
    font-size: 13px;
  }

  .legend .src {
    margin-left: 0;
    width: 100%;
  }
}
</style>
