# STATUS — 当前进度

> 谁最后动手，谁更新这个文件。保持简短、保持最新。

**最后更新**：2026-11-30（Muse，M2）

## 当前阶段

**M2 已完成，已提 PR #4，等待大脑审查。** 内容：选关页 + Canvas 游戏页（蛇形飞出动画、抖动扣水、提示高亮、胜负遮罩）、`src/core/session.ts` 纯状态机、音频接口 + 空实现（M3 接真实音频）。截图在 `docs/screenshots/`（4 张 PNG 待 symbi 网页上传，见 PR 说明）。M1b 已合并（PR #3）。M1b 已交付：OpenJLPT N5 词表 674 词（`data/words/n5.json`，固定 commit、原始数据已入库）；Noto Sans JP 字形 mask + 背景图 + 预览图；12 个候选词 × 3 seed 关卡全部可解且 ≥ 30 箭头。M1a 已合并（PR #2）。M1a 已交付 `src/core/` 的 rules / rng（mulberry32）/ generator（增量检环）/ solver + replay。M0 已合并（PR #1）。

## 已完成

- 玩法与视觉在聊天里做过可玩的原型（规则、配色、生成算法见 DESIGN 第 3 节；代码未入库）
- 设计规格 `docs/DESIGN.md` v0.2
- 协作机制：`AGENTS.md`、`STATUS.md`、`DECISIONS.md`、`REVIEW-CHECKLIST.md`、`IDEAS.md`
- 调研词表与音频的开源来源（DECISIONS D-005、D-006，`LICENSES.md`）
- **M0 项目骨架已完成并合并**（PR #1，squash 合并入 main）：Vite + TypeScript strict、Vitest、ESLint + Prettier、CI（typecheck/lint/test）、DESIGN 第 4 节目录、`src/core/types.ts` 基础类型、分层守卫（ESLint `no-restricted-globals` + 守卫测试，故意写入 `document.title` 时两者都失败，证据见 PR 描述）
- **任务已写好**：`tasks/M0` → `M1a` → `M1b` → `M2` → `M3`（顺序和依赖见 `tasks/README.md`）

## MVP 目标

10 个 JLPT N5 单词，网页可玩：汉字背景 + 笔画里的箭头，点能飞出去的箭头就读一遍单词（真人男声），每关保证有解。

## 下一步（按顺序）

1. **大脑**：审查 M2 的 PR（对照 `docs/REVIEW-CHECKLIST.md`）。
2. **Muse**：M2 合并后开始 M3（真实音频接入）。
3. **Muse**：M1a → M1b → M2；M3 的找音频部分可与 M1 并行。
4. 并行（不依赖代码）：核对音频与词表的许可证原文（M3 / M1b 里已包含）。

## 卡点 / 待确认

- Tofugu 音频的许可证到底是 CC BY 4.0 还是 CC BY-SA 4.0：以其仓库 LICENSE 为准，未确认前按 BY-SA 处理（M3 负责确认）。
- N5 里有不少纯假名词，箭头数量可能达不到 30，需要在 M1b 里调格子大小/字重（DESIGN 5.2）。
- GitHub Issue 弹窗在 symbi 的界面里无法使用，所以任务改放 `tasks/` 文件里。

## 交接备注

- 原型代码没有放进仓库（是聊天里的单文件 demo）。M1/M2 由 Muse 按 DESIGN 第 3 节的算法描述重写，不要求复刻原型代码。
- 音频我（Claude）在聊天环境里无法联网下载或合成，所以音频准备交给 Muse（M3）。
