<script setup lang="ts">
import { computed } from "vue";
import type { FixtureMatch, SeasonFixture, StandingsLeague } from "../types";
import { runSimulation, type SimFixtureInput, type SimZoneConfig } from "../utils/simulation";
import TeamCrest from "./TeamCrest.vue";

const props = defineProps<{
  league: StandingsLeague;
  fixtures: FixtureMatch[];
  /** 本赛季剩余全部赛程，缺失时回退到本站 fixtures */
  seasonFixtures?: SeasonFixture[] | null;
  config: SimZoneConfig;
}>();

const isCL = computed(() => props.league.code === "CL");

/** 优先用整季剩余赛程，缺失时回退到本站未来赛程 */
const simFixtures = computed<SimFixtureInput[]>(() =>
  props.seasonFixtures?.length ? props.seasonFixtures : props.fixtures,
);

const result = computed(() => runSimulation(props.league, simFixtures.value, props.config, 2000));

function pctBar(value: number): { width: string } {
  return { width: `${Math.max(0, Math.min(100, value))}%` };
}

// 概率做减法（如 100 - uel）会出现 62.699999999999996 这类浮点误差，统一保留 1 位小数
function pctText(value: number): string {
  return `${Math.round(value * 10) / 10}%`;
}

/** 预计积分是多次模拟的平均值，展示时按整数取整，避免和真实积分混淆 */
function pointsText(value: number): string {
  return String(Math.round(value));
}
</script>

<template>
  <div class="sim">
    <p class="hint">
      基于「当前积分 + 本赛季剩余赛程」的蒙特卡洛推演（{{ result.iterations }} 次）：每场胜负按排名先验与主场系数抽样，同分按当前净胜球排序，预计积分为推演后的平均最终积分。
      <template v-if="result.matchCount === 0">当前没有该联赛的剩余赛程数据。</template>
      <template v-else>已覆盖 {{ result.matchCount }} 场剩余比赛。</template>
      仅供娱乐，不构成投注建议。
    </p>

    <section class="card table-card">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col" class="rank-col">#</th>
              <th scope="col">球队</th>
              <th scope="col" class="num hide-xs">当前积分</th>
              <th scope="col" class="num hide-sm">预计积分</th>
              <th scope="col" class="num">{{ isCL ? "榜首" : "夺冠" }}</th>
              <th scope="col" class="num">{{ isCL ? "直接晋级" : "欧冠" }}</th>
              <th v-if="isCL" scope="col" class="num hide-xs">附加赛</th>
              <th scope="col" class="num">{{ isCL ? "淘汰" : "降级" }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in result.teams" :key="row.rank">
              <td class="rank-col">
                <span class="numeric rank">{{ row.rank }}</span>
              </td>
              <td>
                <div class="team">
                  <TeamCrest :name="row.name" :crest="row.crest" :size="22" />
                  <span class="name">{{ row.name }}</span>
                </div>
              </td>
              <td class="num numeric hide-xs">{{ row.points }}</td>
              <td class="num numeric hide-sm">{{ pointsText(row.expectedPoints) }}</td>
              <td class="num">
                <div class="prob">
                  <span class="val numeric strong">{{ pctText(row.champion) }}</span>
                  <span class="bar" aria-hidden="true"><i :style="pctBar(row.champion)"></i></span>
                </div>
              </td>
              <td class="num">
                <div class="prob">
                  <span class="val numeric">{{ pctText(row.ucl) }}</span>
                  <span class="bar" aria-hidden="true"><i :style="pctBar(row.ucl)"></i></span>
                </div>
              </td>
              <td v-if="isCL" class="num hide-xs">
                <div class="prob">
                  <span class="val numeric">{{ pctText(row.uel - row.ucl) }}</span>
                  <span class="bar" aria-hidden="true"><i :style="pctBar(row.uel - row.ucl)"></i></span>
                </div>
              </td>
              <td class="num">
                <div class="prob">
                  <span class="val numeric danger">{{ pctText(isCL ? 100 - row.uel : row.relegation) }}</span>
                  <span class="bar" aria-hidden="true">
                    <i class="danger" :style="pctBar(isCL ? 100 - row.uel : row.relegation)"></i>
                  </span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hint {
  margin: 0 0 10px;
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.table-card {
  overflow: hidden;
  padding: 0;
}

.table-scroll {
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
}

.table-card table {
  width: 100%;
  min-width: 480px;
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
  padding: 9px 8px;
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

.rank-col {
  width: 44px;
  padding-left: 14px !important;
  text-align: left;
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
  text-overflow: ellipsis;
  white-space: nowrap;
}

.prob {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  min-width: 52px;
}

.val {
  font-size: 12px;
}

.val.strong {
  color: var(--brand);
  font-weight: 700;
}

.val.danger {
  color: var(--danger);
}

.bar {
  display: block;
  width: 56px;
  height: 3px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--surface-3);
}

.bar i {
  display: block;
  height: 100%;
  background: var(--brand);
}

.bar i.danger {
  background: var(--danger);
}

@media (max-width: 720px) {
  .hide-sm {
    display: none;
  }

  .table-card table {
    min-width: 420px;
  }

  thead th,
  tbody td {
    padding: 8px 6px;
  }

  .name {
    font-size: 13px;
  }

  .prob {
    min-width: 46px;
  }

  .bar {
    width: 40px;
  }
}

@media (max-width: 420px) {
  .hide-xs {
    display: none;
  }

  /* 小屏先隐藏次要列，剩余列直接铺满，避免横向滚动 */
  .table-card table {
    min-width: 0;
  }

  .rank-col {
    width: 32px;
    padding-left: 10px !important;
  }

  .prob {
    min-width: 42px;
  }

  .bar {
    width: 32px;
  }
}
</style>
