<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as echarts from "echarts/core";
import { LineChart } from "echarts/charts";
import { DataZoomComponent, GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";
import type { LeagueCode, StandingsSnapshot, StandingsTrendFile } from "../types";
import { monthDayLabel } from "../utils/format";

echarts.use([LineChart, GridComponent, TooltipComponent, DataZoomComponent, LegendComponent, CanvasRenderer]);

const props = defineProps<{
  league: LeagueCode;
  history: StandingsSnapshot[] | null;
  /** 赛季逐轮走势（优先使用），缺失时回退到每日快照 */
  season: StandingsTrendFile | null;
  /** 实时积分榜，用于校准最后一轮的名次 */
  latest: { rank: number; name: string; points: number }[] | null;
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
  "#60a5fa",
  "#c084fc",
  "#4ade80",
  "#fbbf24",
];

interface Series {
  name: string;
  ranks: (number | null)[];
  points: (number | null)[];
  color: string;
}

interface Dataset {
  labels: string[];
  series: Series[];
  /** 有值时 x 轴用纯数字，并用这个名称做轴标题 */
  axisName?: string;
}

function lastValue(values: (number | null)[]): number {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (values[i] !== null) return values[i] as number;
  }
  return Number.MAX_SAFE_INTEGER;
}

/** 按轮次的整季数据 */
function seasonDataset(): Dataset | null {
  const leagueTrend = props.season?.leagues.find((item) => item.code === props.league);
  if (!leagueTrend || leagueTrend.rounds.length < 2) return null;
  const rounds = leagueTrend.rounds;
  // 只显示轮次数字，避免「第10轮」在密集刻度下互相覆盖
  const labels = rounds.map((round) => String(round.round));

  // 每轮按积分降序排名；同分时用最后一轮的球队顺序（含净胜球）兜底
  const ranksByRound = rounds.map((round) => {
    const entries = leagueTrend.teams
      .map((_, index) => ({ index, points: round.points[index] }))
      .filter((item) => item.points !== null);
    entries.sort((a, b) => (b.points as number) - (a.points as number) || a.index - b.index);
    const ranks: (number | null)[] = leagueTrend.teams.map(() => null);
    entries.forEach((item, i) => {
      ranks[item.index] = i + 1;
    });
    return ranks;
  });

  // 反算不包含官方扣分，最后一轮用实时积分榜的名次覆盖，保证与「积分」视图一致
  const latestRank = new Map((props.latest ?? []).map((row) => [row.name, row.rank]));
  const lastRound = ranksByRound.length - 1;
  leagueTrend.teams.forEach((name, index) => {
    const actual = latestRank.get(name);
    if (actual !== undefined) ranksByRound[lastRound][index] = actual;
  });

  const series: Series[] = leagueTrend.teams.map((name, index) => ({
    name,
    ranks: ranksByRound.map((ranks) => ranks[index]),
    points: rounds.map((round) => round.points[index] ?? null),
    color: PALETTE[index % PALETTE.length],
  }));
  return { labels, series, axisName: "轮次" };
}

/** 旧方案：按日期的积分榜快照 */
function snapshotDataset(): Dataset {
  const snapshots = props.history ?? [];
  const labels = snapshots.map((snapshot) => monthDayLabel(snapshot.date));
  const tables = snapshots.map(
    (snapshot) => snapshot.leagues.find((league) => league.code === props.league)?.table ?? [],
  );

  const byName = new Map<string, { ranks: (number | null)[]; points: (number | null)[] }>();
  const order: string[] = [];
  for (let i = 0; i < tables.length; i += 1) {
    for (const row of tables[i]) {
      if (!byName.has(row.name)) {
        byName.set(row.name, {
          ranks: new Array(tables.length).fill(null),
          points: new Array(tables.length).fill(null),
        });
        order.push(row.name);
      }
      const entry = byName.get(row.name)!;
      entry.ranks[i] = row.rank;
      entry.points[i] = row.points;
    }
  }

  const series: Series[] = order.map((name, index) => ({
    name,
    ranks: byName.get(name)!.ranks,
    points: byName.get(name)!.points,
    color: PALETTE[index % PALETTE.length],
  }));
  return { labels, series };
}

