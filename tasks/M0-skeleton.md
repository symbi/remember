# M0：项目骨架（TypeScript + Vite + 测试 + CI）

## 目标
搭好空项目，让后面所有任务有地方放、能跑测试。**不写游戏逻辑。**

对应设计：`docs/DESIGN.md` 第 4 节；`AGENTS.md` 的硬性规则。

## 要做的事
1. 初始化 **Vite + TypeScript（strict）**，包管理器用 npm。
2. 测试用 **Vitest**；代码检查用 **ESLint + Prettier**。
3. 按 DESIGN 第 4 节建目录（空目录放 `.gitkeep`）：`src/core`、`src/render`、`src/audio`、`src/app`、`scripts`、`data/words`、`data/levels`、`public/audio`、`tests`。
4. 在 `src/core/types.ts` 定义基础类型（只要类型）：
   - `Cell = [x: number, y: number]`
   - `Dir = [dx: number, dy: number]`（四个方向之一）
   - `Arrow { id, cells: Cell[], dir: Dir }`
   - `Level { wordId, grid: {cols, rows, cell}, seed, arrows: Arrow[], solution: number[] }`
   - `Word { id, level, text, reading, meaning_en?, meaning_zh?, audio }`
5. **分层守卫**：加一条 lint 规则或测试，保证 `src/core/` 里出现 `document`、`window`、`wx`、`navigator` 或任何 DOM/Canvas 引用就失败。
6. **CI**：`.github/workflows/ci.yml`，push / PR 时运行 `typecheck`、`lint`、`test`。
7. `package.json` 里提供脚本：`dev`、`build`、`test`、`lint`、`typecheck`。
8. 首页先显示一行字（例如 "remember"），能 `npm run dev` 打开即可。
9. 在 `README.md` 里补开发命令（别删原有内容）。

## 验收标准
- [ ] `npm install && npm run typecheck && npm run lint && npm test` 全部通过。
- [ ] 故意在 `src/core/` 里写 `document.title`，CI 必须失败（PR 描述里贴证据）。
- [ ] 目录和 DESIGN 第 4 节一致。
- [ ] 没有提交 `node_modules`、密钥或本机路径。

## 不要做
- 不要写生成器、渲染、音频。
- 不要引入 React / Vue 等框架。
