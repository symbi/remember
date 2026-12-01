# M2：网页游戏本体

依赖：M1b。对应设计：`docs/DESIGN.md` 第 2、3、6 节。

## 目标
把聊天里做过的原型变成正式网页：选一个单词→ 玩该单词的关卡→ 通关。这一步读音先用空实现（M3 接入）。

## 要做的事
1. **接口**：在 `src/audio/audio-types.ts` 定义 `AudioPlayer`（见 DESIGN 7.3：`unlock / preload / playWord / playSfx`），写一个空实现 `audio-null.ts`（什么都不做）。游戏只依赖接口。
2. **选关页**：列出候选词（显示汉字 + 读音），点进去开始玩；每次进入随机从该词的 3 个版式里选一个。
3. **游戏页**，按原游戏的样子（DESIGN 第 6 节）：
   - 顶部：返回、`Level N` + 读音（紫色小字）、配色按钮、设置按钮、分隔线。
   - 第二行：三滴水 + 灯泡（提示）。
   - 棋盘：Canvas 2D，处理 devicePixelRatio。背景画 M1b 生成的 `public/glyphs/<id>.png`；箭头线宽约 2.4px、头长 6px；飞走的箭头留下圆点。
   - 颜色用 `render/theme.ts` 的 token（见 DESIGN 3.6）：汉字 `#A98BE0`、箭头 `#241042`、圆点 `#F08A24`、警告/提示 `#E0245E`、页面米色 `#F5ECDD`。
4. **交互**：
   - 点箭头：用 `core/rules` 判断。能飞→ 按 DESIGN 3.5 的蛇形动画滑出，调用 `audio.playWord(wordId)` 和 `playSfx('fly')`。被挡→ 抖动变红，扣一滴水，`playSfx('wrong')`。
   - 三滴水扣完→ 失败遮罩 + “重来”。全部清空→ 过关遮罩（显示单词 + 读音）+ “下一关”。
   - 灯泡：随机高亮一个当前**能点**的箭头（红色）约 1.5 秒。
   - 触控命中容差约 12 css px；添加 `touch-action: manipulation`，防双击缩放。
5. **性能**：静止时不跑 `requestAnimationFrame`，只在有动画时跑。
6. **移动端**：`viewport` meta、安全区，360–430px 宽度下可用。
7. 不要在运行时生成关卡，只读 `data/levels/*.json`。

## 测试与证据
- 游戏状态逻辑如果有引入新模块，继续保持 `src/core/` 不涉及 DOM。
- 至少一个测试：用关卡的 `solution` 顺序模拟点击整关，最后进入“过关”状态。
- PR 里附**手机尺寸截图**（至少：选关页、游戏页开局、飞出一半、过关遮罩）。

## 验收标准
- [x] 能从选关页进入任意候选词，玩到通关。
- [x] 被挡住时扣水、水扣完失败、提示可用、圆点正确留下。
- [x] 规则与 DESIGN 第 2 节逐条一致（尤其：只看未清除箭头的射线）。
- [x] 没有运行时随机生成关卡；没有依赖系统字体。

## 完成记录（2026-12-01）
- PR #4 已合并入 main（squash，main `b7738c99`）；二次审查通过（动画生命周期修复：`src/app/lifecycle.ts` 世代守卫，24 项测试）。
- Cloudflare Workers Builds 生产部署成功：Worker `remember`，Version ID `2b4af328-bef3-412c-93c8-59ae365ca896`，正式网址 https://remember.symbi21.workers.dev
- 线上验收：公网实测选关（12 词与候选表逐项一致）、进入关卡、提示高亮、点击可飞箭头飞出并留点、返回换关无状态污染、无控制台错误；通关/扣命/失败/重开/跨关切换/移动端触摸与旋转 resize 在与线上同哈希构建（index-CWMzgEJ3）上本地实测通过。
- 已知遗留：4 张手机截图 PNG 待 symbi 上传到 `docs/screenshots/`；非生产分支 Workers Builds check 0 秒失败（后台 Preview 设置）未处理；M2b 视觉优化为后续独立任务，未混入本次验收。

## 不要做
不要做真实音频（M3），不要加存档、设置页的实际功能（按钮可以先占位）。
