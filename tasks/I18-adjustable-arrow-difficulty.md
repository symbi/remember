# I18 — Adjustable Arrow Difficulty（GitHub Issue #18）

> 对应 GitHub Issue #18。M7 已合并（main `c2897a2`）后独立开展；不混入 M7，不改 M7 结论。
> 分支：`feature/adjustable-arrow-difficulty`。一个任务 = 一个分支 = 一个 PR；不自行合并、不部署 Production。

## 目标

选词后先进入 setup / preview 页：连续 slider（0–100，默认 50）实时调节本局箭头难度预览；点 Start 才锁定关卡并正式开局。全局默认难度存入现有 settings（`remember.settings.v1`），与单局临时调整严格分离。Easy 端的真实笔顺教学是独立子阶段（见 §7），本任务只做审计，不集成未经验证的笔顺数据。

## 1. 难度 slider 与连续生成机制

- slider 为连续值 0–100（整数），不是三档按钮，也不切换预生成 variant 冒充。
- 确定性映射（`src/app/difficulty.ts`）：以该词三个预生成 variant 的箭头数为锚点（lo ≤ mid ≤ hi，来自 `loadLevels` 实测），目标箭头数分段插值并向两端延伸：d=0 → ≈lo×0.55（下限 8），d=50 → mid，d=100 → ≈hi×1.2（上限 130）；`minLen` 2→3、`maxLen` 6→12、`turnProbability` 0.18→0.48 随 d 单调插值。锚点按词不同，天然适配不同 mask 规模。
- seed 由 `wordId + difficulty + attempt + 生成器版本` 哈希派生（FNV-1a → mulberry32 种子域）：同输入必同输出，不同难度不同 seed。
- 生成走现有纯 TS 核心：`generateLevel` → `validateLevel(level, mask)` 必须无错误 → solver `replay` 必须完整执行 solution。三道门禁任一失败，结果不得展示。
- mask 运行时交付：`data/masks/*.json` 复制为 `public/masks/*.json` 静态资源，按词懒加载（与 levels 相同模式）；一致性由测试守护（public 与 data 逐词比对）。

## 2. setup / preview / Start 流程

状态机：`Select word → Setup（预览，可调）→ Start（锁定）→ Play → Win/Lose → Retry（同局）/ Next（回 setup）`。

- 四个入口（每日挑战、关卡卡片随机、游戏库随机、游戏库单词）统一先进入 setup；setup 阶段**不调用** `createSession`、不调用 `recordGameStart`、不写 progress v2。
- setup 显示：单词（text / reading / meaning / level）、棋盘预览（只读渲染，不建 session）、slider + Easy / Default / Hard 刻度与当前值、生成状态行（箭头数 / 生成中 / fallback 提示）、Start 按钮。
- 生成未完成时 Start 不可用；预览区在新结果到达前显示「生成中」状态，不得让旧预览冒充新难度结果（旧结果可保留显示但必须带生成中标识，状态行明确标注）。
- 点 Start 才调用唯一的开局路径（`createSession` + `recordGameStart`），锁定 Level 对象、difficulty 与 seed。

## 3. 全局默认难度与单局状态

- settings 扩展：`DisplaySettings.defaultDifficulty`（0–100 整数，默认 50）。旧数据无此字段时自动补 50；`boardScale` 原样保留；非法值（NaN、非数字、越界）安全归一化；progress v2 完全不碰。
- Settings 面板（首页 ⚙ Settings）：默认难度 slider，修改即保存；单局 setup 内的调整只影响本局，不写 settings。
- 每进入一个新 setup，slider 初值 = 全局默认。

## 4. 生成、校验、replay、fallback

- 流水线（`src/app/difficulty-gen.ts`，纯函数，Worker 与主线程共用）：派生 seed → 映射参数 → `generateLevel` → `validateLevel` → `replay` → 返回 `{ level, arrows, params }`；任一门禁失败返回失败结果。
- 生成尝试上限收束（maxAttempts ≤ 20,000），避免饱和 mask 上无意义地烧尝试次数；实测见 §6。
- fallback：生成失败 / 超时 / Worker 不可用且主线程亦失败时，选箭头数与目标最接近的预生成 variant（已经过 M5b 全量校验），setup 状态行明确显示「已降级」提示与实际箭头数；fallback 的关卡同样在 Start 后锁定。

## 5. Worker、debounce、缓存、旧请求

- 生成在 Web Worker 中执行（`src/app/gen-worker.ts`，Vite module worker）；Worker 构造失败或消息通道异常时自动降级为主线程内联执行同一流水线。
- 请求超时 5,000 ms：超时按生成失败处理（走 fallback），迟到结果丢弃。
- debounce 180 ms：拖动中只更新数值标签，停顿后才发出请求。
- 缓存：按 `wordId + difficulty + attempt` 缓存已验证结果（上限 60 条，FIFO 淘汰）；命中时立即展示。
- 旧请求隔离：单调递增序号（latest-only gate），旧序号结果只进缓存、绝不覆盖当前预览。

## 6. 自动化测试、浏览器验收与性能验收

自动化测试（Vitest）：
- settings 迁移：旧数据补 50、boardScale 保留、非法值归一化、round-trip；
- 难度映射：锚点插值、单调性、参数边界、按词锚点差异；
- seed 派生：同输入同 seed、不同难度不同 seed；
- 生成确定性：同 word+difficulty 两次生成 Level 深比较一致；
- 难度趋势：样本词在 d=10 / 50 / 90 的箭头数呈上升趋势；
- 门禁：validate 失败 / replay 失败的结果被拒绝（注入损坏流水线验证）；
- fallback 选择：最接近箭头数、fallback 标记正确；
- 预览控制器：debounce 合并、缓存命中、旧结果不覆盖、Worker 失败降级、超时降级；
- 流程源码守卫：setup 路径不出现 `createSession` / `recordGameStart`（沿用 ui-language 式源码扫描）；
- public/masks 与 data/masks 全量一致。

