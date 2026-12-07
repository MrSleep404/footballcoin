<script setup lang="ts">
import { computed } from "vue";
import type { UefaCoefficientsFile } from "../types";
import { formatGeneratedAt } from "../utils/format";

const props = defineProps<{
  file: UefaCoefficientsFile | null;
  loading: boolean;
}>();

const countries = computed(() => props.file?.countries ?? []);
const seasons = computed(() => props.file?.seasons ?? []);
const updated = computed(() => (props.file ? formatGeneratedAt(props.file.updatedAt) : ""));

function flagEmoji(iso2: string): string {
  if (!iso2 || iso2.length !== 2) return "🏳";
  return String.fromCodePoint(...[...iso2.toUpperCase()].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65));
}
</script>

<template>
  <section class="coef card">
    <header class="head">
      <h2>欧战积分</h2>
      <p v-if="file" class="sub">各国近 5 季欧战系数排名 · {{ file.season }}</p>
    </header>

    <p v-if="loading" class="empty">加载中…</p>
    <p v-else-if="!file || countries.length === 0" class="empty">暂无数据，定时任务更新后自动展示。</p>

    <template v-else>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col" class="rank-col">#</th>
              <th scope="col">国家 / 地区</th>
              <th
                v-for="(season, index) in seasons"
                :key="season"
                scope="col"
                class="num"
                :class="{ 'hide-sm': index < seasons.length - 2 }"
              >
                {{ season }}
              </th>
              <th scope="col" class="num total-col">总分</th>
              <th scope="col" class="num teams-col hide-sm">参赛队</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in countries" :key="row.country">
              <td class="rank-col numeric">{{ row.rank }}</td>
              <td>
                <span class="country">
                  <i class="flag" aria-hidden="true">{{ flagEmoji(row.iso2) }}</i>
                  <span class="name">{{ row.countryZh }}</span>
                </span>
              </td>
              <td
                v-for="(score, index) in row.scores"
                :key="index"
                class="num numeric season"
                :class="{ 'hide-sm': index < row.scores.length - 2 }"
              >
                {{ score.toFixed(3) }}
              </td>
              <td class="num numeric total">{{ row.total.toFixed(3) }}</td>
              <td class="num numeric hide-sm">{{ row.teams }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <footer>
        来源 kassiesa.net<span v-if="updated"> · 更新于 {{ updated }}</span>
      </footer>
    </template>
  </section>
</template>

<style scoped>
.coef {
  overflow: hidden;
  padding: 0;
}

.head {
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--border);
}

.head h2 {
  margin: 0 0 3px;
  font-size: 15px;
  font-weight: 800;
}

.sub {
  margin: 0;
  color: var(--text-dim);
  font-size: 12px;
}

.empty {
  margin: 0;
  padding: 20px 16px;
  color: var(--text-dim);
  font-size: 12px;
  line-height: 1.6;
}

.table-wrap {
  overflow-x: auto;
}

table {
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

.rank-col {
  width: 46px;
  padding-left: 14px !important;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 700;
}

.country {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.flag {
  flex: none;
  font-style: normal;
  font-size: 14px;
  line-height: 1;
}

.name {
  overflow: hidden;
  color: var(--text);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.season {
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.total-col {
  width: 88px;
}

.teams-col {
  width: 72px;
}

.total {
  color: var(--text);
  font-size: 14px;
  font-weight: 800;
}

footer {
  padding: 10px 16px;
  border-top: 1px solid var(--border);
  color: var(--text-dim);
  font-size: 10px;
}

@media (max-width: 720px) {
  .hide-sm {
    display: none;
  }

  thead th,
  tbody td {
    padding: 8px 6px;
  }

  .rank-col {
    padding-left: 12px !important;
  }
}
</style>
