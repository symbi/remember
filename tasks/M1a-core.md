# M1a：核心规则 + 关卡生成器 + 求解器

依赖：M0。对应设计：`docs/DESIGN.md` 第 2、3、5.2 节。所有代码在 `src/core/`，**纯 TypeScript，不能用任何 DOM/平台 API**。

## 目标
给定一张“哪些格子在字里”的 mask（`boolean[][]`，`mask[row][col]`），确定性地生成一关：一组箭头，保证**有解**，并给出一个解的清除顺序。

## 要做的事
1. `rules.ts`：
   - `ray(arrow, grid)`：从头部下一格起，沿方向到棋盘边缘的格子列表。
   - `isBlocked(state, arrowId)`：射线上有任何**未清除**箭头的格子即被挡。
   - `clearArrow(state, arrowId)`、`isSolved(state)`、初始化 `GameState`（占格表 + 存活集合）。
2. `rng.ts`：带种子的伪随机数（如 mulberry32）。生成器**不得使用 `Math.random`**。
3. `generator.ts`：`generateLevel({ mask, seed, params }) => Level`（`wordId` 由调用方填）。算法按 DESIGN 第 3 节：
   - 随机选一个空闲、在 mask 里的格子作起点；随机游走（偏直、约 30% 概率拐弯），长度 `minLen..maxLen`（默认 3..10）；不能自交，不能压已占格。
   - 头部方向 = 最后一步的方向。
   - **拒绝**射线会穿过自己身体的箭头。
   - 每放一个箭头，建依赖图（A 的射线上有 B 的格子 → A 依赖 B），**有环就撤销这个箭头**。
   - 前期要求长度 ≥ 3，后期允许长度 2 来填缝；尝试次数、`targetArrows` 可配置。
   - 检环要有效率。可以增量维护，不要每次全量重算（原型是全量重算，约 100 个箭头没问题，但要留意超时）。
4. `solver.ts`：`solve(level) => number[] | null`。反复清除任意一个未被挡的箭头，直到清空返回顺序；卡住返回 `null`。生成器把结果填进 `level.solution`。
5. 导出一个 `replay(level, order)` 辅助函数，测试用。

## 测试（必须有）
- 用几张合成 mask（长方形、加号形、稀疏线条形）：**100 个不同 seed 全部可解**（`solve` 非 null，且 `replay(level, level.solution)` 清空）。
- **确定性**：同 mask + 同 seed + 同 params → 逐字节相同的 `Level`。
- 任何箭头的格子都在 mask 内、不重叠、相邻格之间只相差 1 步、不自交。
- `dir` 等于最后一段方向；射线不穿过自己。
- `isBlocked` 的单元测试：手工构造的小关卡（包括一个故意做成死局的关卡，确认 `solve` 返回 null）。
- 性能：生成一关（40×36 格、约 100 个箭头）在 CI 里不超过几秒。

## 验收标准
- [ ] 上述测试全部通过，CI 绿。
- [ ] `src/core/` 没有平台 API，没有 `Math.random`。
- [ ] 阻挡规则与 DESIGN 第 2、3 节一致。

## 不要做
不要读字体/画 mask（M1b），不要画东西（M2）。
