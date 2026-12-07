# Dify 工作流配置手册

本目录提供可直接导入 Dify 的工作流文件 [workflow.yml](workflow.yml)，以及提示词与代码节点参考。

**工作流行为**：每天定时运行一次，拉取五大联赛赛程与积分榜，逐场调用 LLM 生成预测，然后通过 GitHub Contents API 把未来 7 天的数据直接写入仓库的 `data/matches/{YYYY-MM-DD}.json`。

> `workflow.yml` 已按 Dify 1.18 的 DSL `0.7.0` 结构、graphon `0.8.0` 节点模型对齐。实现细节以该文件为准；第 3、4 节是节点说明，便于导入后核对和排查。

## 0. 导入步骤

1. Dify 工作室 → 创建空白应用 → **导入 DSL 文件** → 选择 `dify/workflow.yml`。
2. 导入后打开工作流，填写 7 个环境变量（见第 2 节）。
3. 打开「单场预测」LLM 节点，把模型改成你环境里已配置的模型（默认写的是 `openai / gpt-4o-mini`）。
4. **Dify 1.x 额外两步**：添加「触发器 → 定时触发」节点并连到「联赛列表」（见第 6 节）；确认日期迭代、HTTP 节点的参数符合预期。
5. 确认仓库里存在 `data/matches/` 目录（本项目自带 mock 数据，目录已存在；若全部删除请保留一个 `.gitkeep`）。
6. 手动运行一次，检查 GitHub 是否出现 `data/matches/{日期}.json` 提交。

> 文件按 DSL `0.7.0`（Dify 1.18）编写，导入时不应再出现「版本较低」提示。若你的实例版本更高，仍建议导入后核对节点参数；若更低，请升级或告知我版本号。

如导入时报错，请把 Dify 版本和报错信息（或从你的实例导出一个空工作流 DSL）发我，我按你的实际版本对齐。

## 1. 前置准备

| 项 | 说明 |
| --- | --- |
| Dify 版本 | 支持 Workflow、迭代节点、代码节点、HTTP 请求节点；最好支持定时触发 |
| football-data.org Token | 免费注册后在个人中心获取 `X-Auth-Token` |
| GitHub PAT | fine-grained token，仅授权目标仓库，权限 `Contents: Read and write` + `Metadata: Read` |
| 仓库 | 默认分支为 `main`，`data/matches/` 目录可写 |

## 2. 工作流变量

在工作流设置的「环境变量 / 密钥」中创建：

| 变量名 | 示例 | 说明 |
| --- | --- | --- |
| `FD_TOKEN` | `xxxxxxxx` | football-data.org Token |
| `GH_OWNER` | `yourname` | 仓库 owner |
| `GH_REPO` | `footballcoin` | 仓库名 |
| `GH_BRANCH` | `main` | 目标分支 |
| `GH_TOKEN` | `github_pat_xxx` | GitHub PAT |
| `MODEL_NAME` | `gpt-4o-mini` | 写入数据文件 `model` 字段的模型名 |
| `SYNC_TO_GITHUB` | `true` | 同步开关：`true` 推送到 GitHub；`false` 只在运行结果中输出文件内容，供本地测试 |
| `RUN_MODE` | `both` | 运行模式：`predict` 只更新预测、`results` 只更新赛果、`both` 两者都更新（留空按 `both`） |
| `COMPETITION_SET` | `domestic` | 赛事范围：`domestic` 五大联赛、`europe` 欧冠、`all` 全部（留空按 `domestic`） |
| `API_FOOTBALL_KEY` | `xxxx` | API-Football 的 `x-apisports-key`，用于伤停与射手榜；留空则无伤病/射手数据 |
| `FD_PACE_SECONDS` | `7` | 每个 football-data 请求前的等待秒数（上限 9），用于规避免费版 10 次/分钟限流；沙箱超时较小时可调小 |
| `RUN_SCORERS` | `false` | 射手榜同步开关：填 `true` 才拉取五大联赛+欧冠射手榜并写入 `data/scorers.json` |

如果当前 Dify 版本不支持工作流环境变量，请升级，或改用「开始节点输入变量」并在每次运行前手动/通过 API 传入（注意输入值会出现在运行日志中）。

## 3. 节点清单

