# AGENTS.md — 任何 AI 进入本仓库先读这里

项目：**remember** —— 箭头解谜 + 日语单词记忆游戏。汉字作为棋盘背景，箭头排在笔画里；每飞出一个箭头就朗读一遍单词。

## 角色

| 角色 | 谁 | 做什么 |
|---|---|---|
| 产品负责人 | symbi（人） | 做决定、验收、给优先级 |
| **大脑**（设计 + 审查） | 当前可用的 AI：Claude / Codex / 其他 API，可随时换人 | 写设计、拆任务、审查 PR、更新 STATUS / DECISIONS |
| **Muse**（写代码） | 编码 AI | 按任务实现，提 PR，不改规则 |

**仓库就是共同记忆。** 大脑可以随时换人：新的大脑读完下面的文件就能无缝接手，不要依赖任何人的聊天记忆。

## 接手时的阅读顺序（大脑）

1. `docs/STATUS.md` — 现在做到哪、下一步是什么、有什么卡点
2. `docs/DECISIONS.md` — 已经定下的决定和待定的问题
3. `docs/DESIGN.md` — 稳定的设计规格
4. `docs/REVIEW-CHECKLIST.md` — 审查标准
5. GitHub 上未关闭的 **Issues**（标签 `for-muse` = 派给 Muse 的任务）和 **Pull Requests**

## 接手时的阅读顺序（Muse）

1. 你被分配的 Issue（里面写了对应 DESIGN 第几节和验收标准）
2. `docs/DESIGN.md` 的对应章节
3. `docs/REVIEW-CHECKLIST.md`（自查后再提 PR）

## 工作流程

1. 大脑把任务写成 Issue（标签 `for-muse`），写明：目标、对应 DESIGN 章节、验收标准。
2. Muse 开分支实现，**一个 PR 只做一件事**，PR 描述里写对应哪个 Issue / 哪一节设计。
3. 大脑在 PR 里按 `REVIEW-CHECKLIST.md` 审查，留意见；Muse 修改。
4. 合并后，**最后动手的人更新 `docs/STATUS.md`**（做了什么、下一步、新的疑问）。
5. 新的决定记入 `docs/DECISIONS.md`（日期、谁定的、为什么）。

## 硬性规则

- **游戏规则不要自行更改**（见 DESIGN 第 2 节）。想改，先提 Issue 问。
- `src/core/` 必须是纯 TypeScript，**不能** import DOM / Canvas / wx 等平台 API。
- 每一关必须**可解**，有测试保证。
- 新增任何第三方数据、字体、音频：**同一个 PR 里更新 `LICENSES.md`**。
- **不要提交密钥、API key、个人信息。** 本仓库是公开的。
- 读音靠**预置音频文件**，不要把 `speechSynthesis` 当作主方案。

## 语言

文档和 Issue 用中文；代码、注释、提交信息可用英文。
