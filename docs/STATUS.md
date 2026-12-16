# STATUS — 当前进度

> 谁最后动手，谁更新这个文件。保持简短、保持最新。

## 2026-12-16 — P1 功能栈正式合并发布（产品负责人 symbi 授权）

整栈已合并进 main 并部署 Production：https://remember.symbi21.workers.dev （bundle `index-BTy0pPZF.js`，与 PR #27 预览构建一致）。

合并顺序与结果：
1. PR #20 Adjustable Arrow Difficulty — Squash `3bc574f`
2. PR #22 Responsive Mobile Web + PWA — Squash `2bdbb4c`
3. PR #24 UX Readability / Zoom / Ray Preview — 合并 `4244b92`（style.css 冲突按 A+ 中和：冲突处对齐 main 值 + 覆盖规则保留可读性值，最终 style.css 与 #27 版逐字节一致）
4. PR #25 Kana Flythrough / Direct Play / Three Difficulty Tiers — 合并 `8c45dbb`
5. PR #26 Expand Playable Catalog to 6,411 — 合并 `1db9b07`（含已并入其分支的 PR #27 Romaji `47f92a8`）

发布后抽查（2026-12-16）：首页 200；word-data 分片 shard-0000/0284/0801 均 200；glyph PNG 200；audio manifest 3,129 assets / 3,129 wordAudio，录音 mp3 抽查 200 audio/mpeg；manifest.webmanifest、sw.js、PWA 图标 200。真机 PWA 安装、Android/iOS 音频、存档连续性待产品负责人真机确认，不以自动检查代替。

背景决定（2026-12-15）：笔画上色归属修复阶段性验收通过，已知小问题不阻断；开发策略为功能优先、阶段性验收、小步独立 PR + Preview。Romaji 已知边缘：こんにちは 显示 konnichiha，记录不阻断。

下一阶段：先真实用户反馈（同事直接使用，区分 Bug / 体验优化 / 新功能），然后路线图 P2 自定义词表导入（CSV/JSON 格式定义、与 JLPT 词库和 progress v2 隔离、资产校验门禁、独立 PR）。M8 世界地图仍为远期。

---

## 历史记录（2026-12-03 前）

**最后更新**：2026-12-03（M7 已合并 PR #19 / main `c2897a2`；I18 Issue #18 在独立分支实施中；生产部署 SHA 与 Android / iOS 真机音频仍按 M7 RESULTS 待产品负责人核验）

## 当前阶段

**M6 已完成并合并（PR #16，2026-12-03，Squash merge，main commit `abd725b1259ceb2ff4c4c430387aeda48b5d4af5`）**：英文优先 + 极简文案。首页、每日挑战、游戏库、成就、游戏页、通关遮罩、About、空状态与 aria 标签均改为简洁英文；日语词汇 / 假名保留，英文释义保留；不改玩法规则、音频、存档 schema 或迁移语义。新增 `tests/ui-language.test.ts` 回归守卫。129 项测试、typecheck、lint、production build 均通过；PR head 的 push / pull_request CI 通过；main 合并提交的 GitHub Actions CI run #164 也已成功。Cloudflare PR Preview 已部署：[`a39c825b-remember.symbi21.workers.dev`](https://a39c825b-remember.symbi21.workers.dev)。正式生产部署版本仍需在 M7 中核实，不能以 Preview 代替生产验收。

**M5c 已完成并合并（PR #14，2026-12-02，Squash merge，main merge commit `144c9b4a416cec3f8180899781cb986efcd5ec50`）**：欢乐首页、个人游戏库、每日挑战、通关后的掌握选择、成就收藏、v1→v2 存档迁移。126 项测试、typecheck、lint、build 通过；iOS Safari 与 Android / iOS 真机音频尚未验收。

**M5b 已完成并合并（PR #13，main `3c07c49`）**：N1–N5 每级 105 个真正可玩词，共 525；每词关卡与授权音频经过构建校验。详见 `docs/m5b-report.md`。

**M5a 已完成并合并（PR #12，main `aeeaaeb`）**：OpenJLPT 固定版本 N1–N5 全量词表，共 7,811 词；稳定 ID、原始快照和离线可重复导入。详见 `docs/full-catalog.md`。

M0–M4c 均已完成并合并。历史实现细节保留在对应任务文件与 Git 历史中。

## 产品方向

产品定位为 **English-first Japanese vocabulary puzzle adventure game**：
- 游戏优先，学习自然发生在游玩中。
- 玩家界面全英文；日语词汇与假名读音保持日文，释义使用英文。
- 文案极简，减少说明段落、重复标题和无助于决策的统计。
- 视觉方向明亮、友好、有游戏感；世界地图与冒险路线留待 M8。
- 不改箭头解谜核心规则，不以地图等装饰性工作阻塞核心交付。

