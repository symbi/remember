# M7 结果 — 核心玩法质量审计与发布验收

> 执行日期：2026-12-03。基线：main `7d30097`（M6 已合并，PR #16 merge `abd725b`）。
> 状态标记：✅ 已验证 / ⏳ Pending（未执行或缺证据） / ❌ 异常。
> 原则：未实际执行的项目一律标 Pending，不推断通过；真机音频不用无头浏览器或模拟器冒充。

## 工作包 A — 可玩目录与关卡完整性 ✅

独立审计（不依赖 M5b 报告数字，从仓库文件重新计算；脚本为一次性审计脚本，命令见下）：

| 项目 | 结果 |
|---|---|
| playable 词条（`data/words/playable.json`） | 525（与文件头 total 一致），唯一 ID 525，无重复 |
| 每级词数 | N1 105 / N2 105 / N3 105 / N4 105 / N5 105 |
| `playable-index.json` | 525 条；与完整 manifest 的 level/text/reading/meaningEn/audioAssetId 逐字段比对，不一致 0 |
| 关卡文件（`public/levels/*.json`） | 525 个；mask 文件（`data/masks/*.json`）525 个；缺失 0；孤立文件 0 |
| 关卡实例总数 | 1,575（每级 315）；每词恰 3 个 seed（1/2/3），每级每 seed 各 105 次 |
| seed 异常 | 0（manifest 登记的 seed 与箭头数与关卡文件逐词一致） |
| 箭头数范围 | 30–100（登记值与文件实测一致） |
| 路径引用 | manifest 的 `levelsFile` / `mask` 路径与实际文件全部对应，不一致 0 |
| 音频 manifest | 525 assets / 525 wordAudio 映射；无映射缺失 0；指向不存在 asset 0；assetId 与 playable 登记不一致 0；全部 asset 带 sha256 |
| 声线分布 | male 10（历史 MVP10）/ unknown 515（按 D-020，不重新分类） |
| 词条与目录比对 | 525 词逐词与 N1–N5 catalog 的 text/reading/meaning_en 比对，不一致 0 |

全量关卡验证复用现有测试（未另造审计实现）：`tests/playable.test.ts` 对全部 1,575 个关卡实例执行 `validateLevel` + solution 重放 + mask 严格格式 + 箭头数 ≥30 + seed 唯一性，全套通过（见下「自动化测试」）。

审计命令（本地一次性脚本，读取 playable.json / playable-index.json / public/levels / data/masks / public/audio/manifest.json / data/words/n*.json 交叉计算）：输出与上表一致，异常项全部为 0。

### seed 选择问题（已修复）

- 问题：`startGame()` 原用 `variants[Math.floor(Math.random() * variants.length)]` 有放回随机，同一词连续重玩有 1/3 概率重复同一版式，与 `docs/PRODUCT-EXPERIENCE.md`「重复挑战时选不同 seed」不一致。
- 修复：新增 `src/app/seed-pick.ts`（`pickVariantIndex` 纯函数 + `VariantPicker` 按词记忆上次 index）；后续选择先**排除上次 index、再在剩余 variant 中均匀随机**（首次为全体均匀随机），保证多 variant 时相邻两次必不同且剩余候选等概率——避免「掷到重复再顺移」造成的条件概率倾斜（该倾斜由产品负责人在 PR #19 收尾检查中指出，已按建议改法修正）；单 variant 恒为 0。`startGame()` 改用该 picker。
- 范围：不改变关卡内容、箭头规则、solver、生成算法；**不改变 localStorage v2 schema**——记忆仅存在于页面会话内（内存 Map）。跨刷新持久化 seed 历史需要新增存储设计，已按任务书要求仅在此报告，不擅自实现。
- 测试：`tests/seed-pick.test.ts` 10 项（3 seed 连续选择不相邻重复、排除后映射顺序、每 lastIndex × 全桶永不重复、1,000 点等距扫描下剩余候选严格各半的均匀分布、rng 边界、单 seed、lastIndex 越界、切换不同 wordId 互不影响）。