按顺序创建，节点名建议保持一致，便于对照。

| # | 节点名 | 类型 | 输出 |
| --- | --- | --- | --- |
| 1 | 开始 | 开始 / 定时触发 | — |
| 2 | 联赛列表 | 代码 | `leagues` |
| 3 | 联赛迭代 | 迭代（输入 `leagues`，并发 1） | `leagueResults` |
| 4 | 拉赛程 | HTTP | `fixtures` |
| 5 | 拉积分榜 | HTTP | `standings` |
| 6 | 清洗与筛选 | 代码 | `days`、`matchTotal`、`leagueErrors` |
| 7 | 日期迭代 | 迭代（输入 `days.days`，并发 1） | 单个日期 |
| 8 | 比赛迭代 | 迭代（输入当日 `matches`，并发 3） | 单场比赛 |
| 9 | 单场预测 | LLM | `text` |
| 10 | 校验与兜底 | 代码 | `match`、`degraded` |
| 11 | 组装文件 | 代码 | `contentBase64`、`commitMessage`、`content`、`file` |
| 11A | 是否同步到 GitHub | IF/ELSE（日期迭代内） | 读取 `SYNC_TO_GITHUB`，决定是否继续写入 |
| 11B | 跳过同步 | 代码（日期迭代内） | 关闭同步时的占位分支 |
| 12 | 查询 sha | HTTP（GET） | `status_code`、`body` |
| 13 | 解析 sha | 代码 | `sha` |
| 14 | 条件分支 | IF/ELSE | — |
| 15A | 覆盖提交 | HTTP（PUT，带 sha） | 提交结果 |
| 15B | 新建提交 | HTTP（PUT，不带 sha） | 提交结果 |
| 16 | 结束 | 结束 | 运行统计 |

> 迭代节点可以嵌套，也可以按「日期迭代 → 内部比赛迭代」拆开。关键是每一层只处理一种集合，避免在代码节点里做大循环。

## 4. 节点落地细节

### 4.1 联赛列表（代码）

```python
def main() -> dict:
    return {"leagues": ["PL", "PD", "SA", "BL1", "FL1"]}
```

### 4.2 拉赛程（HTTP）

```
GET https://api.football-data.org/v4/competitions/{{item}}/matches?dateFrom={{dateFrom}}&dateTo={{dateTo}}
Header  X-Auth-Token: {{env.FD_TOKEN}}
```

- `dateFrom` = 今天减 45 天，`dateTo` = 今天加 10 天，可用代码节点预先算好。
- 超时 30 秒；失败重试 1 次。
- 免费版限流 10 次/分钟：联赛迭代并发保持 1，且每个请求前都有「等待配额」节点按 `FD_PACE_SECONDS` 停顿，详见 4.17。

### 4.3 拉积分榜（HTTP）

```
GET https://api.football-data.org/v4/competitions/{{item}}/standings
Header  X-Auth-Token: {{env.FD_TOKEN}}
```

### 4.4 清洗与筛选（代码）

- 代码见 [code/normalize_fixtures.py](code/normalize_fixtures.py)。
- 输入变量名 `league_results`，值为联赛迭代的输出数组；每个元素包含 `code`、`fixtures`、`standings`（变量名以 Dify 面板实际显示为准）。
- 代码节点内已内置队名映射；[team_names.json](team_names.json) 是同一份映射的便于编辑版本，新增球队时两边保持同步，键为 football-data.org 的 `tla`，缺失时回退英文名。

### 4.5 单场预测（LLM）

- System Prompt 见 [prompts/system.md](prompts/system.md)。
- User Prompt 见 [prompts/user.md](prompts/user.md)，按变量填入比赛信息。
- 文档中的 `{{home.name}}` 只是占位示意；在 Dify 的提示词编辑器中请用变量选择器插入实际引用（通常形如 `{{#node_id.field#}}`）。
- 参数：temperature `0.2`，max_tokens `600`，模型支持时开启 JSON 输出。
- 失败重试 1 次（仅网络错误），解析失败不重试，交给校验节点兜底。
- 节点已设置「异常处理 → 默认值」（`text` 为空串）：额度不足、超时等错误不会中断整个迭代，而是走排名先验兜底，`degraded` 标记为 `true`。

### 4.6 校验与兜底（代码）

