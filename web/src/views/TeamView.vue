<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { loadIndex, loadMatchDayWithResults, loadStandings } from "../api/data";
import type { IndexFile, LeagueCode, Match, StandingsRow } from "../types";
import { LEAGUE_COLOR, LEAGUE_NAME, formatKickoff, outcomeFromScore } from "../utils/format";
import FormDots from "../components/FormDots.vue";
import StateEmpty from "../components/StateEmpty.vue";
import StateError from "../components/StateError.vue";
import TeamCrest from "../components/TeamCrest.vue";

const route = useRoute();

const index = ref<IndexFile | null>(null);
const row = ref<StandingsRow | null>(null);
const league = ref<LeagueCode | null>(null);
const matches = ref<Match[]>([]);
const loading = ref(true);
const error = ref("");

const teamName = computed(() => String(route.params.name ?? ""));

const backTo = computed(() =>
  league.value ? { name: "standings", query: { league: league.value } } : { name: "standings" },
);

async function init() {
  loading.value = true;
  error.value = "";
  const name = teamName.value;
  if (!name) {
    loading.value = false;
    return;
  }
  try {
    const [idx, standings] = await Promise.all([loadIndex(), loadStandings()]);
    index.value = idx;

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

    // 遍历所有预测日期，聚合该队参与的比赛
    const resultDates = idx.resultDates ?? [];
    const days = await Promise.all(
      idx.dates.map((date) => loadMatchDayWithResults(date, resultDates).catch(() => null)),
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

onMounted(() => void init());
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

      <section class="card">
        <h2>赛程与预测</h2>
        <StateEmpty
          v-if="matches.length === 0"
          title="暂无该队的预测比赛"
          description="该队暂无已生成的预测数据。"
        />
        <ul v-else class="list">
          <li v-for="match in matches" :key="match.id" class="item">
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
            <span class="score numeric">{{ matchScore(match) }}</span>
            <span v-if="match.result" class="tag" :class="matchOutcomeHit(match) ? 'ok' : 'miss'">
              预测{{ matchOutcomeHit(match) ? "✓" : "✗" }}
            </span>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.team {
  max-width: 720px;
  margin: 0 auto;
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

.item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border);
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

@media (max-width: 640px) {
  .item {
    gap: 8px;
  }

  .date {
    width: 54px;
    font-size: 11px;
  }
}
</style>
