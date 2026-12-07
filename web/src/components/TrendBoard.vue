<script setup lang="ts">
import { computed } from "vue";
import type { LeagueCode, StandingsSnapshot, StandingsTrendFile } from "../types";
import { monthDayLabel } from "../utils/format";

const props = defineProps<{
  league: LeagueCode;
  history: StandingsSnapshot[] | null;
  /** 赛季逐轮走势（优先使用），缺失时回退到每日快照 */
  season: StandingsTrendFile | null;
  /** 实时积分榜，用于校准最后一轮 */
  latest: { name: string; points: number }[] | null;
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

interface Dataset {
  labels: string[];
  series: Series[];
  xStart: string;
  xEnd: string;
}

const W = 720;
const H = 360;
const PAD_L = 44;
const PAD_R = 118;
const PAD_T = 18;
const PAD_B = 30;

function lastValue(points: (number | null)[]): number {
  for (let i = points.length - 1; i >= 0; i -= 1) {
    if (points[i] !== null) return points[i] as number;
  }
  return 0;
}

/** 按轮次的整季数据 */
function seasonDataset(): Dataset | null {
  const leagueTrend = props.season?.leagues.find((item) => item.code === props.league);
  if (!leagueTrend || leagueTrend.rounds.length < 2) return null;
  const rounds = leagueTrend.rounds;
  const labels = rounds.map((round) => `第${round.round}轮`);
  // 反算不包含官方扣分，最后一轮用实时积分榜覆盖，保证与「积分」视图一致
  const latestByName = new Map((props.latest ?? []).map((row) => [row.name, row.points]));
  const series: Series[] = leagueTrend.teams.map((name, index) => {
    const points = rounds.map((round) => round.points[index] ?? null);
    const actual = latestByName.get(name);
    if (actual !== undefined) points[points.length - 1] = actual;
    return { name, points, color: PALETTE[index % PALETTE.length] };
  });
  return { labels, series, xStart: labels[0], xEnd: labels[labels.length - 1] };
}

/** 旧方案：按日期的积分榜快照 */
function snapshotDataset(): Dataset {
  const snapshots = props.history ?? [];
  const labels = snapshots.map((snapshot) => snapshot.date);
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

  const series: Series[] = order.map((name, index) => ({
    name,
    points: byName.get(name)!,
    color: PALETTE[index % PALETTE.length],
  }));
  return {
    labels,
    series,
    xStart: labels.length ? monthDayLabel(labels[0]) : "",
    xEnd: labels.length ? monthDayLabel(labels[labels.length - 1]) : "",
  };
}

const chart = computed(() => {
  const dataset = seasonDataset() ?? snapshotDataset();
  const labels = dataset.labels;

  // 仅保留至少两个数据点的球队，按最近一期积分降序
  const series = dataset.series
    .filter((item) => item.points.filter((value) => value !== null).length >= 2)
    .sort((a, b) => lastValue(b.points) - lastValue(a.points));

  const allPoints = series.flatMap((item) => item.points.filter((value): value is number => value !== null));
  const minP = allPoints.length ? Math.min(...allPoints) : 0;
  const maxP = allPoints.length ? Math.max(...allPoints) : 0;
  const span = maxP - minP || 1;

  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const xAt = (i: number) => PAD_L + (i / Math.max(labels.length - 1, 1)) * plotW;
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

  return {
    series,
    segments,
    minP,
    maxP,
    yTicks,
    plotH,
    xAt,
    yAt,
    xStart: dataset.xStart,
    xEnd: dataset.xEnd,
  };
});

const hasData = computed(() => chart.value.series.length > 0);
</script>

<template>
  <div class="trend">
    <p v-if="loading" class="empty">加载中…</p>
    <p v-else-if="!hasData" class="empty">
      排名走势需要至少 2 轮已完赛数据；工作流回填赛季走势（RUN_TREND=true）后即可查看整季逐轮变化。
    </p>

    <section v-else class="card chart-card">
      <h2>积分走势</h2>
      <p class="sub">
        各队累计积分逐轮变化，右侧标签按最近一期积分从高到低排序；按轮次排序，个别联赛存在提前进行的场次（如西甲第 23 轮提前到 12 月），轮次可能跳号。
      </p>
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
              {{ Math.round(tick) }}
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
            <text :x="PAD_L" :y="H - 8" class="tick" text-anchor="start">{{ chart.xStart }}</text>
            <text :x="W - PAD_R" :y="H - 8" class="tick" text-anchor="end">{{ chart.xEnd }}</text>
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
