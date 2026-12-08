import { createRouter, createWebHashHistory } from "vue-router";
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, setPageMeta } from "./utils/seo";

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: "/",
      name: "home",
      component: () => import("./views/HomeView.vue"),
      meta: { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION },
    },
    {
      path: "/match/:date/:id",
      name: "match",
      component: () => import("./views/MatchView.vue"),
      meta: {
        title: "比赛详情 · FootballCoin",
        description: "查看五大联赛与欧冠比赛的赛前预测、胜平负概率、预测比分与历史交锋。",
      },
    },
    {
      path: "/team/:league/:name",
      name: "team",
      component: () => import("./views/TeamView.vue"),
      meta: {
        title: "球队数据 · FootballCoin",
        description: "查看球队本赛季积分排名、赛程预测、主客场战绩与近期表现。",
      },
    },
    {
      path: "/stats",
      name: "stats",
      component: () => import("./views/StatsView.vue"),
      meta: {
        title: "预测命中率 · FootballCoin",
        description: "按联赛查看 AI 预测的胜平负命中率、比分命中率与模型校准表现。",
      },
    },
    {
      path: "/standings",
      name: "standings",
      component: () => import("./views/StandingsView.vue"),
      meta: {
        title: "积分榜与排名走势 · FootballCoin",
        description: "五大联赛与欧冠积分榜、赛季排名走势、夺冠与降级模拟。",
      },
    },
    {
      path: "/results",
      name: "results",
      component: () => import("./views/ResultsView.vue"),
      meta: {
        title: "赛果与命中情况 · FootballCoin",
        description: "按日期查看已结束比赛的赛果、赛前预测与实际命中情况。",
      },
    },
    {
      path: "/bracket",
      redirect: { name: "standings", query: { league: "CL", view: "knockout" } },
    },
    {
      path: "/about",
      name: "about",
      component: () => import("./views/AboutView.vue"),
      meta: {
        title: "关于本站 · FootballCoin",
        description: "了解 FootballCoin 的数据来源、预测方法与使用说明。",
      },
    },
    {
      path: "/:pathMatch(.*)*",
      name: "not-found",
      component: () => import("./views/NotFoundView.vue"),
      meta: { title: "页面不存在 · FootballCoin", description: DEFAULT_DESCRIPTION },
    },
  ],
  scrollBehavior: () => ({ top: 0 }),
});

// 路由切换先套用默认标题，详情页拿到数据后再覆盖
router.afterEach((to) => {
  setPageMeta(String(to.meta.title ?? DEFAULT_TITLE), String(to.meta.description ?? DEFAULT_DESCRIPTION));
});

export default router;