**I18 已完成待审查（GitHub Issue #18，分支 `feature/adjustable-arrow-difficulty`）**：连续难度映射、确定性 seed、generate → validate → replay 生成管线、Web Worker / inline transport、缓存 / latest-only / debounce、显式 fallback（fallback variant 同样复验）、settings.defaultDifficulty=50 兼容迁移、setup / preview / Start UI、全局 Settings 页面、Retry 锁定同一关卡均已实现。Vitest 177 项全过，typecheck / lint / build 通过；浏览器实测全流程通过（默认难度继承、Start 前不记开局、Retry 布局签名一致、360/390/430 无溢出）；生成耗时实测：大 mask d=50 p50 276 ms / p95 353 ms（Node 直测，运行时在 Worker 中不阻塞 UI）。KanjiVG 独立审计 `docs/kanjivg-audit.md` 已完成（CC BY-SA 3.0、覆盖 539/539），但 40×36 路径映射与顺序教学尚未验证，未集成、绝不宣称真实笔顺。任务文件 `tasks/I18-adjustable-arrow-difficulty.md` §9。

**M7 已交付并合并（PR #19，2026-12-03，Squash merge，main `c2897a2`）**：结果全文见 `docs/M7-RESULTS.md`。要点：525 词 / 1,575 关卡 / 音频映射独立复算与仓库清单完全一致，异常 0；修复 seed 有放回随机（新增 `src/app/seed-pick.ts`，同词相邻两次必不同版式且剩余候选均匀随机，仅页面会话内记忆，不改存档 schema）；补音频 `play()` reject 测试；regenerate 抽样扩展覆盖 compact 参数路径；桌面 + 360/390/430 移动端浏览器全流程回归通过；生产站点经包哈希核验确认为 M6 构建（`index-DmXXD9hq.js`）；M7 分支 Preview 已对最终 head 实测通过（首页 + N5 开局 + 无控制台错误）。遗留：生产部署 commit SHA 待产品负责人在 Cloudflare Dashboard 核验；Android Chrome / iOS Safari 真机音频仍 Pending（自 M3 挂账）。

## 下一步（按顺序）

1. **I18 审查与合并**：独立 PR 已创建，等待产品负责人审查；合并与 Production 部署由产品负责人决定。
2. **KanjiVG 子阶段**：已完成来源和当前词库字符覆盖审计；后续只有在独立映射原型、几何验证和顺序教学门禁通过后，才考虑真实笔顺集成。
3. **M8 — Game World Visual Redesign**：I18 完成后再设计世界地图、N5–N1 区域、冒险路线、奖励与庆祝反馈。

## 发布验收遗留事项

- 确认 main 最新提交对应的 Cloudflare Production 部署；PR Preview 不等同于 Production。
- 生产网页主流程：首页、游戏库、每日挑战、启动关卡、通关、成就与刷新后的存档连续性。
- Android Chrome / iOS Safari 真机音频检查；未实测不得标记为通过。
- 本地浏览器存档目前不支持跨设备同步；本阶段不引入账号或云端同步。

## 相关文档

- 总体路线：`docs/ROADMAP.md`
- M6 任务：`tasks/M6-english-minimal-ui.md`
- M7 任务：`tasks/M7-core-gameplay-release-readiness.md`
- 产品体验：`docs/PRODUCT-EXPERIENCE.md`
- 核心设计：`docs/DESIGN.md`


## 已记录的后续产品计划

长期想法与排序已归档至 `docs/PRODUCT-IDEAS.md`，总体路线同步见 `docs/ROADMAP.md`。这些都不混入 I18：

1. I18 完成后，优先做词汇信息可读性：英文释义放大并强化层级；日语读音/振假名清楚呈现；增加 Romaji。
2. 再做 Custom Vocabulary：支持导入用户自己的词表，先定义 CSV/JSON 格式；与 JLPT 标准词库、现有 progress v2 隔离。
3. 研究动态词义图片 API：先核实授权、署名、配额、费用、缓存规则和稳定性，不先接入、不默认永久保存 URL。
4. M8 探索世界地图与 N5–N1 冒险区域。
5. 保留未来 Farming Mode 想法：按真实笔顺逐笔种植/生长蔬菜，并在动作中播放词语发音。必须先通过真实笔顺数据映射与严格顺序交互验证；目前 KanjiVG 审计尚未证明 40×36 映射可行，不能把普通箭头关卡称作真实笔顺。

当前执行顺序仍是先完成 I18；以上均为独立后续任务，不得扩大当前分支范围。