- 代码见 [code/validate_prediction.py](code/validate_prediction.py)。
- 输入：`raw_text`（LLM 输出）、`match`（比赛迭代项，对象或 JSON 字符串）。
- 输出：`match`（合并了 prediction 的完整比赛对象）、`degraded`（布尔）。
- 兜底时同样输出 2 条 reasons，满足数据校验规则。

### 4.7 组装文件（代码）

- 代码见 [code/build_payload.py](code/build_payload.py)。
- 输入：`date`、`matches`（当日校验后的比赛数组）、`model`、`degraded_count`。
- 输出：`contentBase64`、`commitMessage`、`byteSize`、`content`（明文 JSON）、`file`（`{date, content, byteSize}`）。
- `contentBase64` 直接用于 HTTP 节点请求体，不要再加前缀或换行。

### 4.7.1 同步开关（本地测试）

- `SYNC_TO_GITHUB` 为字符串，只有填小写 `true` 才会写入 GitHub；其他值（含 `false`、空值）一律跳过。
- 关闭后不会调用任何 GitHub 接口，`结束` 节点会输出 `files` 数组，每项包含 `date`、`content`、`byteSize`。
- 本地测试步骤：把 `files[].content` 保存为 `data/matches/{date}.json`，然后在 `web/` 下执行 `npm run build`（会重新生成索引并复制数据），最后 `npm run preview`。
- 开关是环境变量，修改后对下一次运行生效，不需要重新导入 DSL；定时任务同样适用，不会因为缺少输入而失败。

### 4.8 查询目录并解析 sha（HTTP GET + 代码）

```
GET https://api.github.com/repos/{{env.GH_OWNER}}/{{env.GH_REPO}}/contents/data/matches?ref={{env.GH_BRANCH}}
Authorization: Bearer {{env.GH_TOKEN}}
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2022-11-28
```

- 超时 20 秒。
- 返回的是目录下文件数组，不区分目标文件是否存在，因此不会因为文件不存在返回 404。
- 前提：`data/matches/` 目录已存在；目录缺失会 404，需要先提交一个文件或 `.gitkeep`。

### 4.9 解析 sha（代码）

- 代码见 [code/extract_sha.py](code/extract_sha.py)。
- 输入：目录列表 `body`、目标 `date`；输出：`sha`（未找到时为空字符串）。
- 在数组中按 `name == "{date}.json"` 匹配。

### 4.10 条件分支

- 条件：`sha` 不为空 → 分支 A（覆盖）；为空 → 分支 B（新建）。

### 4.11 写入文件（HTTP PUT）

```
PUT https://api.github.com/repos/{{env.GH_OWNER}}/{{env.GH_REPO}}/contents/data/matches/{{date}}.json
Authorization: Bearer {{env.GH_TOKEN}}
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2022-11-28
Content-Type: application/json
```

分支 A（文件已存在）：

```json
{
  "message": "{{commitMessage}}",
  "content": "{{contentBase64}}",
  "branch": "{{env.GH_BRANCH}}",
  "sha": "{{sha}}"
}
```

分支 B（新文件，**不要出现 sha 字段**）：

```json
{
  "message": "{{commitMessage}}",
  "content": "{{contentBase64}}",
  "branch": "{{env.GH_BRANCH}}"
}
```

### 4.12 赛果回填（与预测共用同一条工作流）

- 由 `RUN_MODE` 控制：`predict` 时赛果链路整段跳过；`results` 时预测链路不拉赛程/积分榜、不调 LLM；`both` 依次执行。
- 拉取：`GET https://api.football-data.org/v4/matches?status=FINISHED&dateFrom=<今天-4>&dateTo=<今天>`，一次请求覆盖 5 个联赛，按 `status=FINISHED` 与 `competition.code` 过滤。
- 组装：按开赛时间的北京日期分组，id 规则与预测完全一致（`{league}-{BJdate}-{homeTLA}-{awayTLA}`），只写 `data/results/{date}.json`。
- 写回：与预测一致，先读 `contents/data/results` 取 sha，再 PUT 覆盖/新建；默认回看 5 天，漏跑一次也能补齐。
- 文件结构：`{schemaVersion, date, generatedAt, source, count, results:[{id, league, homeGoals, awayGoals, outcome, status, updatedAt}]}`。
- 结束节点新增 `resultFiles`，`summary` 会同时给出预测与赛果两段结果。

