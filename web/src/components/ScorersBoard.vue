<script setup lang="ts">
import { computed, ref } from "vue";
import type { ScorerItem } from "../types";
import TeamCrest from "./TeamCrest.vue";

const props = defineProps<{
  scorers: ScorerItem[] | null;
  loading: boolean;
}>();

const mode = ref<"goals" | "assists">("goals");

const rows = computed<ScorerItem[]>(() => {
  const list = props.scorers ?? [];
  const sorted = [...list].sort((a, b) =>
    mode.value === "goals" ? b.goals - a.goals : b.assists - a.assists,
  );
  return sorted.map((item, index) => ({ ...item, rank: index + 1 }));
});
</script>

<template>
  <div class="scorers">
    <div class="mode" role="tablist" aria-label="榜单类型">
      <button
        type="button"
        role="tab"
        :class="{ active: mode === 'goals' }"
        :aria-selected="mode === 'goals'"
        @click="mode = 'goals'"
      >
        射手榜
      </button>
      <button
        type="button"
        role="tab"
        :class="{ active: mode === 'assists' }"
        :aria-selected="mode === 'assists'"
        @click="mode = 'assists'"
      >
        助攻榜
      </button>
    </div>

    <div v-if="loading" class="card loading">
      <div class="skeleton" style="width: 100%; height: 300px"></div>
    </div>

    <p v-else-if="!scorers || scorers.length === 0" class="empty">
      暂无{{ mode === "goals" ? "射手" : "助攻" }}榜数据。
    </p>

    <section v-else class="card table-card">
      <table>
        <thead>
          <tr>
            <th scope="col" class="rank-col">#</th>
            <th scope="col">球员</th>
            <th scope="col">球队</th>
            <th scope="col" class="num">进球</th>
            <th scope="col" class="num">助攻</th>
            <th scope="col" class="num hide-sm">出场</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="`${row.player}-${row.team}`">
            <td class="rank-col">
              <span class="numeric rank">{{ row.rank }}</span>
            </td>
            <td class="player">{{ row.player }}</td>
            <td>
              <div class="team">
                <TeamCrest :name="row.team" :crest="row.crest" :size="20" />
                <span class="team-name">{{ row.team }}</span>
              </div>
            </td>
            <td class="num numeric strong">{{ row.goals }}</td>
            <td class="num numeric">{{ row.assists }}</td>
            <td class="num numeric hide-sm">{{ row.played ?? "—" }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</template>

<style scoped>
.mode {
  display: inline-flex;
  gap: 2px;
  margin-bottom: 10px;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface);
}

.mode button {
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

.mode button:hover {
  color: var(--text);
  background: var(--surface-2);
}

.mode button.active {
  background: var(--brand);
  color: var(--brand-ink);
}

.empty {
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}

.loading {
  padding: 20px;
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
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  color: var(--text-dim);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.5px;
  text-align: left;
  white-space: nowrap;
}

tbody td {
  padding: 9px 12px;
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

.player {
  color: var(--text);
  font-weight: 700;
}

.team {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-muted);
}

.team-name {
  white-space: nowrap;
}

.numeric.strong {
  color: var(--brand);
  font-weight: 700;
}

@media (max-width: 720px) {
  .hide-sm {
    display: none;
  }

  thead th,
  tbody td {
    padding: 8px 10px;
  }
}
</style>