### regenerate 抽样评估（已扩展）

- 现状：全量验证已覆盖全部 1,575 关卡；regenerate 确定性测试原抽样为每级第一个词（5 词 × 3 seed）。
- 发现：431 个 default 参数词 / 94 个 compact 参数词，而原抽样 5 个词**全部是 default 参数**，compact 生成路径（minLen/maxLen/turnProbability 不同）零再生覆盖。
- 处理：抽样扩展为每级「第一个词 + 第一个 compact 词」（共 10 词 × 3 seed = 30 个关卡实例），超时上限相应提高。全量再生（1,575 个）在 CI 中不可行（生成耗时），且确定性是生成器代码路径属性（种子 RNG、无运行时随机，core 层有守卫测试），抽样 + 全量校验的组合足够。

## 工作包 B — 游戏主流程与移动端布局 ✅

本地 production build + 无头 Chrome 自动化回归（两轮脚本，共 47 项断言；关卡经 seed-1 拦截确定性求解）。除下述说明外全部通过，**全程零真实页面错误**（唯一的 404 是本地静态服务器的 `/favicon.ico` 请求，应用本身无此资源引用，生产环境由 Cloudflare 提供默认处理，不计为应用错误）。

| 流程 | 结果 |
|---|---|
| 首页首次加载（种子池 10 词）、每日挑战 5/10/20 切换、Play / Continue、Reroll | ✅ |
| 游戏库 Add all 等价操作（Random +10：池 10→20）、Remove（20→19） | ✅ |
| Pick words + Search：按词面检索（「勝つ」→ 105 available 收窄为 1）；按英文释义 "water" 检索 N4 返回 0 条——经核对该级可加入词中确实无此释义，属真实结果非故障 | ✅ |
| N1–N5 各级卡片均可启动真实 playable 词并加载关卡 | ✅（5/5） |
| 被阻挡箭头点击扣 1 滴（3→2）；提示按钮无错误；同一空格高频连点 5 次不丢命、不报错 | ✅ |
| 失败（水滴耗尽）→「Out of drops…」→ Try again 恢复 3 滴 | ✅ |
| 通关 → 三选择语义逐项验证：Keep practicing（开下一局、不归档）/ Decide later（不归档、词留池）/ I remembered it（归档、移出池） | ✅ |
| 成就页：Listen、Restore all（归档 1→0、词回池） | ✅ |
| **Practice again 的实际语义**：点击后把词**恢复到游戏库**（成就移除、回池、Played/Cleared 历史完整保留，池卡显示 `Played 2 · Cleared 1`），不是直接开局——与 M5c「恢复练习」设计一致，属既定行为。仅记录观察：按钮文案与动作的对应关系可由产品负责人在后续版本评估，M7 不擅自更改 | ✅ 已验证（语义如左） |
| About & credits（OpenJLPT / Tofugu 署名完整） | ✅ |
| 刷新页面后 pool / achievements / daily 快照逐字一致 | ✅ |
| 移动 viewport 360 / 390 / 430 与桌面 1280：首页与游戏页均无横向溢出（scrollWidth == innerWidth），遮罩对齐（通关遮罩与棋盘框体重合） | ✅ |

截图（桌面 + 移动，共 15 张）：随 PR 以 ZIP 链接提供（PNG 无法经 GitHub 连接器推送，同 M5c/M6 先例）。

## 工作包 C — 音频可靠性

