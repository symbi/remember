# tasks — 派给 Muse 的任务

> 任务放在仓库文件里（不依赖 GitHub Issue 界面）。大脑写任务、审查 PR；Muse 按顺序做。

## 原始 MVP（已完成）

10 个 N5 单词可在网页上玩：汉字作棋盘背景，箭头沿笔画排列；点击可飞出的箭头会朗读单词；每关保证可解。关卡离线生成，音频为预置授权录音。

## 历史里程碑 M0–M6

| 阶段 | 内容 | 状态 |
|---|---|---|
| M0–M4c | 项目骨架、规则/求解器、词表与关卡、网页游戏、音频、棋盘适配、学习数据层、学习首页 | 已完成并合并 |
| M5a | N1–N5 完整 OpenJLPT 参考词表（7,811 词）、稳定 ID 与迁移 | 已完成（PR #12） |
| M5b | 每级至少 100 个真正可玩词 | 已完成（PR #13；每级 105，共 525） |
| M5c | 游戏化首页、个人游戏库、每日挑战、通关后的掌握选择、成就收藏、v2 存档 | 已完成（PR #14） |
| M6 | 全站英文 UI、极简文案、保留所有核心功能 | 已完成（PR #16，2026-12-03 Squash merge） |

## 后续总路线

产品方向与阶段边界以 [`docs/ROADMAP.md`](../docs/ROADMAP.md) 为准。

| 顺序 | 阶段 | 任务文件 | 内容 | 依赖 | 状态 |
|---|---|---|---|---|---|
| 1 | M7 | [M7-core-gameplay-release-readiness.md](./M7-core-gameplay-release-readiness.md) | N1–N5 playable / level / seed 审计、重复游玩、音频、存档连续性、桌面 / 移动端、生产部署与真实设备发布验收 | M6 | **已完成并合并（PR #19）** |
| 2 | I18 | [I18-adjustable-arrow-difficulty.md](./I18-adjustable-arrow-difficulty.md) | 连续难度 slider + setup/preview/Start 流程、确定性运行时生成与 fallback、全局默认难度设置；KanjiVG 笔顺独立审计子阶段（报告 `docs/kanjivg-audit.md`，GitHub Issue #18） | M7 | **当前任务：实施中** |
| 3 | P6 — Mobile Web + PWA | [PWA-mobile-web.md](./PWA-mobile-web.md) | 手机响应式体验、PWA manifest/icons、安装与 standalone 启动、Service Worker 缓存/更新策略 | I18 | **已批准；独立分支基于 I18 并行实施，I18 后合并** |
| 4 | Custom Vocabulary | 同上任务文件中的数据原则；具体导入功能另立任务 | 本地个人词库 TXT/CSV/JSON 导入与导出；不强制账号/云端 | PWA / mobile web 可先行，但不是强依赖 | **已确认方向；待独立任务** |
| 5 | M8 | —（M7 后定义） | 世界地图、N5–N1 冒险区域、关卡路线、奖励与庆祝反馈的视觉重设计 | M7 | 未来规划，暂缓 |

## PWA 与个人词库后续任务

- PWA 实施任务：[`PWA-mobile-web.md`](./PWA-mobile-web.md)，已获产品负责人批准，等待 I18 完成后开工。
- Local-first 个人词库原则：[`mobile-pwa-local-first.md`](./mobile-pwa-local-first.md)。TXT/CSV/JSON 导入导出另立任务，不与 PWA 基础安装混做。
- 当前不开发 Android/iOS 原生 App；Capacitor 仅为未来按需选项。

## 公开试玩 / 发布验收遗留事项

- M7 已合并（PR #19）；审计与 Preview 证据见 `docs/M7-RESULTS.md`。
- M7 仍保留生产部署 SHA 与 Android Chrome / iOS Safari 真机音频的待核验项；未实测不得标记通过。
- Android Chrome / iOS Safari 真机音频检查仍未完成；未实测的设备不得标记为通过。
- 本地存储暂不提供账号或跨设备云同步；产品方向已确认个人词库优先本地保存并支持文件导入/导出，云端仅为未来可选能力。

## 所有任务的通用规则

1. 先读 `AGENTS.md`、`docs/DESIGN.md` 对应章节、`docs/REVIEW-CHECKLIST.md` 和任务文件指定的文档。
2. 一个任务 = 一个分支 = 一个 PR（太大可拆分，但不要混入无关任务）。
3. PR 描述：对应任务文件、验收项逐条打勾，并附测试输出 / 截图等证据。
4. **不要自行更改游戏规则或产品决定。** 有疑问写在 PR 描述或追加到 `tasks/QUESTIONS.md`，等待确认。
5. 新增第三方数据 / 字体 / 音频时，同一 PR 更新 `LICENSES.md`，先核对原始许可证。
6. 联网下载数据时固定版本 / commit，并将可复现产物提交仓库。
7. 不要提交密钥、API key 或个人信息。
8. **不要自行合并 PR。** 完成后等待产品负责人审查和授权。


## 已归档的后续产品想法

- 产品想法与阶段排序：[`docs/PRODUCT-IDEAS.md`](../docs/PRODUCT-IDEAS.md)。
- 总体路线：[`docs/ROADMAP.md`](../docs/ROADMAP.md)。
- I18 后优先：词义/读音/Romaji 可读性；其次 Custom Vocabulary 导入；然后动态图片 API 调研；之后 M8 冒险世界原型。
- Farming Mode（真实笔顺种菜 + 发音反馈）只作为未来独立玩法概念保存，必须先验证笔顺数据映射和顺序交互，不得从普通箭头或 glyph mask 推断笔顺。
- 不要把这些后续想法混入 I18；每项单独任务、分支和 PR。
