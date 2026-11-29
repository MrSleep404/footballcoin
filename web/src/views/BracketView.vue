<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { DataNotFoundError, loadBracket } from "../api/data";
import type { BracketFile, BracketStage, BracketTie } from "../types";
import { formatGeneratedAt } from "../utils/format";
import StateEmpty from "../components/StateEmpty.vue";
import StateError from "../components/StateError.vue";

const SLOTS: Record<string, number> = {
  PLAY_OFFS: 8,
  LAST_16: 8,
  QUARTER_FINALS: 4,
  SEMI_FINALS: 2,
  FINAL: 1,
};

const data = ref<BracketFile | null>(null);
const loading = ref(true);
const error = ref("");
const missing = ref(false);

const stages = computed<BracketStage[]>(() =>
  (data.value?.stages ?? []).filter((stage) => SLOTS[stage.code]),
);

const hasTies = computed(() => stages.value.some((stage) => stage.ties.length > 0));

function slots(stage: BracketStage): (BracketTie | null)[] {
  const total = SLOTS[stage.code] ?? stage.ties.length;
  return Array.from({ length: total }, (_, index) => stage.ties[index] ?? null);
}

function legsText(tie: BracketTie): string {
  if (tie.legs.length <= 1) return "";
  return tie.legs
    .map((leg) => {
      const score =
        leg.homeGoals === null || leg.awayGoals === null ? "未赛" : `${leg.homeGoals}-${leg.awayGoals}`;
      return `${leg.home} ${score} ${leg.away}`;
    })
    .join(" · ");
}

async function init() {
  loading.value = true;
  error.value = "";
  missing.value = false;
  try {
    data.value = await loadBracket();
  } catch (cause) {
    if (cause instanceof DataNotFoundError) missing.value = true;
    else error.value = cause instanceof Error ? cause.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void init();
});
</script>

<template>
  <div class="bracket-page">
    <header class="head">
      <span class="eyebrow">Knockout</span>
      <h1>欧冠淘汰赛对阵图</h1>
      <p v-if="data" class="sub">
        {{ data.season }}/{{ String(Number(data.season) + 1).slice(2) }} 赛季 · 附加赛至决赛均为两回合，决赛单场
      </p>
      <p v-if="data?.updatedAt" class="updated numeric">更新于 {{ formatGeneratedAt(data.updatedAt) }}</p>
    </header>

    <StateError v-if="error" :message="error" @retry="init" />

    <div v-else-if="loading" class="loading card">
      <div class="skeleton" style="width: 40%; height: 18px"></div>
      <div class="skeleton" style="width: 100%; height: 180px; margin-top: 18px"></div>
    </div>

    <StateEmpty
      v-else-if="missing || !hasTies"
      title="暂无淘汰赛对阵"
      description="欧冠处于联赛阶段，或本轮淘汰赛尚未抽签。赛前 3 天生成预测时会同步更新。"
    />

    <div v-else class="board">
      <section v-for="stage in stages" :key="stage.code" class="round">
        <h2>
          {{ stage.name }}
          <small>{{ stage.code === "FINAL" ? "单场" : "两回合" }}</small>
        </h2>
        <div class="slots">
          <article
            v-for="(tie, index) in slots(stage)"
            :key="tie?.id ?? `${stage.code}-${index}`"
            class="tie card"
            :class="{ empty: !tie, done: tie?.finished }"
          >
            <template v-if="tie">
              <div class="row" :class="{ winner: tie.winner === 'home' }">
                <span class="team">{{ tie.home.name }}</span>
                <span class="score numeric">{{ tie.aggregate?.home ?? "" }}</span>
              </div>
              <div class="row" :class="{ winner: tie.winner === 'away' }">
                <span class="team">{{ tie.away.name }}</span>
                <span class="score numeric">{{ tie.aggregate?.away ?? "" }}</span>
              </div>
              <p v-if="legsText(tie)" class="legs">{{ legsText(tie) }}</p>
              <span v-if="tie.finished" class="state">已结束</span>
              <span v-else-if="tie.legs.length" class="state pending">进行中</span>
            </template>
            <template v-else>
              <div class="row"><span class="team muted">待定</span><span class="score muted">-</span></div>
              <div class="row"><span class="team muted">待定</span><span class="score muted">-</span></div>
              <span class="state pending">待抽签</span>
            </template>
          </article>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.bracket-page {
  max-width: var(--max-width);
  margin: 0 auto;
  padding: 28px 20px 64px;
}

.head {
  margin-bottom: 22px;
}

.eyebrow {
  display: inline-block;
  font-size: 11px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--brand);
}

.head h1 {
  margin: 6px 0 8px;
  font-size: 26px;
  letter-spacing: -0.01em;
}

.sub,
.updated {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
}

.updated {
  margin-top: 6px;
  color: var(--text-dim);
}

.loading {
  padding: 22px;
}

.board {
  display: flex;
  gap: 34px;
  overflow-x: auto;
  padding: 6px 4px 18px;
  scrollbar-width: thin;
}

.round {
  flex: 0 0 252px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.round h2 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.round h2 small {
  font-size: 11px;
  color: var(--text-dim);
  font-weight: 400;
}

.slots {
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  gap: 12px;
  flex: 1;
}

.tie {
  position: relative;
  padding: 10px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.round:not(:last-child) .tie::after {
  content: "";
  position: absolute;
  top: 50%;
  right: -18px;
  width: 18px;
  border-top: 1px solid var(--border);
}

.tie.done {
  border-color: var(--border-strong);
}

.tie.empty {
  border-style: dashed;
  opacity: 0.6;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 0;
  font-size: 13px;
}

.row.winner .team {
  color: var(--brand);
  font-weight: 600;
}

.team {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.score {
  font-size: 13px;
  color: var(--text-muted);
}

.muted {
  color: var(--text-dim);
}

.legs {
  margin: 6px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--text-dim);
}

.state {
  position: absolute;
  top: -8px;
  right: 8px;
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--brand-soft);
  color: var(--brand);
}

.state.pending {
  background: var(--surface-3);
  color: var(--text-muted);
}

@media (max-width: 640px) {
  .bracket-page {
    padding: 20px 14px 48px;
  }

  .head h1 {
    font-size: 22px;
  }

  .board {
    gap: 26px;
  }

  .round {
    flex-basis: 220px;
  }
}
</style>
