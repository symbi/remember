# STATUS — 当前进度

> 谁最后动手，谁更新这个文件。保持简短、保持最新。

**最后更新**：2026-12-02（M6 已交付 PR 待审查：全界面英文 + 极简文案，功能与存档不变）

## 当前阶段

**M4c 已完成（PR #9 已 Squash 合并，2026-12-02，main `0f56ec9`）并已部署生产、核验通过**：生产核验证据（2026-12-02，Muse 云端核验）：公网 JS 包 `index-B0E9cnbY.js` 与本地 M4c 构建 MD5 一致（`213e5a7dd136797214496d93eb2f18e1`，274,410 字节）；公网首页实测 N1～N5 五卡、N5「收录 674 词 · 可玩 10 词」、进度面板与词库入口均正确；词库页「共 674 条」，每批 50 条 +「显示更多」、五个筛选与掌握状态下拉为 M4c 实际实现。学习首页（JLPT N1～N5 入口，仅 N5 可进、其余「准备中」；N5 点击随机进入可玩词游戏）、N5 词库浏览页（全部 674 条，搜索 + 五类筛选 + 分页渲染每批 50 条、掌握状态行内手动设置）、进度展示（收录/可玩/已体验/已通关/已掌握全部动态计算，含通关进度条）；游戏来源导航（首页/词库进出返回原页）。测试 83 项全过，浏览器实测全流程通过。详见 `tasks/M4c-home-library-progress.md`。
**M4b 已完成（PR #8 已合并，2026-12-02，main `b899489`）并已部署生产**：Cloudflare Production Build 已上线该版本（线上 manifest 为 v2、首页 JS 包与本地 M4b 构建同哈希 `index-DLu68P1w.js`）。内容：学习进度数据层——`remember.progress.v1` 版本化 localStorage（活动会话机制保证通关幂等）；`gameProgress` 与 `reviewStatus` 严格分开，通关不自动标记 mastered；音频 manifest v2，`audioAssetId` 与 wordId 解耦；词汇 metadata overlay。详见 `tasks/M4b-learning-foundation.md`。
**M4a 已完成（PR #7 已合并，2026-12-02，main `3289b415`）**：棋盘响应式放大（自动 fit + −/+/恢复默认，设置存 localStorage 版本化 key 并校验回退）、游戏页与遮罩显示英文释义；审查修复了桌面遮罩对齐（board-frame，遮罩与 Canvas 矩形差值实测 0）与分隔线居中；测试 50 项全过。详见 `tasks/M4a-board-display.md`。
**M3 已合并（PR #6，2026-12-01，main `3980bc8`）并已部署生产**（线上核验：`/audio/manifest.json` 与学校 MP3 均 200、字节数与清单一致，构建时自动下载在 Cloudflare 环境实证成立）：真实音频接入——Tofugu/WaniKani 旧发音库许可证核对结论为 **CC BY-SA 4.0**（原仓库 LICENSE 原文确认，第三方 CC BY 4.0 说法有误）；N5 覆盖率 459/674（68.1%，`docs/audio-coverage-n5.md`）；12 候选词基频判定后 10 个男声词入选 MVP（友達女声、今日不确定，排除），音频由构建/测试时按 manifest 从固定上游自动下载（不入库、不需手工上传），`public/audio/manifest.json` 已入库；`src/audio/audio-web.ts` 实现读音打断/预加载/缺失兜底与 Web Audio 合成音效（fly/wrong/win），选关页改列 MVP 10 词，新增 `#about` 署名页；测试 38 项全过。**未在真机验证**（Muse 无真机）：合并部署后请 symbi 在 Android/iPhone 上点箭头确认出声。
**M2 已合并（PR #4，2026-12-01，main `b7738c99`），并已通过 Cloudflare Workers Builds 成功部署到生产环境**（Worker `remember`，Version ID `2b4af328-bef3-412c-93c8-59ae365ca896`；正式网址 https://remember.symbi21.workers.dev ）。线上验收（2026-12-01）：首页/JS/CSS/字形 PNG 均 200 且 JS 与本地验证构建同哈希；选关 12 词与候选表一致；进入学校、提示高亮、点击可飞箭头飞出留点、返回换关无状态污染均在公网实测通过；全流程通关/扣命/重开/移动端触摸与旋转 resize 在同一构建的本地无头 Chrome 实测通过。内容：选关页 + Canvas 游戏页（蛇形飞出动画、抖动扣水、提示高亮、胜负遮罩）、`src/core/session.ts` 纯状态机、音频接口 + 空实现（M3 接真实音频）；审查修复了动画生命周期（`src/app/lifecycle.ts` 世代守卫 + 5 项回归测试，全套 24 测试）；同 PR 含 Cloudflare Vite 插件 + `wrangler.jsonc` 部署配置（PR #5 的独立配置分支因此被取代，可关闭）。截图 4 张 PNG 仍待 symbi 网页上传到 `docs/screenshots/`。注意：非生产分支的 Workers Builds check 仍为 0 秒失败（后台 Preview 设置问题），生产分支构建正常。M1b 已合并（PR #3）。M1b 已交付：OpenJLPT N5 词表 674 词（`data/words/n5.json`，固定 commit、原始数据已入库）；Noto Sans JP 字形 mask + 背景图 + 预览图；12 个候选词 × 3 seed 关卡全部可解且 ≥ 30 箭头。M1a 已合并（PR #2）。M1a 已交付 `src/core/` 的 rules / rng（mulberry32）/ generator（增量检环）/ solver + replay。M0 已合并（PR #1）。

