<script setup lang="ts">
import { onMounted, ref } from "vue";
import { loadIndex, loadResult, loadStandings } from "../api/data";
import type { LeagueCode } from "../types";
import { LEAGUE_COLOR, LEAGUE_NAME, monthDayLabel, weekdayLabel } from "../utils/format";
import StateEmpty from "../components/StateEmpty.vue";
import StateError from "../components/StateError.vue";
import TeamCrest from "../components/TeamCrest.vue";

interface Row {
  id: string;
  home: string;
  away: string;
  homeCrest?: string;
  awayCrest?: string;
  homeGoals: number;
  awayGoals: number;
  outcome: "home" | "draw" | "away";
}

interface LeagueGroup {
  code: LeagueCode;
  rows: Row[];
}

interface DayGroup {
  date: string;
  leagues: LeagueGroup[];
}

const ORDER: LeagueCode[] = ["PL", "PD", "SA", "BL1", "FL1", "CL"];

const loading = ref(true);
const error = ref("");
const days = ref<DayGroup[]>([]);

async function init() {
  loading.value = true;
  error.value = "";
  try {
    const [idx, standings] = await Promise.all([loadIndex(), loadStandings()]);
    // tla -> 中文名 + 队徽（来自积分榜，football-data 同源）
    const tlaMap = new Map<string, { name: string; crest?: string }>();
    for (const lg of standings.leagues) {
      for (const r of lg.table) tlaMap.set(r.tla.toUpperCase(), { name: r.name, crest: r.crest });
    }

    const resultDates = [...(idx.resultDates ?? [])].sort().reverse();
    const files = await Promise.all(resultDates.map((date) => loadResult(date).catch(() => null)));

    const grouped: DayGroup[] = [];
    for (let i = 0; i < resultDates.length; i++) {
      const file = files[i];
      if (!file) continue;
      const byLeague = new Map<LeagueCode, Row[]>();
      for (const item of file.results) {
        const parts = item.id.split("-");
        const homeTla = parts[parts.length - 2] ?? "";
        const awayTla = parts[parts.length - 1] ?? "";
        const home = tlaMap.get(homeTla.toUpperCase());
        const away = tlaMap.get(awayTla.toUpperCase());
        const row: Row = {
          id: item.id,
          home: home?.name ?? homeTla,
          away: away?.name ?? awayTla,
          homeCrest: home?.crest,
          awayCrest: away?.crest,
          homeGoals: item.homeGoals,
          awayGoals: item.awayGoals,
          outcome: item.outcome,
        };
        const list = byLeague.get(item.league) ?? [];
        list.push(row);
        byLeague.set(item.league, list);
      }
      const leagues: LeagueGroup[] = ORDER.filter((code) => byLeague.has(code)).map((code) => ({
        code,
        rows: byLeague.get(code)!,
      }));
      grouped.push({ date: resultDates[i], leagues });
    }
    days.value = grouped;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

function dayCount(day: DayGroup): number {
  return day.leagues.reduce((sum, lg) => sum + lg.rows.length, 0);
}

onMounted(() => void init());
</script>

<template>
  <div class="results">
    <header class="head">
      <span class="eyebrow">Results</span>
      <h1>赛果日历</h1>
      <p>按日期回看已结算比赛，主队视角配色：<em class="home">绿 = 主胜</em>、<em class="draw">黄 = 平</em>、<em class="away">红 = 客胜</em>。</p>
    </header>

    <StateError v-if="error" :message="error" @retry="init" />

    <div v-else-if="loading" class="card loading">
      <div class="skeleton" style="width: 40%; height: 16px"></div>
      <div class="skeleton" style="width: 100%; height: 240px; margin-top: 16px"></div>
    </div>

    <StateEmpty v-else-if="days.length === 0" title="暂无赛果" description="下一次赛果更新后会自动显示。" />

    <template v-else>
      <section v-for="day in days" :key="day.date" class="card day">
        <h2 class="day-head">
          <span class="week numeric">{{ weekdayLabel(day.date) }}</span>
          <span class="md numeric">{{ monthDayLabel(day.date) }}</span>
          <span class="count numeric">{{ dayCount(day) }} 场</span>
        </h2>

        <div v-for="lg in day.leagues" :key="lg.code" class="league">
          <div class="league-label">
            <i :style="{ background: LEAGUE_COLOR[lg.code] }" aria-hidden="true"></i>
            {{ LEAGUE_NAME[lg.code] }}
          </div>
          <ul class="rows">
            <li v-for="row in lg.rows" :key="row.id" class="row">
              <span class="team home">
                <TeamCrest :name="row.home" :crest="row.homeCrest" :size="16" />
                <span class="t-name">{{ row.home }}</span>
              </span>
              <span class="score numeric" :class="row.outcome">{{ row.homeGoals }} : {{ row.awayGoals }}</span>
              <span class="team away">
                <span class="t-name">{{ row.away }}</span>
                <TeamCrest :name="row.away" :crest="row.awayCrest" :size="16" />
              </span>
            </li>
          </ul>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.results {
  max-width: 760px;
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
}

.head em {
  font-style: normal;
  font-weight: 700;
}

.head .home {
  color: var(--home);
}

.head .draw {
  color: var(--draw);
}

.head .away {
  color: #ff6b5e;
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

.day {
  margin-bottom: 12px;
  padding: 14px 16px;
}

.day-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border);
}

.day-head .week {
  color: var(--text-dim);
  font-size: 11px;
  font-weight: 600;
}

.day-head .md {
  font-size: 16px;
  font-weight: 800;
}

.day-head .count {
  margin-left: auto;
  color: var(--text-dim);
  font-size: 11px;
  font-weight: 600;
}

.league {
  margin-bottom: 12px;
}

.league:last-child {
  margin-bottom: 0;
}

.league-label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
  color: var(--text-dim);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  text-transform: uppercase;
}

.league-label i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}

.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px solid var(--border);
}

.row:last-child {
  border-bottom: none;
}

.team {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.team.home {
  justify-content: flex-end;
  text-align: right;
}

.t-name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.score {
  flex: none;
  min-width: 58px;
  text-align: center;
  font-family: var(--font-mono);
  font-size: 15px;
  font-weight: 800;
}

.score.home {
  color: var(--home);
}

.score.draw {
  color: var(--draw);
}

.score.away {
  color: #ff6b5e;
}

@media (max-width: 640px) {
  .head h1 {
    font-size: 21px;
  }

  .t-name {
    font-size: 12px;
  }
}
</style>
