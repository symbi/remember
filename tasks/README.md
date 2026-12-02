# tasks — 派给 Muse 的任务

> 任务放在仓库文件里（不依赖 GitHub Issue 界面）。大脑写任务、审查 PR；Muse 按顺序做。

## 原始 MVP 的定义（已完成）

**原始 MVP（已完成）：10 个 JLPT N5 单词，网页上可以玩：** 汉字作棋盘背景，箭头排在笔画里，点一个能飞出去的箭头就读一遍单词，每一关都能通关（保证有解）。离线生成的关卡，预置的真人男声音频。

## 顺序与依赖

| 顺序 | 文件 | 内容 | 依赖 | 状态 |
|---|---|---|---|---|
| 1 | [M0-skeleton.md](./M0-skeleton.md) | 项目骨架（TS + Vite + 测试 + CI） | — | 已完成（PR #1 已合并） |
| 2 | [M1a-core.md](./M1a-core.md) | 核心规则 + 关卡生成器 + 求解器 | M0 | 已完成（PR #2 已合并） |
| 3 | [M1b-data-levels.md](./M1b-data-levels.md) | N5 词表 + 字形 mask + 前 12 个候选词的关卡 | M1a | 已完成（PR #3 已合并） |
| 4 | [M2-web-game.md](./M2-web-game.md) | 网页游戏本体 | M1b | 已完成（PR #4 已合并，main b7738c99；已部署 Cloudflare 生产） |
| 5 | [M3-audio.md](./M3-audio.md) | 10 个单词的读音、播放器、署名 | M0（可与 M1 并行），接入需 M2 | 已合并（PR #6，main 3980bc8；已部署生产，线上 manifest 与 MP3 均 200） |
| 6 | [M4a-board-display.md](./M4a-board-display.md) | 棋盘响应式放大 + 缩放设置保存 + 英文释义 | M3 | 已完成（PR #7 已合并，main 3289b415） |
| 7 | [M4b-learning-foundation.md](./M4b-learning-foundation.md) | 学习进度数据层 + 音频 ID 解耦 + 词汇 metadata | M4a | 已完成（PR #8 已合并，main b899489） |
| 8 | [M4c-home-library-progress.md](./M4c-home-library-progress.md) | 学习首页 + N5 词库浏览 + 进度展示 | M4b | 已完成（PR #9 已合并，main 0f56ec9） |

每完成一个：把这张表里的状态改成“已完成（PR #）”，并更新 `docs/STATUS.md`。


## 下一阶段：朋友公开试玩（M5）

**发布硬门槛：N1–N5 每一级至少 100 个真正可玩的词（总计至少 500 个）**，并完成新游戏体验。完整词表导入、可玩内容和个人游戏库是三个独立层次。

| 顺序 | 文件 | 内容 | 依赖 | 状态 |
|---|---|---|---|---|
| 9 | [M5a-full-catalog.md](./M5a-full-catalog.md) | 导入 N1–N5 完整 OpenJLPT 参考词表（7,811 词）、稳定 ID 与兼容迁移 | M4c | 已完成（PR #12 已合并） |
| 10 | [M5b-500-playable.md](./M5b-500-playable.md) | 每级至少 100 个有可解关卡 + 有效授权读音的可玩词 | M5a | 已交付（PR 待审查；实测每级 105、共 525） |
| 11 | [M5c-game-library-daily-achievements.md](./M5c-game-library-daily-achievements.md) | 欢乐首页、个人游戏库、每日挑战、通关后的掌握选择、成就收藏 | M5a + M5b + M4b | 已交付（PR 待审查） |

公开试玩前还要完成生产部署验收，并保留 M3 Android / iOS 真机音频验收。详细产品方向见 [PRODUCT-EXPERIENCE.md](../docs/PRODUCT-EXPERIENCE.md)。

## 所有任务的通用规则

1. 先读 `AGENTS.md`、`docs/DESIGN.md` 对应章节、`docs/REVIEW-CHECKLIST.md`。
2. 一个任务 = 一个分支 = 一个 PR（太大可以拆成几个 PR，但不要合并多个任务）。
3. PR 描述：对应任务文件、对应 DESIGN 章节、验收项逐条打勾并附证据（测试输出 / 截图）。
4. **不要改游戏规则。** 有疑问写在 PR 描述或新建 `tasks/QUESTIONS.md` 追加一条，等大脑回答。
5. 新增任何第三方数据 / 字体 / 音频，同一个 PR 里更新 `LICENSES.md`。
6. 需要联网下载数据时，脚本要**固定版本/commit**，并把结果提交进仓库，之后构建不再依赖网络。
7. 不要提交密钥、个人信息。
