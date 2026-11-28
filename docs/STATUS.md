# STATUS — 当前进度

> 谁最后动手，谁更新这个文件。保持简短、保持最新。

**最后更新**：2026-11-28（Claude）

## 当前阶段

**M0 之前：规划完成，代码尚未开始。**

## 已完成

- 玩法与视觉在聊天里做过可玩的原型（规则、配色、生成算法见 DESIGN 第 3 节）
- 设计规格 `docs/DESIGN.md` v0.2
- 协作机制：`AGENTS.md`、`STATUS.md`、`DECISIONS.md`、`REVIEW-CHECKLIST.md`
- 调研了词表与音频的开源来源（见 DECISIONS D-005、D-006，以及 `LICENSES.md`）

## 下一步（按顺序）

1. **大脑**：把 M0 拆成 Issue（标签 `for-muse`）：TS + Vite 骨架、`core/types`、测试框架。
2. **Muse**：完成 M0，提 PR。
3. **大脑**：审查 M0；写 M1 的 Issue（generator + solver + CLI 生成关卡，100 个 seed 全部可解的属性测试）。
4. 并行（不依赖代码）：**核对音频与词表的许可证原文**（见 LICENSES.md 里标“待核对”的项），先用 OpenJLPT 的 N5 词表跑一遍与 Tofugu 音频的覆盖率。

## 卡点 / 待确认

- Tofugu 音频的许可证到底是 CC BY 4.0 还是 CC BY-SA 4.0：以其仓库 LICENSE 为准，未确认前按 BY-SA 处理。
- N5 词里不少是纯假名词（如「ありがとう」）或字很少，箭头数量可能达不到 30，需要在 M1 里调格子大小/字重（DESIGN 5.2）。

## 交接备注

- 原型代码没有放进仓库（是聊天里的单文件 demo）。M1/M2 由 Muse 按 DESIGN 第 3 节的算法描述重写，不要求复刻原型代码。