## 已完成

- 玩法与视觉在聊天里做过可玩的原型（规则、配色、生成算法见 DESIGN 第 3 节；代码未入库）
- 设计规格 `docs/DESIGN.md` v0.2
- 协作机制：`AGENTS.md`、`STATUS.md`、`DECISIONS.md`、`REVIEW-CHECKLIST.md`、`IDEAS.md`
- 调研词表与音频的开源来源（DECISIONS D-005、D-006，`LICENSES.md`）
- **M0 项目骨架已完成并合并**（PR #1，squash 合并入 main）：Vite + TypeScript strict、Vitest、ESLint + Prettier、CI（typecheck/lint/test）、DESIGN 第 4 节目录、`src/core/types.ts` 基础类型、分层守卫（ESLint `no-restricted-globals` + 守卫测试，故意写入 `document.title` 时两者都失败，证据见 PR 描述）
- **任务已写好**：`tasks/M0` → `M1a` → `M1b` → `M2` → `M3`（顺序和依赖见 `tasks/README.md`）

## 下一版朋友试玩目标

原始 MVP（10 个 N5 词）已完成。面向朋友公开试玩的下一版门槛：N1、N2、N3、N4、N5 每一级至少 100 个真正可玩的词（至少 500 个），每个词都有可解关卡和可用授权读音；并完成个人游戏库、每日挑战和成就收藏的新体验。完整产品方向见 docs/PRODUCT-EXPERIENCE.md。

**M5a 已完成并合并（PR #12，2026-12-02，main `aeeaaeb`）**：OpenJLPT 固定 commit 的 N1–N5 全量词表已导入数据层（N1 3,070 / N2 1,778 / N3 1,659 / N4 630 / N5 674 = 7,811）：原始快照存 `data/raw/`，归一化数据 `data/words/n1.json` ～ `n5.json`，`source-ids.json` 给出全部项目 ID → OpenJLPT source ID 映射；N5 历史 ID 原样保留并逐条核对（word/reading/meaning 全一致），N1–N4 用「级别 + source ID」确定性 ID（D-017）；metadata 改为稀疏 overlay（只存 12 条人工整理记录，jlptLevel 取词条自身 level；主 JS 包回到 236,541 B / gzip 49,744 B）；导入脚本 `npm run import-catalog` 离线可重复、结果逐字节一致（词表导入只读本地快照；注意 M3 既有的音频下载钩子在音频文件缺失时仍会联网，那是 M3 的既有行为、非 M5a 引入）。详见 `docs/full-catalog.md`。

**M5b 已完成并合并（PR #13 Squash 合并，2026-12-02，main `3c07c49`）**：五级各 **105** 个真正可玩词、共 **525**（门槛为各 100 / 共 500）。每个可玩词同时通过四道门：M5a 词条有效；Tofugu 固定 commit 音频下载 + ffmpeg 完整解码 + 时长/大小合格 + bytes/SHA-256 登记（声线按 D-020：基频不能可靠确认说话人，除历史已确认的 10 个男声外其余 515 个标 unknown；历史资产原样保留）；mask 合格；3 个 seed 关卡全部 validateLevel（含 replay）且每关 ≥ 30 箭头。机器可审计清单 `data/words/playable.json` 由验证结果自动生成，五级漏斗与排除原因见 `docs/m5b-report.md`，代表性棋盘 preview 在 `docs/m5b-previews/`。关卡改按需加载（`public/levels/<wordId>.json`，进入单词才 fetch；首页实测 0 关卡请求），主 JS 包 raw 159,608 B / gzip 46,678 B（小于 M5a）。glyph PNG 改构建期生成（prebuild）。测试 105 项全过（含 1,575 个关卡逐个 replay 重算）。核心规则、`src/core/`、进度 schema 未动。

