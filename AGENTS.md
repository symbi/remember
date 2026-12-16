# AGENTS.md — 任何 AI 进入本仓库先读这里

项目：**remember** —— 箭头解谜 + 日语单词记忆游戏。汉字作为棋盘背景，箭头排在笔画里；每飞出一个箭头就朗读一遍单词。

## 角色

| 角色 | 谁 | 做什么 |
|---|---|---|
| 产品负责人 | symbi（人） | 做决定、验收、给优先级 |
| **大脑**（设计 + 审查） | 当前可用的 AI：Claude / Codex / 其他 API，可随时换人 | 写设计、写任务、审查 PR、更新 STATUS / DECISIONS |
| **Muse**（写代码） | 编码 AI | 按任务实现，提 PR，不改规则 |

**仓库就是共同记忆。** 大脑可以随时换人：新的大脑读完下面的文件就能无缝接手，不要依赖任何人的聊天记忆。

## 接手时的阅读顺序（大脑）

1. `docs/STATUS.md` — 现在做到哪、下一步是什么、有什么卡点
2. `tasks/README.md` — 任务顺序、依赖和每个任务的状态
3. `docs/DECISIONS.md` — 已经定下的决定和待定的问题
4. `docs/DESIGN.md` — 稳定的设计规格（`docs/IDEAS.md` 是将来的想法，不是任务）
5. `docs/REVIEW-CHECKLIST.md` — 审查标准
6. GitHub 上未关闭的 **Pull Requests**（和 Issues，如果有）

## 接手时的阅读顺序（Muse）

1. `tasks/README.md`，找到下一个状态为"待做"且依赖已满足的任务
2. 打开对应的任务文件（`tasks/Mx-*.md`），里面有目标、要做的事、验收标准、不要做的事
3. `docs/DESIGN.md` 的对应章节
4. `docs/REVIEW-CHECKLIST.md`（自查后再提 PR）

## 工作流程

1. **任务以文件形式放在 `tasks/`**（不依赖 Issue 界面）。大脑写任务，Muse 按顺序做。
2. Muse 开分支实现，**一个任务 = 一个分支 = 一个 PR**（太大可拆成几个 PR），PR 描述里写对应哪个任务文件 / 哪一节设计，验收项逐条打勾并附证据（测试输出 / 截图）。
3. 大脑在 PR 里按 `docs/REVIEW-CHECKLIST.md` 审查，留意见；Muse 修改后再请求审查。
4. 合并后，**最后动手的人更新 `docs/STATUS.md` 和 `tasks/README.md` 的状态表**（做了什么、下一步、新的疑问）。
5. 新的决定记入 `docs/DECISIONS.md`（日期、谁定的、为什么）。
6. Muse 有疑问：写在 PR 描述里，或追加到 `tasks/QUESTIONS.md`，等大脑回答。**不要自己猜着改规则。**

## 硬性规则

- **游戏规则不要自行更改**（见 DESIGN 第 2 节）。想改，先提问。
- `src/core/` 必须是纯 TypeScript，**不能** import DOM / Canvas / wx 等平台 API，也不能用 `Math.random`（要用带种子的随机数）。
- 每一关必须**可解**，有测试保证。
- 关卡离线生成并提交；游戏运行时不生成关卡。**唯一例外**：I18 可调难度按 **D-023** 获准在运行时基于既有词条 mask 与确定性 seed 按需生成（仅限用户调整难度时的预览/开局生成），结果必须通过 `validateLevel` 与 solver replay，且 Worker / 超时 / fallback 保护不得移除。此例外不授权任意运行时生成或远程生成，也不改变其他规则；扩大例外必须另行记录决策。
- 新增任何第三方数据、字体、音频：**同一个 PR 里更新 `LICENSES.md`**，并先到原仓库核对许可证原文。
- **不要使用来源不明的录音**（YouTube 等），见 `docs/IDEAS.md` I-002。
- **不要提交密钥、API key、个人信息。** 本仓库是公开的。
- 读音靠**预置音频文件**，不要把 `speechSynthesis` 当作主方案。

## 语言

文档和任务用中文；代码、注释、提交信息可用英文。
