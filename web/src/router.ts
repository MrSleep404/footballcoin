import { createRouter, createWebHashHistory } from "vue-router";

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", name: "home", component: () => import("./views/HomeView.vue") },
    { path: "/match/:date/:id", name: "match", component: () => import("./views/MatchView.vue") },
    { path: "/team/:league/:name", name: "team", component: () => import("./views/TeamView.vue") },
    { path: "/stats", name: "stats", component: () => import("./views/StatsView.vue") },
    { path: "/standings", name: "standings", component: () => import("./views/StandingsView.vue") },
    { path: "/results", name: "results", component: () => import("./views/ResultsView.vue") },
    {
      path: "/bracket",
      redirect: { name: "standings", query: { league: "CL", view: "knockout" } },
    },
    { path: "/about", name: "about", component: () => import("./views/AboutView.vue") },
    { path: "/:pathMatch(.*)*", name: "not-found", component: () => import("./views/NotFoundView.vue") },
  ],
  scrollBehavior: () => ({ top: 0 }),
});

export default router;