### 4.13 积分榜（随预测任务更新）

- 「清洗与筛选」在生成比赛时顺带产出 `syncTasks`：本次赛事范围的完整排名表 + 提交信息。
- 「积分榜同步迭代」遍历 `syncTasks`，内部三步：读取 `contents/data/standings.json` → **合并**（只替换本次赛事，保留其他赛事）→ PUT 覆盖。
- `RUN_MODE=results` 时 `syncTasks` 为空，迭代 0 次，不会用空表覆盖线上积分榜。
- 站点入口：顶部导航「积分榜」（`/standings`），欧战区（前 4）与降级区（末 3）带色条；欧冠单独归入「欧战」分组。
- 首次使用需保证仓库内已存在 `data/standings.json`（PUT 覆盖需要 sha）；工作流首次写入也依赖该文件存在。

### 4.14 欧冠（两个定时任务）

- 免费套餐限流 10 次/分钟：五大联赛需 10 次，欧冠需 2 次，**不能在同一次运行里跑完**。
- 定时 1：`0 9 * * *`，`RUN_MODE=both`，`COMPETITION_SET=domestic`
- 定时 2：`1 9 * * *`，`RUN_MODE=predict`，`COMPETITION_SET=europe`
- 欧冠赛程 `season.currentMatchday` 为空，轮次由未赛比赛的最小 matchday 推导。
- 欧冠一个联赛阶段比赛日约 18 场，会带来 18 次模型调用，注意成本。
- 欧联（EL）当前 token 返回 403（套餐不含），欧协联 football-data 不提供（404）；如需接入要换数据源。

### 4.15 射手榜 / 助攻榜（三期，入口暂时隐藏）

> **当前状态**：前端入口已隐藏（`web/src/views/StandingsView.vue` 的 `SHOW_SCORERS = false`）。原因：football-data 免费版不含 scorers（403），API-Football 免费版又限制赛季（2022–2024），暂时拿不到当前赛季数据。接入可用数据源后，把 `SHOW_SCORERS` 改回 `true`，并在 Dify 里把 `RUN_SCORERS` 设为 `true` 即可恢复。

- 数据源：`GET https://v3.football.api-sports.io/players/topscorers?league={id}&season={season}`，请求头 `x-apisports-key: {{env.API_FOOTBALL_KEY}}`。响应含 `player.name`、`statistics[0].team.name/logo`、`goals.total`、`goals.assists`、`games.appearences`（接口原拼写），取每个赛事前 10。
- 为什么不用 football-data：免费套餐**不含 Goal scorers**（€29/月的 Deep Data 才有），调用 `/competitions/{code}/scorers` 会返回 403，迭代 `continue-on-error` 会静默跳过，最终写出空表。
- 联赛 ID：英超 39、西甲 140、意甲 135、德甲 78、法甲 61、欧冠 2；赛季按自然年推导（7 月后算新赛季）。
- 配额：API-Football 免费版 100 次/天，一次跑 6 个请求，与 football-data 的 10 次/分钟互不影响，因此**不需要**等待配额节点。
- 写入保护：`汇总射手榜` 在 `leagues` 为空（限流、开关关闭或接口报错）时**不产出写入任务**，不会用空表覆盖线上已有数据；排查时先看代码节点输出的 `leagues` 长度与 HTTP 节点状态码。
- 开关：由环境变量 `RUN_SCORERS` 控制，默认 `false`（关闭，射手链空跑 0 次）；填 `true` 才会拉取并写入。
- 位置：射手链挂在「赛果汇总」之后、`结束` 之前，与预测/赛果主链**串行**。
- 节点链：`射手赛事列表`（代码，读 `RUN_SCORERS`，输出联赛 ID 与赛季）→ `射手迭代`（遍历 6 个赛事，并发 1）→ `拉射手榜`（HTTP）→ `打包射手` 收集为 `league_scorers`（`[{code, scorers}]`）→ `汇总射手榜`（代码）→ `射手同步迭代`：读 `contents/data/scorers.json` 取 sha → PUT 覆盖。
- 代码见 [code/normalize_scorers.py](code/normalize_scorers.py)：输入 `league_scorers`，输出 `scorers`（明文）与 `syncTasks`（`contentBase64` + 提交信息）；队名用内置 `TEAM_NAME_ZH`（英文 → 中文）映射，未命中回退英文名，新增球队只需补一行。
- 文件：`data/scorers.json`，单文件整体覆盖；`teamTla` 置空，`crest` 用 API-Football 的 `team.logo`。
- 站点入口：积分榜页「射手」视图（内含射手榜 / 助攻榜切换，助攻榜按同一批 top 10 的 `assists` 重排）。

