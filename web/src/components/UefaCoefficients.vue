<script setup lang="ts">
import { computed } from "vue";
import type { UefaCoefficientCountry, UefaCoefficientsFile } from "../types";
import { formatGeneratedAt } from "../utils/format";

const props = defineProps<{
  file: UefaCoefficientsFile | null;
  loading: boolean;
}>();

const countries = computed(() => props.file?.countries ?? []);
const updated = computed(() => (props.file ? formatGeneratedAt(props.file.updatedAt) : ""));

function flagEmoji(iso2: string): string {
  if (!iso2 || iso2.length !== 2) return "🏳";
  return String.fromCodePoint(...[...iso2.toUpperCase()].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65));
}

function breakdown(row: UefaCoefficientCountry): string {
  const seasons = props.file?.seasons ?? [];
  return seasons.map((season, index) => `${season} ${row.scores[index]?.toFixed(3) ?? "-"}`).join("　");
}
</script>

<template>
  <aside class="coef card">
    <header class="head">
      <h2>欧战积分</h2>
      <p v-if="file" class="sub">各国近 5 季系数 · {{ file.season }}</p>
    </header>

    <p v-if="loading" class="empty">加载中…</p>
    <p v-else-if="!file || countries.length === 0" class="empty">暂无数据，定时任务更新后自动展示。</p>

    <template v-else>
      <ol class="list">
        <li v-for="row in countries" :key="row.country" :title="breakdown(row)">
          <span class="rank numeric">{{ row.rank }}</span>
          <span class="country">
            <i class="flag" aria-hidden="true">{{ flagEmoji(row.iso2) }}</i>
            <span class="name">{{ row.countryZh }}</span>
          </span>
          <span class="score numeric">{{ row.total.toFixed(2) }}</span>
        </li>
      </ol>
      <footer>
        来源 kassiesa.net<span v-if="updated"> · 更新于 {{ updated }}</span>
      </footer>
    </template>
  </aside>
</template>

<style scoped>
.coef {
  position: sticky;
  top: 12px;
  padding: 12px 0 0;
}

.head {
  padding: 0 14px 10px;
  border-bottom: 1px solid var(--border);
}

.head h2 {
  margin: 0 0 3px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.5px;
}

.sub {
  margin: 0;
  color: var(--text-dim);
  font-size: 11px;
}

.empty {
  margin: 0;
  padding: 16px 14px;
  color: var(--text-dim);
  font-size: 12px;
  line-height: 1.6;
}

.list {
  margin: 0;
  padding: 4px 0;
  max-height: 520px;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
}

.list li {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  padding: 5px 14px;
  font-size: 12px;
}

.list li:hover {
  background: var(--surface-2);
}

.rank {
  color: var(--text-dim);
  font-size: 11px;
  font-weight: 700;
  text-align: right;
}

.country {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.flag {
  flex: none;
  font-style: normal;
  font-size: 13px;
  line-height: 1;
}

.name {
  overflow: hidden;
  color: var(--text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.score {
  color: var(--text);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

footer {
  padding: 8px 14px;
  border-top: 1px solid var(--border);
  color: var(--text-dim);
  font-size: 10px;
}

@media (max-width: 1180px) {
  .coef {
    position: static;
  }

  .list {
    max-height: 360px;
  }
}
</style>