const chartData = computed(() => {
  const dataset = seasonDataset() ?? snapshotDataset();
  // 仅保留至少两个名次数据点的球队，按最近一轮名次排序（靠前的先画）
  const series = dataset.series
    .filter((item) => item.ranks.filter((value) => value !== null).length >= 2)
    .sort((a, b) => lastValue(a.ranks) - lastValue(b.ranks));
  const teamCount = Math.max(
    ...series.map((item) => Math.max(...item.ranks.filter((v): v is number => v !== null), 1)),
    1,
  );
  return { labels: dataset.labels, series, teamCount, axisName: dataset.axisName };
});

const hasData = computed(() => chartData.value.series.length > 0);

function formatTooltip(params: unknown): string {
  const list = (Array.isArray(params) ? params : [params]) as {
    axisValueLabel?: string;
    seriesName?: string;
    value?: number | null;
    color?: string;
    data?: { points?: number | null };
  }[];
  const rows = list
    .filter((item) => item && item.value !== null && item.value !== undefined)
    .sort((a, b) => Number(a.value) - Number(b.value));
  const title = list[0]?.axisValueLabel ?? "";
  const heading = /^\d+$/.test(title) ? `第${title}轮` : title;
  const columns = rows.length > 10 ? 2 : 1;
  const body = rows
    .map((item) => {
      const points = item.data?.points;
      const suffix = points === null || points === undefined ? "" : `<b style="color:#8b93a7;font-weight:500;">${points}分</b>`;
      return (
        `<div style="display:flex;align-items:center;gap:8px;padding:1px 0;white-space:nowrap;">` +
        `<i style="flex:none;display:inline-block;width:8px;height:8px;border-radius:50%;background:${item.color};"></i>` +
        `<span style="flex:1;overflow:hidden;text-overflow:ellipsis;">${item.value}. ${item.seriesName}</span>${suffix}</div>`
      );
    })
    .join("");
  return (
    `<div style="min-width:${columns === 2 ? 280 : 160}px">` +
    `<div style="margin-bottom:6px;font-weight:600;position:sticky;top:0;background:rgba(15,20,32,.96);padding-bottom:4px;">${heading}</div>` +
    `<div style="display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));column-gap:16px;">${body}</div>` +
    `</div>`
  );
}

const option = computed<EChartsCoreOption>(() => {
  const { labels, series, axisName } = chartData.value;
  const dense = labels.length > 16;
  return {
    animationDuration: 250,
    grid: {
      left: 6,
      right: 16,
      top: 44,
      bottom: dense ? 52 : 42,
      containLabel: true,
    },
    legend: {
      type: "scroll",
      top: 0,
      left: 0,
      right: 0,
      icon: "roundRect",
      itemWidth: 10,
      itemHeight: 4,
      itemGap: 10,
      textStyle: { fontSize: 10, color: "#8b93a7" },
      inactiveColor: "#3a4152",
      pageIconColor: "#8b93a7",
      pageIconSize: 9,
      pageTextStyle: { fontSize: 9, color: "#8b93a7" },
    },
    tooltip: {
      trigger: "axis",
      confine: true,
      // 允许鼠标移入提示框，才能滚动查看全部球队
      enterable: true,
      backgroundColor: "rgba(15, 20, 32, 0.94)",
      borderWidth: 0,
      padding: [10, 12],
      textStyle: { color: "#e5e7eb", fontSize: 12 },
      extraCssText:
        "max-height:300px;overflow-y:auto;overscroll-behavior:contain;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);",
      formatter: formatTooltip,
      axisPointer: { type: "line", lineStyle: { color: "rgba(148,163,184,.45)", width: 1 } },
    },
    xAxis: {
      type: "category",
      data: labels,
      boundaryGap: false,
      name: axisName ?? "",
      nameLocation: "end",
      nameGap: 6,
      nameTextStyle: { fontSize: 10, color: "#8b93a7", padding: [0, 0, 0, 4] },
      axisLine: { lineStyle: { color: "rgba(148,163,184,.25)" } },
      axisTick: { show: false },
      axisLabel: {
        interval: 0,
        // 纯轮次数字不会挤，只有日期标签在密集时才倾斜
        rotate: !axisName && dense ? 45 : 0,
        fontSize: 10,
        color: "#8b93a7",
        margin: 10,
      },
    },
    yAxis: {
      type: "value",
      inverse: true,
      min: 1,
      max: chartData.value.teamCount,
      minInterval: 1,
      splitLine: { lineStyle: { color: "rgba(148,163,184,.12)" } },
      axisLabel: { fontSize: 10, color: "#8b93a7", formatter: "{value}" },
    },
    dataZoom: [
      { type: "inside", xAxisIndex: 0, zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false },
      {
        type: "slider",
        xAxisIndex: 0,
        height: 16,
        bottom: 6,
        borderColor: "transparent",
        backgroundColor: "rgba(148,163,184,.08)",
        fillerColor: "rgba(79,140,255,.16)",
        handleStyle: { color: "#4f8cff" },
        moveHandleSize: 0,
        textStyle: { color: "#8b93a7", fontSize: 9 },
        dataBackground: {
          lineStyle: { color: "rgba(148,163,184,.35)", opacity: 0.4 },
          areaStyle: { color: "rgba(148,163,184,.12)", opacity: 0.3 },
        },
      },
    ],
    series: series.map((item) => ({
      name: item.name,
      type: "line",
      data: item.ranks.map((rank, index) => (rank === null ? null : { value: rank, points: item.points[index] })),
      showSymbol: false,
      symbol: "circle",
      symbolSize: 6,
      connectNulls: false,
      lineStyle: { width: 1.6, color: item.color },
      itemStyle: { color: item.color },
      emphasis: { focus: "series", lineStyle: { width: 3 } },
    })),
  } as EChartsCoreOption;
});