### 4.16 排名走势（三期：赛季逐轮 / 每日快照）

**主方案：按轮次回填整季（2026-12-07 新增）**

- 开关：**无开关，默认执行**（每天固定 6 次请求，约 42 秒；总请求 18 次仍低于 10 次/分钟）。若当日无可算数据，`汇总走势` 返回 `hasData=false`，不写文件。
- 节点链：`走势赛事列表`（代码，固定 6 个赛事 + 赛季）→ `走势迭代`（并发 1）→ `等待配额（走势）` → `拉整季赛程`（`GET /v4/competitions/{code}/matches?season={season}`）→ `打包走势` → `汇总走势`（代码）→ `走势是否有数据` → `读取数据目录` → `解析走势 sha` → `走势文件是否已存在` → 覆盖 / 新建 → `走势写入完成`。
- 计算逻辑：逐场累计胜 3 平 1 负 0，按 `积分 → 净胜球 → 进球` 排序，产出每轮结束后的积分；欧冠联赛阶段同样适用。
- 队名：代码内置 `TEAM_TLA` / `TEAM_TLA_BY_LEAGUE`（与 `normalize_fixtures.py` 同源），先按英文名识别再用 tla 兜底，未命中回退英文名；不依赖 `standings.json`，避免占位数据污染。
- 文件：`data/standings-season.json`，按轮次紧凑存储（每联赛一份 `teams` + 每轮 `points` 数组），6 个赛事整季约 50KB。
- 终点校准：前端读取 `data/standings.json`，用实时积分覆盖最后一轮，避免因官方扣分导致走势终点与「积分」视图不一致。
- 轮次跳号属正常：西甲等联赛会把部分轮次提前（如第 23 轮提前到 12 月，常见于超级杯档期），football-data 按原轮次记账，因此走势 x 轴可能出现 15 → 23 的跳变，积分数据本身正确。
- 代码见 [code/build_standings_trend.py](code/build_standings_trend.py)。
- 请求量：固定 6 次（不看 `COMPETITION_SET`，保证单文件是完整赛季），每个请求前有 7 秒等待。

**兼容方案：每日快照（保留）**

- 「积分榜同步迭代」在写入 `data/standings.json` 时，仍会顺带写一份当日快照 `data/standings-history/{北京日期}.json`。
- 快照只保留走势所需字段：`{schemaVersion, date, leagues:[{code, table:[{rank, name, points}]}]}`。
- 前端：优先读 `standings-season.json`；文件缺失或不足 2 轮时，自动回退到 `index.json` 的 `standingsHistoryDates` 逐份拉取每日快照。
- 写入方式：先 GET `contents/data/standings-history` 目录列表 → `解析快照 sha` 按 `{日期}.json` 匹配 → `快照是否已存在` 分支：存在则带 `sha` PUT 覆盖，不存在则新建（不带 `sha`）。**同日重复运行时文件已存在，漏传 `sha` 会返回 422。**
- 首次归档：仓库已内置首份快照 `data/standings-history/2026-12-07.json`，后续由工作流每天追加。

### 4.17 接口限流（429）与节流

`football-data.org` 免费版限制 **10 次/分钟**，超过即返回 429。工作流用两层措施规避：

1. **串行**：所有 football-data 请求位于同一条主链上，射手链固定在「赛果汇总」之后执行，不再与联赛迭代并发；手动运行也不要同时勾选多个分支节点。
2. **节流**：每个 football-data 请求前都有一个「等待配额」代码节点，按环境变量 `FD_PACE_SECONDS`（默认 7 秒，上限 9 秒）`time.sleep` 后再发请求。覆盖 `拉赛程`、`拉积分榜`、`拉赛季（欧冠）`、`拉参考赛程`、`拉赛果`、`拉整季赛程（走势）` 六个接口（射手榜已改用 API-Football，不在此列）。

