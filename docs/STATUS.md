# STATUS — 当前进度

> 谁最后动手，谁更新这个文件。保持简短、保持最新。

## 2026-12-15 — 阶段性验收通过，开发策略调整（产品负责人 symbi）

- **笔画上色归属修复阶段性验收通过**（PR #26 `2ff9308` / PR #25 `9927b38`）：戸第一笔横带紫色残留已解决，新规则避免不同笔画跨墨块争夺上色区域；全量 6,411 词验证无未归属墨迹；测试 6,701/6,701、typecheck、lint、build、两 PR 的 CI 与 Workers Builds 均通过。
- **已知少量非关键边缘问题不阻断后续开发**，不再追求上色系统绝对完美；实际使用中发现明显问题再单独建任务。
- **新开发策略**：功能优先于细节；阶段性验收（核心逻辑正确、主要体验可用、测试通过即可）；一次一个明确功能、独立 PR、Preview 验证；英文 UI、游戏感、少文字少操作、手机与桌面兼容。目标：尽快做成同事可直接使用的日语学习游戏。
- 当前栈（均未合并，Production 仍为 M7 `c2897a2`）：main ← PR #20 难度 ← PR #22 PWA ← PR #24 UX ← PR #25 假名飞字/逐笔上色 ← PR #26 词库扩容 6,411 词。PR #23 笔顺箭头原型已否决、封存不合并。合并与 Production 部署需产品负责人明确批准。
- 下一项功能：P1 词汇可读性剩余项 **Romaji**（英文释义层级与假名读音已在 PR #24/#25 完成），独立分支开发中。

**最后更新**：2026-12-03（M7 已合并 PR #19 / main `c2897a2`；I18 Issue #18 在独立分支实施中；生产部署 SHA 与 Android / iOS 真机音频仍按 M7 RESULTS 待产品负责人核验）

## 当前阶段

**M6 已完成并合并（PR #16，2026-12-03，Squash merge，main commit `abd725b1259ceb2ff4c4c430387aeda48b5d4af5`）**：英文优先 + 极简文案。首页、每日挑战、游戏库、成就、游戏页、通关遮罩、About、空状态与 aria 标签均改为简洁英文；日语词汇 / 假名保留，英文释义保留；不改玩法规则、音频、存档 schema 或迁移语义。新增 `tests/ui-language.test.ts` 回归守卫。129 项测试、typecheck、lint、production build 均通过；PR head 的 push / pull_request CI 通过；main 合并提交的 GitHub Actions CI run #164 也已成功。Cloudflare PR Preview 已部署：[`a39c825b-remember.symbi21.workers.dev`](https://a39c825b-remember.symbi21.workers.dev)。正式生产部署版本仍需在 M7 中核实，不能以 Preview 代替生产验收。

**M5c 已完成并合并（PR #14，2026-12-02，Squash merge，main merge commit `144c9b4a416cec3f8180899781cb986efcd5ec50`）**：欢乐首页、个人游戏库、每日挑战、通关后的掌握选择、成就收藏、v1→v2 存档迁移。126 项测试、typecheck、lint、build 通过；iOS Safari 与 Android / iOS 真机音频尚未验收。

**M5b 已完成并合并（PR #13，main `3c07c49`）**：N1–N5 每级 105 个真正可玩词，共 525；每词关卡与授权音频经过构建校验。详见 `docs/m5b-report.md`。

**M5a 已完成并合并（PR #12，main `aeeaaeb`）**：OpenJLPT 固定版本 N1–N5 全量词表，共 7,811 词；稳定 ID、原始快照和离线可重复导入。详见 `docs/full-catalog.md`。

M0–M4c 均已完成并合并。历史实现细节保留在对应任务文件与 Git 历史中。

## 产品方向

产品定位为 **English-first Japanese vocabulary puzzle adventure game**：
- 游戏优先，学习自然发生在游玩中。
- 玩家界面全英文；日语词汇与假名读音保持日文，释义使用英文。
- 文案极简，减少说明段落、重复标题和无助于决策的统计。
- 视觉方向明亮、友好、有游戏感；世界地图与冒险路线留待 M8。
- 不改箭头解谜核心规则，不以地图等装饰性工作阻塞核心交付。

**I18 已完成待审查（GitHub Issue #18，分支 `feature/adjustable-arrow-difficulty`）**：连续难度映射、确定性 seed、generate → validate → replay 生成管线、Web Worker / inline transport、缓存 / latest-only / debounce、显式 fallback（fallback variant 同样复验）、settings.defaultDifficulty=50 兼容迁移、setup / preview / Start UI、全局 Settings 页面、Retry 锁定同一关卡均已实现。Vitest 177 项全过，typecheck / lint / build 通过；浏览器实测全流程通过（默认难度继承、Start 前不记开局、Retry 布局签名一致、360/390/430 无溢出）；生成耗时实测：大 mask d=50 p50 276 ms / p95 353 ms（Node 直测，运行时在 Worker 中不阻塞 UI）。KanjiVG 独立审计 `docs/kanjivg-audit.md` 已完成（CC BY-SA 3.0、覆盖 539/539），但 40×36 路径映射与顺序教学尚未验证，未集成、绝不宣称真实笔顺。任务文件 `tasks/I18-adjustable-arrow-difficulty.md` §9。

