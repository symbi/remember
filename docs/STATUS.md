# STATUS — 当前进度

> 谁最后动手，谁更新这个文件。保持简短、保持最新。

**最后更新**：2026-12-03（M6 PR #16 已 Squash 合并；M7 发布验收任务已定义，等待 Muse 执行）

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

## 下一步（按顺序）

1. **M7 — Core Gameplay & Release Readiness（当前阶段）**：任务文件 `tasks/M7-core-gameplay-release-readiness.md` 已准备。先只读审计 N1–N5 playable / levels / seeds 与资产一致性，再检查重复游玩、存档迁移、音频与响应式主流程，最后核实 Cloudflare Production 和 Android Chrome / iOS Safari 真机音频。交付 `docs/M7-RESULTS.md` 和带证据的 PR。
2. **M8 — Game World Visual Redesign**：后续探索世界地图、N5–N1 区域、冒险路线、奖励与庆祝反馈。暂不开发，先完成 M7，再做原型和产品确认。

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
