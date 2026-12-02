# DECISIONS — 决策日志

格式：编号 / 日期 / 谁定的 / 内容 / 理由。新的决定追加在下面，不改历史（要推翻就新增一条说明）。

## 已决定

- **D-001** 2026-11-28 / symbi：**不收费、不商用。** 理由：可以放心使用带“相同方式共享”要求的数据和音频；仓库保持公开并写清署名。
- **D-002** 2026-11-28 / symbi：**先做 JLPT N5**，之后 N4、N3……
- **D-003** 2026-11-28 / symbi：**读音先做男声**，最终男声女声都要；音频接口预留 voice 字段。
- **D-004** 2026-11-28 / symbi：**先做网页**。之后做 App 还是微信小程序，或同时做，**未定**（看哪个更简单）。设计上 `core/` 与平台无关，两条路都不白做。
- **D-005** 2026-11-28 / Claude 提议、symbi 同意：词表用 **OpenJLPT**（N5 约 662 词、N4 632、N3 1784、N2 1793、N1 3463；JSON/CSV/SQLite，含读音、释义、89% 带 Tatoeba 例句；CC BY-SA 4.0）。备选：Bluskyo/JLPT_Vocabulary（Tanos 列表转 JSON，CC BY）。注意：JLPT 词表不是官方发布的，是社区整理。
- **D-006** 2026-11-28 / Claude 提议、symbi 同意：读音 = **预置音频文件**，优先 Tofugu/WaniKani 开源的旧词汇发音库（真人，男声 Kenichi / 女声 Kyoko），缺口用离线 TTS 或同事录音补；运行时 `speechSynthesis` 仅兜底。
- **D-007** 2026-11-28 / symbi：**不把 public-apis 里的网络 API 用在游戏运行时**（要离线可玩）；开发阶段的脚本可以用。
- **D-008** 2026-11-28 / Claude 提议：关卡**构建期离线生成**并存 JSON，运行时只播放；字形用**内置开源日文字体**预渲染 mask。
- **D-009** 2026-11-29 / 大脑（M0 PR #1 审查）：**`.github/workflows/` 下的 workflow 文件必须由 symbi 在 GitHub 网页上粘贴提交**，Muse 不能直接推送。原因（见 `tasks/QUESTIONS.md` Q-001）：Muse 的 GitHub App 没有 workflows 权限，推送该路径会被 GitHub 拒绝（`403 Resource not accessible by integration`），且 App 的安装设置里没有这个权限开关，用户无法自行授予。今后凡是新建或修改 workflow 文件，Muse 负责写好全文并附在 PR 描述里，由 symbi 网页粘贴提交到对应分支。

- **D-010** 2026-12-02 / symbi（M4b 任务书）：**游戏进度与真正掌握分开保存**：`gameProgress`（玩过/通关次数与时间）与 `reviewStatus`（not_assessed/learning/mastered）是两套数据，完成游戏**不能**自动把单词标记为 mastered；本阶段不实现间隔重复。理由：通关只证明当时能解开箭头，不等于记住单词，两者混同会让后续复习功能建立在假数据上。
- **D-011** 2026-12-02 / symbi（M4b 任务书）：**音频素材与单词 ID 解耦 + metadata 与原始词表分离**：音频资产有独立 `audioAssetId`，单词经 manifest 的 `wordAudio` 引用；人工整理的 metadata 放独立 overlay 文件（`data/words/metadata.json`），不覆盖 OpenJLPT 原始词表；`priority` 是我们自己的学习顺序，不得冒称词频或官方顺序，`jlptLevel` 是社区词表归类、非官方分类。理由：为女声批次、句子音频和 N1–N5 扩展留出不冲突的身份体系，且来源数据与整理数据各自可追溯。

- **D-012** 2026-12-02 / symbi（M4c 任务书）：**学习入口结构**：首页以 JLPT N1～N5 为级别入口（无词表的级别显示「准备中」且不可进，不伪造数据），点已开放级别随机进入一个**可玩**单词的游戏；词库浏览独立成页，展示全部收录词并明确区分「收录」与「可玩」；掌握状态只允许用户在词库页手动设置。理由：先把学习入口、词库与进度界面做实（M4c），扩大可玩词数量是下一阶段（M5）的事，两者不混。

## 待定

- **P-001** App 还是小程序先做（D-004）
- **P-002** 是否加“复习模式 / 错词本”“笔顺模式”（暂放 backlog）
- **P-003** 部署位置（GitHub Pages / Cloudflare Pages / 其他）