**P6 PWA 已完成待审查（分支 `feature/pwa-mobile-web`，PR 目标分支为 I18 分支，合并顺序 I18 → PWA）**：Web App Manifest（standalone、主题色 #F5ECDD、SVG + PNG/maskable 图标）、index.html 安装元数据、手写 Service Worker（版本化缓存 remember-shell-v2 / remember-runtime-v2、导航 network-first、仅哈希构建资源 /assets cache-first；levels/masks/glyphs/audio/icons 网络优先并以缓存兜底；其他同源请求不缓存；activate 清理旧缓存）、仅 production 注册。headless Chrome 实测：manifest 与全部图标 200、SW 注册激活、v1→v2 更新后旧缓存清除且应用健康、离线可打开外壳且已访问过的词可离线 setup/生成；未访问词离线不可用，不声称全量离线。360/375/390/430 与桌面审计无溢出。PNG 图标为二进制文件，按项目惯例以 zip 交付产品负责人网页端上传至 `public/icons/`。真机 Android/iOS 安装与启动验证仍待产品负责人。任务文件 `tasks/PWA-mobile-web.md`。

**M7 已交付并合并（PR #19，2026-12-03，Squash merge，main `c2897a2`）**：结果全文见 `docs/M7-RESULTS.md`。要点：525 词 / 1,575 关卡 / 音频映射独立复算与仓库清单完全一致，异常 0；修复 seed 有放回随机（新增 `src/app/seed-pick.ts`，同词相邻两次必不同版式且剩余候选均匀随机，仅页面会话内记忆，不改存档 schema）；补音频 `play()` reject 测试；regenerate 抽样扩展覆盖 compact 参数路径；桌面 + 360/390/430 移动端浏览器全流程回归通过；生产站点经包哈希核验确认为 M6 构建（`index-DmXXD9hq.js`）；M7 分支 Preview 已对最终 head 实测通过（首页 + N5 开局 + 无控制台错误）。遗留：生产部署 commit SHA 待产品负责人在 Cloudflare Dashboard 核验；Android Chrome / iOS Safari 真机音频仍 Pending（自 M3 挂账）。

## 下一步（按顺序）

1. **I18 审查与合并**：独立 PR 已创建，等待产品负责人审查；合并与 Production 部署由产品负责人决定。
2. **KanjiVG 子阶段**：已完成来源和当前词库字符覆盖审计；后续只有在独立映射原型、几何验证和顺序教学门禁通过后，才考虑真实笔顺集成。
3. **M8 — Game World Visual Redesign**：I18 完成后再设计世界地图、N5–N1 区域、冒险路线、奖励与庆祝反馈。

## 发布验收遗留事项

- 确认 main 最新提交对应的 Cloudflare Production 部署；PR Preview 不等同于 Production。
- 生产网页主流程：首页、游戏库、每日挑战、启动关卡、通关、成就与刷新后的存档连续性。
- Android Chrome / iOS Safari 真机音频检查；未实测不得标记为通过。
- 本地浏览器存档目前不支持跨设备同步；本阶段不引入账号或云端同步。

## 相关文档

- 总体路线：`docs/ROADMAP.md`
- M6 任务：`tasks/M6-english-minimal-ui.md`
- M7 任务：`tasks/M7-core-gameplay-release-readiness.md`
- 产品体验：`docs/PRODUCT-EXPERIENCE.md`
- 核心设计：`docs/DESIGN.md`


## 已记录的后续产品计划

长期想法与排序已归档至 `docs/PRODUCT-IDEAS.md`，总体路线同步见 `docs/ROADMAP.md`。这些都不混入 I18：

1. I18 完成后，优先做词汇信息可读性：英文释义放大并强化层级；日语读音/振假名清楚呈现；增加 Romaji。
2. 再做 Custom Vocabulary：支持导入用户自己的词表，先定义 CSV/JSON 格式；与 JLPT 标准词库、现有 progress v2 隔离。
3. 研究动态词义图片 API：先核实授权、署名、配额、费用、缓存规则和稳定性，不先接入、不默认永久保存 URL。
4. M8 探索世界地图与 N5–N1 冒险区域。
5. 保留未来 Farming Mode 想法：按真实笔顺逐笔种植/生长蔬菜，并在动作中播放词语发音。必须先通过真实笔顺数据映射与严格顺序交互验证；目前 KanjiVG 审计尚未证明 40×36 映射可行，不能把普通箭头关卡称作真实笔顺。

当前执行顺序仍是先完成 I18；以上均为独立后续任务，不得扩大当前分支范围。