const el = ref<HTMLDivElement | null>(null);
const expanded = ref(false);
let chart: ReturnType<typeof echarts.init> | null = null;
let observer: ResizeObserver | null = null;

/** 切换全屏放大；等布局生效后重算图表尺寸 */
async function setExpanded(value: boolean) {
  expanded.value = value;
  await nextTick();
  chart?.resize();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape" && expanded.value) void setExpanded(false);
}

watch(expanded, (value) => {
  document.body.style.overflow = value ? "hidden" : "";
});

onMounted(() => {
  window.addEventListener("keydown", onKeydown);
});

function render() {
  if (!el.value) return;
  if (!chart) {
    chart = echarts.init(el.value, undefined, { renderer: "canvas" });
    observer = new ResizeObserver(() => chart?.resize());
    observer.observe(el.value);
  }
  chart.setOption(option.value, true);
}

watch(
  [option, hasData],
  () => {
    void nextTick(render);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  document.body.style.overflow = "";
  observer?.disconnect();
  chart?.dispose();
  chart = null;
});
</script>

<template>
  <div class="trend">
    <p v-if="loading" class="empty">加载中…</p>
    <p v-else-if="!hasData" class="empty">
      排名走势需要至少 2 轮已完赛数据；工作流回填赛季走势后即可查看整季逐轮变化。
    </p>

    <section v-else class="card chart-card" :class="{ expanded }">
      <div class="head">
        <div>
          <h2>排名走势</h2>
          <p class="sub">
            纵轴为联赛名次（越靠上名次越高），按轮次排序；个别联赛存在提前进行的场次（如西甲第 23 轮提前到 12 月），轮次可能跳号。
          </p>
        </div>
        <button class="zoom-btn" type="button" @click="setExpanded(!expanded)">
          {{ expanded ? "退出放大" : "放大" }}
        </button>
      </div>
      <div ref="el" class="chart" />
      <p class="hint">上方图例可切换球队显示，悬停线条会高亮该队；滚轮或双指缩放、拖动平移，悬停查看该轮全部球队的名次与积分。</p>
    </section>

    <div v-if="expanded" class="backdrop" @click="setExpanded(false)" />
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
  padding: 16px 18px 12px;
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.zoom-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  background: var(--surface-2);
  color: var(--text-muted);
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
}

.zoom-btn:hover {
  border-color: var(--brand);
  color: var(--brand);
}

.chart-card.expanded {
  position: fixed;
  inset: 12px;
  z-index: 901;
  display: flex;
  flex-direction: column;
  max-width: none;
  box-shadow: var(--shadow-md);
}

.chart-card.expanded .head,
.chart-card.expanded .hint {
  flex: none;
}

.chart-card.expanded .chart {
  flex: 1 1 auto;
  min-height: 0;
  height: auto;
}

.backdrop {
  position: fixed;
  inset: 0;
  z-index: 900;
  background: rgba(4, 8, 6, 0.72);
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
  margin-bottom: 8px;
  color: var(--text-dim);
  font-size: 12px;
  line-height: 1.6;
}

.chart {
  width: 100%;
  height: 400px;
}

.hint {
  margin-top: 4px;
  color: var(--text-dim);
  font-size: 11px;
}

@media (max-width: 720px) {
  .chart-card {
    padding: 14px 12px 8px;
  }

  .chart {
    height: 320px;
  }

  .zoom-btn {
    display: none;
  }
}
</style>
