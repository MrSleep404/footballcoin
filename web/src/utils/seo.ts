/** 站点默认标题与描述，与 index.html 保持一致 */
export const DEFAULT_TITLE = "FootballCoin · 五大联赛与欧冠 AI 赛前预测";
export const DEFAULT_DESCRIPTION =
  "五大联赛与欧冠 AI 赛前预测，基于公开赛程数据与 AI 模型生成，展示胜平负概率、预测比分与命中率，仅供娱乐参考。";

function upsertMeta(attribute: "name" | "property", key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

/** 更新当前路由的标题、描述与 OG 标签 */
export function setPageMeta(title: string, description = DEFAULT_DESCRIPTION) {
  document.title = title;
  upsertMeta("name", "description", description);
  upsertMeta("property", "og:title", title);
  upsertMeta("property", "og:description", description);
}

export function resetPageMeta() {
  setPageMeta(DEFAULT_TITLE, DEFAULT_DESCRIPTION);
}
