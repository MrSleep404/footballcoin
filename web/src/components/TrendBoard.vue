<script setup lang="ts">
import { computed } from "vue";
import type { LeagueCode, StandingsSnapshot } from "../types";
import { monthDayLabel } from "../utils/format";

const props = defineProps<{
  league: LeagueCode;
  history: StandingsSnapshot[] | null;
  loading: boolean;
}>();

const PALETTE = [
  "#4f8cff",
  "#ff6b81",
  "#2dd4a7",
  "#f5a524",
  "#a78bfa",
  "#22c1dc",
  "#f472b6",
  "#84cc16",
  "#f97316",
  "#38bdf8",
  "#e11d48",
  "#10b981",
  "#8b5cf6",
  "#eab308",
  "#14b8a6",
  "#fb7185",
];

interface Series {
  name: string;
  points: (number | null)[];
  color: string;
}

const W = 720;
const H = 360;
const PAD_L = 44;
const PAD_R = 118;
const PAD_T = 18;
const PAD_B = 30;

const chart = computed(() => {
  const snapshots = props.history ?? [];
  const dates = snapshots.map((snapshot) => snapshot.date);
  const tables = snapshots.map(
    (snapshot) => snapshot.leagues.find((league) => league.code === props.league)?.table ?? [],
  );

  const byName = new Map<string, (number | null)[]>();
  const order: string[] = [];
  for (let i = 0; i < tables.length; i += 1) {
    for (const row of tables[i]) {
      if (!byName.has(row.name)) {
        byName.set(row.name, new Array(tables.length).fill(null));
        order.push(row.name);
      }
      byName.get(row.name)![i] = row.points;
    }
  }

  // 按最近一期积分降序，仅保留至少两个快照出现的球队
  const series: Series[] = order
    .map((name, index) => ({
      name,
      points: byName.get(name)!,
      color: PALETTE[index % PALETTE.length],
    }))
    .filter((item) => item.points.filter((value) => value !== null).length >= 2)
    .sort((a, b) => {
      const la = a.points[a.points.length - 1] ?? 0;
      const lb = b.points[b.points.length - 1] ?? 0;
      return lb - la;
    });

  const allPoints = series.flatMap((item) => item.points.filter((value): value is number => value !== null));
  const minP = Math.min(...allPoints);
  const maxP = Math.max(...allPoints);
  const span = maxP - minP || 1;

  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const xAt = (i: number) => PAD_L + (i / Math.max(dates.length - 1, 1)) * plotW;
  const yAt = (points: number) => PAD_T + (1 - (points - minP) / span) * plotH;

  // 把每个序列拆成连续片段（缺失处断开）
  const segments = series.map((item) => {
    const segs: { d: string; color: string; lastX: number; lastY: number }[] = [];
    let current: { x: number; y: number }[] = [];
    const flush = () => {
      if (current.length >= 2) {
        const d = current.map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join("");
        segs.push({ d, color: item.color, lastX: current[current.length - 1].x, lastY: current[current.length - 1].y });
      }
      current = [];
    };
    item.points.forEach((value, i) => {
      if (value === null) {
        flush();
      } else {
        current.push({ x: xAt(i), y: yAt(value) });
      }
    });
    flush();
    return segs;
  });

  const yTicks = [maxP, minP + (maxP - minP) / 2, minP];

  return { dates, series, segments, minP, maxP, yTicks, plotW, plotH, xAt, yAt };
});
</script>

<template>
  <div class="trend">
    <p v-if="loading" class="empty">加载中…</p>
    <p v-else-if="!history || history.length < 2" class="empty">
      排名走势需要积累多期积分榜历史快照，目前{{ history && history.length > 0 ? "仅 1 期" : "暂无快照" }}，还画不出走势。
    </p>

    <section v-else class="card chart-card">
      <h2>积分走势</h2>
      <p class="sub">各队累计积分随时间变化，右侧标签按最近一期积分从高到低排序。</p>
      <div class="chart-wrap">
        <svg :viewBox="`0 0 ${W} ${H}`" role="img" aria-label="积分走势图">
          <g class="grid">
            <line
              v-for="tick in chart.yTicks"
              :key="`y${tick}`"
              :x1="PAD_L"
              :x2="W - PAD_R"
              :y1="chart.yAt(tick)"
              :y2="chart.yAt(tick)"
            />
            <text
              v-for="tick in chart.yTicks"
              :key="`yt${tick}`"
              :x="PAD_L - 8"
              :y="chart.yAt(tick) + 4"
              class="tick"
              text-anchor="end"
            >
              {{ tick }}
            </text>
          </g>

          <g v-for="(segs, i) in chart.segments" :key="chart.series[i].name">
            <path
              v-for="(seg, j) in segs"
              :key="j"
              :d="seg.d"
              :stroke="seg.color"
              fill="none"
              stroke-width="1.6"
              stroke-linejoin="round"
              stroke-linecap="round"
            />
            <text
              v-if="segs.length"
              :x="segs[segs.length - 1].lastX + 6"
              :y="segs[segs.length - 1].lastY + 3.5"
              class="label"
              :fill="chart.series[i].color"
            >
              {{ chart.series[i].name }}
            </text>
          </g>

          <g class="x-labels">
            <text :x="PAD_L" :y="H - 8" class="tick" text-anchor="start">{{ monthDayLabel(chart.dates[0]) }}</text>
            <text :x="W - PAD_R" :y="H - 8" class="tick" text-anchor="end">{{ monthDayLabel(chart.dates[chart.dates.length - 1]) }}</text>
          </g>
        </svg>
      </div>
    </section>
  </div>
</template>

<style scoped>
.empty {
  padding: 24px;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
  line-height: 1.6;
}

.chart-card {
  padding: 16px 18px 18px;
}

.chart-card h2 {
  margin-bottom: 4px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
  text-transform: uppercase;
}

.sub {
  margin-bottom: 12px;
  color: var(--text-dim);
  font-size: 12px;
}

.chart-wrap {
  width: 100%;
  overflow-x: auto;
}

svg {
  display: block;
  width: 100%;
  min-width: 640px;
  height: auto;
}

.grid line {
  stroke: var(--border);
  stroke-width: 1;
}

.tick {
  font-size: 10px;
  fill: var(--text-dim);
}

.label {
  font-size: 11px;
  font-weight: 700;
}
</style>