**M5c 已交付（PR 待审查，2026-12-02）**：欢乐游戏化改版。首页改为今日挑战主入口（默认 10 词，可选 5/10/20，进度条 + 开始/继续 + 重新抽取）、我的游戏库与成就收藏双入口、五张主题色冒险等级卡（收录/可玩/在库）；删除原「搜索全部单词」首页主入口与字典式词库页。个人游戏库（`src/app/library.ts` + 游戏库页）：每级可加入全部可玩词、随机 +10/+20、卡片式自己挑选（搜索辅助）、查看/移除、从库随机开局；只有 525 个 playable 可加入，成就词不进随机候选，等级随机开局自动入库。每日挑战（`src/app/daily.ts`）：只从游戏库抽词、本地日期快照、同日不变、跨天更新、显式重抽、完成按当天实际通关逐词计一次。通关遮罩三选择：继续练习 / 我已经记住了（唯一归档路径，D-010 不变）/ 稍后决定，并显示词、读音、释义与读音播放。成就收藏页：总数与分级计数、获得日期、游戏次数、单恢复与按级批量恢复、读音播放，恢复不删游戏记录。存档升级为 `remember.progress.v2`（`src/app/game-store.ts`，D-021）：gameProgress（含会话状态）/ gamePool / achievements / dailyChallenge / orphans 分开保存；v1 迁移规则——gameProgress 原样保留（未知 ID 入 orphans）、mastered→成就（不进游戏库）、learning→游戏库、未分类的 10 个 MVP 词默认入库；v1 键保留为备份、迁移幂等、写失败不覆盖原件。测试 126 项全过（新增迁移/游戏库/每日挑战 34 项；含 PR #14 审查修正：不可玩词的 v1 标记只入 orphans 不进游戏库/成就、v2 损坏先备份原文 `remember.progress.v2.corrupt` 再恢复）；本地构建 + 无头 Chrome 实测：迁移正确性、加入全部 N5、每日挑战真实通关两词并分别选「记住了」「稍后决定」、成就恢复、移动端 390×844 与 360×800 无横向溢出。主 JS raw 167,614 B / gzip 约 49.2 KB。iOS Safari 与真机音频仍未验收（无真机）。

**M6 已交付（PR 待审查，2026-12-02）**：英文优先 + 极简文案。`src/app/main.ts` 全部玩家可见文案（首页、每日挑战、游戏库、成就、游戏页、通关遮罩、About、空状态、aria 标签）译为简洁英文并删减解释性段落与冗余计数（如等级卡不再展示收录数，只留 playable 与在库数）；日语词汇与假名读音保持不变，释义为英文。功能、规则、音频、存档 schema 与迁移行为零改动。新增 `tests/ui-language.test.ts` 回归守卫（main.ts 零 CJK + 关键英文标签断言）；全套 129 项测试通过。无头 Chrome 实测桌面与移动端（390 宽无溢出）全流程：首页、游戏库、真实通关后的英文三选择遮罩、成就空状态、About。任务书在 PR #15（docs 分支）中，待其合并后本文件中的任务状态由大脑同步。

## 下一步（按顺序）

1. **M5c 审查与合并**：大脑审查本 PR 后由 symbi 授权合并；合并后生产自动部署，再核验首页/游戏库/每日挑战/成就收藏与旧存档迁移。
2. **公开试玩验收**：M5a～M5c 完成并部署后，核验五级入口和每级实际 playable 数量；在 Android Chrome / iOS Safari 做真实设备读音检查。
4. **并行待办**：symbi 完成 M3 原有 Android/iOS 真机音频验收（该历史事项仍未完成，不能标成已验收）。

## 卡点 / 待确认

- ~~Tofugu 音频的许可证到底是 CC BY 4.0 还是 CC BY-SA 4.0~~：已确认 **CC BY-SA 4.0**（2026-12-01，M3 于原仓库核对 LICENSE 原文）。
- ~~N5 里有不少纯假名词，箭头数量可能达不到 30~~：已解决（M1b，2026-11-30）——12 个候选词 × 3 seed 全部可解且 ≥30 箭头（食べる 用 compact 参数达 31–35），不再是当前阻断事项。
- GitHub Issue 弹窗在 symbi 的界面里无法使用，所以任务改放 `tasks/` 文件里。

## 交接备注

- 原型代码没有放进仓库（是聊天里的单文件 demo）。M1/M2 由 Muse 按 DESIGN 第 3 节的算法描述重写，不要求复刻原型代码。
- 音频我（Claude）在聊天环境里无法联网下载或合成，所以音频准备交给 Muse（M3）。
