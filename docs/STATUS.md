# STATUS — 当前进度

> 谁最后动手，谁更新这个文件。保持简短、保持最新。

**最后更新**：2026-12-02（M6 已完成，PR #16 待最终合并；M5c PR #14、路线图 PR #15 已合并）

## 当前阶段

**M5c 已完成并合并（PR #14，2026-12-02，Squash merge，main merge commit `144c9b4a416cec3f8180899781cb986efcd5ec50`）**：欢乐首页、个人游戏库、每日挑战、通关后的掌握选择、成就收藏、v1→v2 存档迁移。第二轮审查修复了不可玩词迁入和损坏 v2 覆盖风险；126 项测试、typecheck、lint、build 通过，GitHub Actions CI 成功。iOS Safari 与 Android/iOS 真机音频尚未验收。详见 `tasks/M5c-game-library-daily-achievements.md` 与 PR #14。

**M5b 已完成并合并（PR #13，main `3c07c49`）**：N1–N5 每级 105 个真正可玩词，共 525；每个词通过词条、音频、mask、3 个 seed 关卡校验。详见 `docs/m5b-report.md`。

**M5a 已完成并合并（PR #12，main `aeeaaeb`）**：OpenJLPT 固定版本 N1–N5 全量词表，共 7,811 词；稳定 ID、原始快照和离线可重复导入。详见 `docs/full-catalog.md`。

M0–M4c 均已完成并合并。历史实现细节保留在对应任务文件与 Git 历史中。

**M6 已交付（PR 待审查，2026-12-02）**：英文优先 + 极简文案。`src/app/main.ts` 全部玩家可见文案（首页、每日挑战、游戏库、成就、游戏页、通关遮罩、About、空状态、aria 标签）译为简洁英文并删减解释性段落与冗余计数（如等级卡不再展示收录数，只留 playable 与在库数）；日语词汇与假名读音保持不变，释义为英文。功能、规则、音频、存档 schema 与迁移行为零改动。新增 `tests/ui-language.test.ts` 回归守卫（main.ts 零 CJK + 关键英文标签断言）；全套 129 项测试通过。无头 Chrome 实测桌面与移动端（390 宽无溢出）全流程：首页、游戏库、真实通关后的英文三选择遮罩、成就空状态、About。任务书：`tasks/M6-english-minimal-ui.md`（PR #15 已合并）。

## 产品方向

产品定位为 **English-first Japanese vocabulary puzzle adventure game**：
- 游戏优先，学习自然发生在游玩中。
- 玩家界面全英文；日语词汇与假名保留日文，释义使用英文。
- 文案极简，减少说明段落、重复标题和无助于决策的统计。
- 视觉方向明亮、友好、有游戏感；世界地图与冒险路线留待 M8。
- 不改箭头解谜核心规则，不以地图等装饰性工作阻塞核心交付。

## 下一步（按顺序）

1. **M6 — English UI & Minimal UX**：已实现并提交 PR #16；129 项测试、typecheck、lint、build 与 GitHub Actions CI 通过，待最终合并及部署验收。
2. **M7 — Core Gameplay & Release Readiness**：M6 后拆成任务，完成 N1–N5 实际玩法质量审计、存档连续性、生产环境验收和 Android Chrome / iOS Safari 真机音频检查。
3. **M8 — Game World Visual Redesign**：后续探索世界地图、N5–N1 区域、冒险路线、奖励与庆祝反馈。暂不开发，先在 M6/M7 完成后做原型和产品确认。

## 发布验收遗留事项

- M5c 合并后的生产部署与主要流程公网核验。
- Android Chrome / iOS Safari 真机音频检查；未实测不得标记通过。
- 本地浏览器存档目前不支持跨设备同步；本阶段不引入账号或云端同步。

## 相关文档

- 总体路线：`docs/ROADMAP.md`
- M6 任务：`tasks/M6-english-minimal-ui.md`
- 产品体验：`docs/PRODUCT-EXPERIENCE.md`
- 核心设计：`docs/DESIGN.md`
