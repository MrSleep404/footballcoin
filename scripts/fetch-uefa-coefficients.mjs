// 抓取 UEFA 国家系数排名，写入 data/uefa-coefficients.json
// 数据源：kassiesa.net（Bert Kassies 维护，每个欧战比赛日后更新）
// 用法：node scripts/fetch-uefa-coefficients.mjs

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TARGET = join(ROOT, "data", "uefa-coefficients.json");
const BASE_URL = "https://kassiesa.net/uefa/data/method5";
const USER_AGENT = "Mozilla/5.0 (compatible; footballcoin-bot/1.0)";

// 英文国名 → 中文名、ISO2（用于生成国旗 emoji）；英伦四队统一用 GB
const COUNTRIES = {
  England: ["英格兰", "GB"],
  Italy: ["意大利", "IT"],
  Spain: ["西班牙", "ES"],
  Germany: ["德国", "DE"],
  France: ["法国", "FR"],
  Portugal: ["葡萄牙", "PT"],
  Belgium: ["比利时", "BE"],
  Netherlands: ["荷兰", "NL"],
  Türkiye: ["土耳其", "TR"],
  Greece: ["希腊", "GR"],
  Czechia: ["捷克", "CZ"],
  Poland: ["波兰", "PL"],
  Denmark: ["丹麦", "DK"],
  Norway: ["挪威", "NO"],
  Cyprus: ["塞浦路斯", "CY"],
  Switzerland: ["瑞士", "CH"],
  Austria: ["奥地利", "AT"],
  Hungary: ["匈牙利", "HU"],
  Croatia: ["克罗地亚", "HR"],
  Scotland: ["苏格兰", "GB"],
  Sweden: ["瑞典", "SE"],
  Romania: ["罗马尼亚", "RO"],
  Ukraine: ["乌克兰", "UA"],
  Azerbaijan: ["阿塞拜疆", "AZ"],
  Israel: ["以色列", "IL"],
  Slovenia: ["斯洛文尼亚", "SI"],
  Slovakia: ["斯洛伐克", "SK"],
  Bulgaria: ["保加利亚", "BG"],
  Serbia: ["塞尔维亚", "RS"],
  Russia: ["俄罗斯", "RU"],
  Iceland: ["冰岛", "IS"],
  Ireland: ["爱尔兰", "IE"],
  Armenia: ["亚美尼亚", "AM"],
  Latvia: ["拉脱维亚", "LV"],
  "Bosnia-Herzegovina": ["波黑", "BA"],
  Kosovo: ["科索沃", "XK"],
  Finland: ["芬兰", "FI"],
  Kazakhstan: ["哈萨克斯坦", "KZ"],
  Liechtenstein: ["列支敦士登", "LI"],
  Moldova: ["摩尔多瓦", "MD"],
  Albania: ["阿尔巴尼亚", "AL"],
  "Faroe Islands": ["法罗群岛", "FO"],
  "North Macedonia": ["北马其顿", "MK"],
  Belarus: ["白俄罗斯", "BY"],
  Lithuania: ["立陶宛", "LT"],
  Andorra: ["安道尔", "AD"],
  Gibraltar: ["直布罗陀", "GI"],
  Malta: ["马耳他", "MT"],
  Georgia: ["格鲁吉亚", "GE"],
  Estonia: ["爱沙尼亚", "EE"],
  "Northern Ireland": ["北爱尔兰", "GB"],
  Luxembourg: ["卢森堡", "LU"],
  Montenegro: ["黑山", "ME"],
  Wales: ["威尔士", "GB"],
  "San Marino": ["圣马力诺", "SM"],
};

function seasonYears(date = new Date()) {
  // 7 月切换赛季：ranking 年份 = 赛季起始年 + 1
  const startYear = date.getUTCMonth() >= 6 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  return { startYear, rankingYear: startYear + 1 };
}

function stripTags(html) {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
}

async function fetchPage(rankingYear) {
  const url = `${BASE_URL}/crank${rankingYear}.html`;
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) return { url, html: null, status: response.status };
  return { url, html: await response.text(), status: response.status };
}

function parse(html) {
  const seasons = [...html.matchAll(/<th>(\d{2}\/\d{2})<\/th>/g)].map((item) => item[1]);
  const countries = [];
  for (const row of html.matchAll(/<tr class="countryline">([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => stripTags(cell[1]));
    if (cells.length < 10) continue;
    const rank = Number.parseInt(cells[0], 10);
    const country = cells[2];
    if (!Number.isInteger(rank) || !country) continue;
    const scores = cells.slice(3, 8).map((value) => Number.parseFloat(value));
    if (scores.some((value) => !Number.isFinite(value))) continue;
    const total = Number.parseFloat(cells[8]);
    // 当前赛季会写成「9/ 9」（参赛 / 仍在欧战），取前半
    const teams = Number.parseInt(String(cells[9]).split("/")[0], 10);
    const [countryZh, iso2] = COUNTRIES[country] ?? [country, ""];
    countries.push({
      rank,
      country,
      countryZh,
      iso2,
      scores,
      total: Number.isFinite(total) ? total : Number(scores.reduce((a, b) => a + b, 0).toFixed(3)),
      teams: Number.isFinite(teams) ? teams : 0,
    });
  }
  return { seasons, countries };
}

async function main() {
  const { startYear, rankingYear } = seasonYears();
  let page = await fetchPage(rankingYear);
  if (!page.html && page.status === 404) {
    console.warn(`↷ ${rankingYear} 赛季页不存在，回退到 ${rankingYear - 1}`);
    page = await fetchPage(rankingYear - 1);
  }
  if (!page.html) {
    throw new Error(`抓取失败：HTTP ${page.status} ${page.url}`);
  }

  const { seasons, countries } = parse(page.html);
  if (countries.length < 20) {
    throw new Error(`解析结果异常：仅 ${countries.length} 个国家，保留旧文件`);
  }

  const payload = {
    schemaVersion: 1,
    season: `${startYear}/${String(startYear + 1).slice(-2)}`,
    updatedAt: new Date().toISOString(),
    source: page.url,
    seasons,
    countries,
  };
  writeFileSync(TARGET, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`✓ 已写入 ${countries.length} 个国家，赛季 ${payload.season}（${seasons.join(" ")}）`);
}

main().catch((error) => {
  console.error(`✗ ${error.message}`);
  process.exit(1);
});