- manifest → wordAudio → asset → 文件映射：工作包 A 已全量核对（525/525，sha256 齐全）；`tests/playable.test.ts` 对每个实际音频文件做 bytes + sha256 校验，`pretest`/`prebuild` 下载脚本对已存在文件做同样的双重校验，缺失/损坏响亮失败。
- 新增测试：`play()` Promise reject —— 失败只产生警告（`[audio] playback failed`），不抛错、不崩溃，且**不**触发 speechSynthesis 兜底（兜底语义保持不变：仅用于无录音的词）；reject 后播放器仍可正常播放下一个词。原有覆盖保留：正常播放、连续打断、预加载、缺词、manifest 获取失败、音效解锁。
- 真机验收：⏳ **Pending product-owner check**（无真实设备证据；清单见文末）。

## 工作包 D — 存档与连续性 ✅（自动化部分）

已有测试覆盖（M4b/M5c 遗产，M7 全量复跑通过）：

- v1 → v2 迁移：gameProgress（含内部 session 状态）逐字保留；mastered → achievements、learning → gamePool **仅限 playable 词**，不可玩词的标记逐字保存在 `orphans.reviewStatus`；未知 ID 进 orphans；MVP10 未分类词种子入池（含全新安装）。
- 幂等与防覆盖：已有 v2 时不重跑迁移；v1 key 永不修改/删除；v2 写入失败时 v1 完好。
- 损坏 v2：先逐字备份到 `remember.progress.v2.corrupt`，备份成功后才允许恢复覆盖；备份失败仅内存恢复。
- 状态边界：gamePool / achievements / dailyChallenge / gameProgress 独立；通关不改掌握状态（D-010），只有显式「I remembered it」归档；每日挑战同日快照稳定、完成=当日实际通关（每词一次）。
- 浏览器回归中的刷新连续性检查见工作包 B。

## 工作包 E — 正式部署与生产网页验收

- 正式 URL：https://remember.symbi21.workers.dev
- **生产包身份已核验（2026-12-03，curl 直取）**：生产首页加载的 JS 包为 `assets/index-DmXXD9hq.js`（166,552 字节）——与 M6 合并构建的本地产物同名同哈希（`index-DmXXD9hq.js`，166,550 B，gzip 48.3 KB；2 字节差异为部署管线元数据级差异，文件名内容哈希一致即同一构建产物）。包内含 M6 英文 UI 字符串（`Daily Challenge` 等）与 `remember.progress.v2` 存档代码。结论：**生产运行的确是 M6 合并后（`abd725b`）的构建**，不是旧部署，也不是 PR Preview。（`7d30097` 仅文档提交，不改变应用包。）
- 生产页面流程（2026-12-03，云端浏览器实访）：首页与本地 M6 构建逐字一致（Daily Challenge 主卡、My Library 10 to practice、五级卡 `105 playable · N in library`、页脚本地存档提示）；点 N5 卡 Play 成功进入游戏（今日 · きょう · today，棋盘箭头、水滴命数、提示按钮、缩放控制均正常渲染）。
- ⏳ 生产部署的确切 commit SHA：包哈希已证明生产内容与 `abd725b` 构建一致，但部署记录层面的 commit 标注 Muse 无 Cloudflare Dashboard 登录态无法读取，**待产品负责人在 Dashboard 核验**：Workers & Pages → remember → Deployments，确认最新生产部署的 commit 为 main 的 `abd725b`（M6 合并）或其后的文档提交 `7d30097`（仅文档，不影响应用包），并记录部署时间。不得把 PR Preview（`https://a39c825b-remember.symbi21.workers.dev`）当作生产证据。

## 自动化测试（本 PR 最终状态）