浏览器验收（本地 build + 无头 Chrome，桌面 1280 与移动 360/390/430）：
- 首页 → Settings 改默认难度 → 进入 setup 初值继承；单局改难度不影响默认值；
- setup 拖动 slider：预览箭头数随难度增减、状态行同步；Start 前 store 无开局记录，Start 后 gamesPlayed +1；
- 输局 Retry：关卡布局与难度与本局完全一致（箭头数与 solution 一致）；
- 生成性能：记录样本词在 d=0/50/100 的生成耗时（Worker 内计时回传），报告 p50/最大值。

性能预算假设（尚非实测结果）：目标 ≤30 箭头时争取 1–6 ms；饱和区（目标 50+、小 mask）暂按 100–180 ms 作为压力测试预算。该区间来自算法复杂度预估，不是已执行的 benchmark。必须在本阶段实际运行 Node / Worker 基准并报告 p50、p95、最大值；移动端不得用 3–5 倍估算冒充真机测量。采用 Worker + 尝试上限 + debounce 是防止主线程阻塞的工程保护，不代表已达到性能目标。

## 7. KanjiVG 笔顺审计子阶段（独立，不集成）

交付 `docs/kanjivg-audit.md`，只审计不写集成代码。当前审计报告已建立：525 个 playable 词共 539 个唯一字符（498 汉字 + 41 假名），固定 KanjiVG r20250816 文件覆盖 539/539；映射到 40×36 与游戏顺序语义仍未验证：
1. 数据源与许可证原文核对（仓库、固定版本/commit、attribution 要求）；
2. 对本项目 525 playable 词全部字符（汉字 + 假名）的覆盖率实测与缺失清单；
3. 多字词、假名、生僻字、无数据字符的处理方案；
4. SVG stroke path → 40×36 网格 / 箭头路径模型的映射设计与方向、顺序验证方法；
5. 数据体积、运行时与构建方式评估（全量 vs 本项目字符子集）；
6. 明确结论：哪些字符可声称真实笔顺、哪些只能用普通低难度关卡且不得冒充笔顺教学。

## 不做

- 不改箭头规则、lives、hint、click-to-clear 语义；不改 progress v2 schema；不改词库、音频与许可证资产（KanjiVG 数据本阶段不引入仓库）；
- 不动 CI workflow（D-009）；不合并 PR；不部署 Production。


## 8. 产品范围隔离（2026-12-03 更新）

长期产品想法统一登记在 `docs/PRODUCT-IDEAS.md`，总体路线见 `docs/ROADMAP.md`。本 I18 分支不得顺手实现以下事项：
- 放大英文释义、增加 furigana / Romaji（后续独立 UX 任务）；
- Custom Vocabulary 导入；
- 动态词义图片 API；
- M8 世界地图/冒险视觉重设计；
- Farming Mode / 种菜玩法。

本任务只完成连续难度、setup/preview/Start、默认设置、Retry 锁定、生成校验与性能、KanjiVG 审计等原定范围。真实笔顺种菜玩法仍受 §7 的数据映射和顺序交互门禁约束。完成 I18 后再按 `docs/PRODUCT-IDEAS.md` 的顺序逐项立项。

## 9. 实施结果（2026-12-03）

- **主功能已完成**：四入口（每日 / 等级 / 词库随机 / 词库指定词）统一先进 setup；slider 0–100 连续映射（锚点 = 该词三个预生成 variant 的箭头数，50 = 中位 variant，0 → lo×0.55，100 → hi×1.2，目标夹在 [8, 130]；minLen / maxLen / turnProbability 同步插值）；确定性 seed = FNV-1a(`i18-v1|wordId|difficulty|attempt`)。
- **门禁**：生成结果与 fallback variant 都必须通过 `validateLevel(level, mask)` + solver `replay` 才可展示（fallback 在 PreviewController 内逐个复验后按箭头数最接近目标挑选）；fallback 在 setup 状态行与游戏内均显式标注。
- **性能实测**（本机 Node，管线直测，每组 20 次）：小 mask 学校（n5-0159）d=50 p50 63.5 ms / p95 163.4 ms；大 mask 趣（n1-061df73f89）d=50 p50 276 ms / p95 353 ms；d=0 均 ≤ 5 ms p50。全部样本 20/20 通过验证。运行时生成在 Web Worker 中执行（5 s 超时 → 终止并重建 → inline 兜底），主线程不阻塞；尝试上限 20,000。
- **饱和说明**：小 mask 在高难度下箭头数会平台化（如 学校 d=100 实测 42 个 < d=50 的 50 个目标趋势），状态行始终显示实际箭头数，不虚报。
- **测试**：Vitest 177 项全过（23 文件）；typecheck、lint、production build 均过。浏览器实测（本地 dist + headless Chrome）：Settings 设默认 70 → 持久化且 boardScale 保留 → setup 继承 70 → setup 期间 gamesPlayed=0 → 拖到 10 重新生成（26 < 36 箭头）且生成中 Start 禁用 → Start 后 gamesPlayed=1 → 失败 Retry 后棋盘渲染签名与原局完全一致（同布局）→ 360/390/430 无横向溢出。控制台唯一 404 为 favicon（既有现象，与 I18 无关）。
- **KanjiVG**：审计完成（`docs/kanjivg-audit.md`），未集成任何笔顺数据；Easy 不声称真实笔顺。
- **已知保留项**：真机（Android/iOS）音频与手感验收仍为产品负责人事项（自 M3 起 Pending）；CI 无 build 步骤（D-009，产品负责人网页端处理）。