单轮请求量与耗时（`RUN_MODE=both`，domestic）：

| 环节 | 次数 |
| --- | --- |
| 拉赛程（5 联赛） | 5 |
| 拉积分榜（5 联赛） | 5 |
| 拉参考赛程（CL） | 1 |
| 拉赛果（近 5 天一次拉完） | 1 |
| 走势回填（固定 6 赛事，默认执行） | 6 |
| 合计 | 18（约 18 × 7 ≈ 126 秒纯等待） |

- 同理，`europe` 与 `all` 也不会超过 10 次/分钟。
- 若你的代码节点沙箱超时小于 10 秒，`time.sleep` 可能被中断：把 `FD_PACE_SECONDS` 调到 5 左右，或调大 Dify 沙箱的 `CODE_EXECUTION_TIMEOUT`。
- 迭代节点的「并发数」只影响并行度、不等于限流；不要为了提速把联赛/射手迭代改成并行。
- 已被 429 时，等 1 分钟再重跑即可；迭代是 `continue-on-error`，单次失败只会缺该联赛数据，不会中断整个流程。

## 5. 首次联调

1. 单独运行「联赛列表 → 联赛迭代 → 拉赛程」三个节点，确认能拿到 5 个联赛的数据。
2. 运行到「清洗与筛选」，检查 `days` 是否覆盖未来 7 天、`matchTotal` 是否合理。
3. 跑完整流程，确认 GitHub 出现 `data/matches/{date}.json` 提交。
4. 检查 GitHub Actions 是否被触发、Pages 是否更新。
5. 同一天再次运行，确认仓库中仍然只有一个同名文件（覆盖更新）。

## 6. 定时触发

- Dify 1.x：定时能力已独立为触发器节点。添加「触发器 → 定时触发」（Schedule Trigger），cron `0 9 * * *`、时区 `Asia/Shanghai`，连到「联赛列表」；原有「开始」节点保留作手动运行入口。
- 若同时需要赛果回填，建议建两条定时任务并错开 1 分钟：预测 `0 9 * * *`（`RUN_MODE=predict`）、赛果 `1 9 * * *`（`RUN_MODE=results`），避免同分钟内触发 football-data 的 10 次/分钟限流；只跑一条 `0 9 * * *` 且 `RUN_MODE=both` 也可以，但整轮耗时更长。
- Dify 0.x：可在开始节点直接选择定时触发。
- 两种方式都不支持时：用 GitHub Actions 的 `schedule` 调 Dify 的 `POST /v1/workflows/run`（需要 Dify API Key，存 GitHub Secrets），或使用任意外部 cron 服务。注意这条链路只是触发工作流，数据仍然由 Dify 直接推送到 GitHub。

## 7. 常见问题

| 问题 | 处理 |
| --- | --- |
| 404 中断工作流 | 把查询 sha 节点的错误处理改成「失败时继续」并映射为空 sha |
| 422 写入失败 | 新建分支里误带了空 `sha` 字段，删除该字段；覆盖已存在的文件（如当日快照）必须先读到 `sha`，参考 4.16 的分支写法 |
| 中文变成 `\uXXXX` | 代码节点使用 `ensure_ascii=False` + UTF-8 |
| 概率之和不等于 100 | 校验节点会归一化，若仍失败检查 prompt 是否被改动 |
| 某联赛无数据 | 检查该联赛迭代的错误输出，其他联赛会继续提交 |
| 不想写入仓库只想本地测试 | 把 `SYNC_TO_GITHUB` 设为 `false`，从结束节点的 `files` 复制数据 |
| 队名是英文 | 在 `team_names.json` 补充对应 `tla`，重新粘贴到代码节点 |
| 运行时间过长 | 把比赛迭代并发从 3 调到 5；不要提高联赛迭代并发 |
| 429 Too Many Requests | 免费版 10 次/分钟；确认 `FD_PACE_SECONDS` 未被改成 0，且没有同时运行多个分支节点，详见 4.17 |
| 射手榜为空 | 先确认 `API_FOOTBALL_KEY` 有值；football-data 免费版不含 `/scorers`（403），射手链已改用 API-Football，详见 4.15 |