- 本地：typecheck ✅ / lint ✅ / **tests 141 项全过**（基线 129 + seed-pick 10 + audio reject 2；含 1,575 关卡全量校验与扩展后的 regenerate 抽样 30 个实例）。
- **GitHub Actions CI（Run #179，对 head `8092b77`）**：completed / success，job 步骤为 `npm ci`、`npm run typecheck`、`npm run lint`、`npm test`，全部成功（产品负责人独立核对）。注意：当前 `.github/workflows/ci.yml` **不含** `npm run build` 步骤——这是 CI 配置缺口（workflow 文件按 D-009 只能由产品负责人经网页端修改，建议后续补上 build 步骤），不影响本节下一条的本地构建证据效力，但两者不得混同。
- **Production build（独立本地验证，非 CI 证据）**：本 PR 最终代码本地执行 `npm run build` 成功，主包 `index-C92A4lJM.js` 166.87 KB / gzip 48.45 KB，`dist/wrangler.json` 含 `previews` 配置。此前 head `8092b77` 的本地构建同样成功（166.82 KB）。
- **本 PR 代码最终 head `22741da` 的 CI**：Run #180（push）与 Run #181（pull_request）均 completed / success（步骤同 #179）。其后的提交仅为 RESULTS/STATUS 文档同步，其 CI 结果见 PR 描述。
- **Cloudflare 分支 Preview（实测，2026-12-03）**：Workers Builds 构建成功；Preview URL `https://muse-m7-release-readiness-remember.symbi21.workers.dev` 实际打开验证：首页与 M6/M7 界面一致（N5 卡 `105 playable · 10 in library`），点 N5 Play 成功进入游戏（薄い · うすい · thin; weak，棋盘箭头、水滴、提示与缩放控件正常），**浏览器控制台无错误**（对 head `22741da`，Build ID `2e79e494-349e-4ce9-8ccb-d93ff5644d12`）。
- **最新 Preview 部署（对最终 head `6829b79`，2026-12-03）**：Deployment ID `2ceb91f3-6742-4dd8-8c6d-c6556d251836`，commit `6829b79`（产品负责人经 Dashboard 核对），版本 URL `https://2ceb91f3-remember.symbi21.workers.dev`。实测：该 URL 返回 200 且所载 JS 包为 `index-C92A4lJM.js`（与最终代码本地构建同哈希，curl 直取核验）；实际交互测试中首页正常加载（Daily Challenge / My Library / Achievements / 五级卡与本应用一致），两次点 N5 Play 均成功进入游戏（置く · おく · to put；秋 · あき · autumn；棋盘箭头、水滴命数、提示与缩放控件齐全），**无控制台错误或失败请求**。此为分支 Preview 证据，不替代生产验收（生产核验见工作包 E）。

## 真机检查清单（产品负责人填写）

| 字段 | 内容 |
|---|---|
| 设备型号 | （如 Galaxy S26 / iPhone 型号） |
| OS 版本 | |
| 浏览器版本 | （Android Chrome / iOS Safari） |
| 测试日期 | |
| 步骤 1 | 打开正式 URL，点任意 Play 进入游戏（首次手势解锁音频） |
| 步骤 2 | 连续点击数个箭头，确认每个飞出箭头都朗读单词 |
| 步骤 3 | 通关后点 Listen 再听一次读音 |
| 步骤 4 | 切到后台再回来，继续游戏并确认音频正常 |
| 步骤 5 | 重新打开页面，确认进度/游戏库/成就保留且音频仍可播 |
| 音频结果 | ⏳ Pending |
| 异常与截图 | |

## 问题列表

| # | 问题 | 级别 | 状态 |
|---|---|---|---|
| 1 | seed 有放回随机，重玩 1/3 概率重复版式 | 体验缺陷 | ✅ 已修复（seed-pick） |
| 2 | regenerate 抽样未覆盖 compact 参数路径 | 测试覆盖缺口 | ✅ 已扩展抽样 |
| 3 | 音频 `play()` reject 无测试覆盖 | 测试覆盖缺口 | ✅ 已补测试（实现本身已有 catch + 警告） |
| 4 | 生产部署 commit SHA 未核验 | 证据缺口 | ⏳ 待产品负责人 Dashboard 核验 |
| 5 | 真机（Android Chrome / iOS Safari）音频未验收 | 发布门槛 | ⏳ Pending（自 M3 起挂账） |
