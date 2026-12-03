# M7 — 核心玩法质量审计与发布验收

状态：Ready for implementation（2026-12-03）。
依赖：M6 已合并（PR #16，main merge commit `abd725b1259ceb2ff4c4c430387aeda48b5d4af5`）。
路线依据：`docs/ROADMAP.md` 的 M7 release-readiness definition。
核心规格：`docs/DESIGN.md`、`docs/PRODUCT-EXPERIENCE.md`。
审查依据：`docs/REVIEW-CHECKLIST.md`。

## 1. 目标

在不扩张产品功能、不改变玩法规则的前提下，为当前 M6 版本建立可靠的发布证据：确认 N1–N5 的可玩内容和关卡资产真实一致，验证重复游玩 / seed 选择、音频、存档连续性、桌面与移动布局，并完成生产网页主流程验收。

M7 是 **质量审计与发布准备阶段，不是新功能阶段**。发现问题时，优先用测试复现并修复明确的实现缺陷；不得为了让验收数字好看而降低质量门槛或修改内容基线。

## 2. 当前已知基线（审计时必须重新核对）

- M5b 交付基线：N1–N5 每级 105 个可玩词，共 525 个。
- M5b 的关卡基线：每个可玩词目标为 3 个预生成 seed 版式；按 525 × 3 计，预期核验 1,575 个关卡实例（seed 版式），**不是 1,575 个独立文件**；当前实现按单词按需加载关卡 JSON，必须分别统计物理文件数与文件内关卡实例数。必须从仓库真实清单重新计算，不得只照抄本段数字。
- 每个 playable 词必须同时具备匹配的词条、关卡文件、通过校验的 solution、音频 manifest 映射和可用音频文件；仅有词条 / 音频 / 关卡其中一项不算可玩。
- 存档为浏览器 localStorage，v1 → v2 迁移已在 M5c 完成；没有账号和跨设备同步。
- 音频来自已登记的 Tofugu / WaniKani CC BY-SA 4.0 资产。声线标记 unknown 时不得猜测或重新分类。
- M6 PR #16 已合并。当前可供体验的 Cloudflare Preview：`https://a39c825b-remember.symbi21.workers.dev`。生产地址预期为 `https://remember.symbi21.workers.dev`，必须核验其实际部署版本后才能标记生产验收通过。

## 3. 工作包 A — N1–N5 可玩目录与关卡完整性

1. 重新从仓库清单 / 生成索引计算 N1、N2、N3、N4、N5 各自的 playable 数量、总量、重复 ID、缺失 ID。
2. 核对每个 playable 词的级别、日语词条、读音、英文释义、音频 asset ID 与 manifest 映射；不得凭空补写或替换词义。
3. 枚举全部 level 文件及 seed：分别核对物理 JSON 文件数量、每个文件内的关卡实例数量、每词 seed 数、重复 / 缺失 / 孤立文件，以及清单引用关系。
4. 对全部预生成关卡实例（基线预期 1,575 个）运行现有 validator，并逐个重放 solution 验证可清空；核对每个关卡满足当前既有箭头数量 / mask 约束。若当前测试已做完整审计，应复用并输出其结果，不重复造一套脆弱测试。
5. 核对同 seed 的关卡构建确定性，以及同一词重复游玩时的 seed 选择 / 轮换实际行为。发现体验总是重复或 seed 无效时，先提供复现与影响范围；不得自行改游戏规则。
6. 输出每级、总量、seed / level 数、异常清单的审计表。数量与 M5b 基线不一致时，解释差异并阻止把未经验证的条目算入 playable。

## 4. 工作包 B — 游戏主流程与移动端布局

用真实浏览器自动化在桌面和窄屏完成以下流程，并保存截图 / 控制台证据：

- 首页首次加载、每日挑战、5 / 10 / 20 词设置、Play / Continue / Reroll。
- 游戏库 Add all、Random +10 / +20、Pick words、Search、Add、Remove、Play。
- N1–N5 各级都能启动至少一个实际 playable 词并加载对应关卡。
- 游戏操作：可点箭头、被阻挡扣水滴、提示、高频连续点击、失败重试、成功通关。
- 通关后三个选择仍保持既定语义：Keep practicing 不归档；I remembered it 才归档；Decide later 不改掌握状态。
- 成就查看、Listen、Practice again、Restore all；About & credits。
- 刷新页面 / 重新打开后，游戏进度、游戏库、成就和每日快照仍连续。
- 至少覆盖 360、390、430 CSS px 与桌面宽度；检查横向溢出、触控热区、缩放按钮、遮罩对齐和控制台错误。

只修复确实复现的问题。不要把 M8 的地图、视觉大改版或新奖励系统塞入 M7。

## 5. 工作包 C — 音频可靠性

1. 复核 manifest → wordAudio → asset → 文件路径的映射，确认所有 playable 词都有实际资源；核对字节 / SHA-256 / 解码检查与仓库脚本的一致性。
2. 自动化测试覆盖 manifest 获取失败、单词缺失、音频播放 promise reject、快速连续播放打断、预加载和音效；失败不能让游戏崩溃。
3. 核对真实播放必须由用户手势解锁；不得以 speechSynthesis 取代已授权预置录音，也不得更换来源或许可证。
4. 提供**真实设备**验收步骤，检查 Android Chrome 与 iOS Safari：首次用户手势、进入游戏、连续点击数个箭头、通关后 Listen、切换后台再回来、重复打开页面。
5. 没有真实设备实测证据时，只能标记为 Not tested / Pending product-owner check。无头 Chrome、模拟器和单元测试不能冒充真实设备验收。

## 6. 工作包 D — 存档与连续性

使用隔离的测试环境 / 测试用例，不能清理或覆盖产品负责人的真实浏览器存档。

- v1 历史数据迁移到 v2 后，gameProgress、游戏次数、通关次数、时间、掌握标记与 orphan 记录不丢失。
- 已存在 v2 时不得重新套用 v1；迁移幂等；损坏数据的备份和降级逻辑保持安全。
- gamePool、achievements、dailyChallenge、gameProgress 的状态边界保持独立。
- 通关不能自动改变掌握状态；只有显式 I remembered it 动作可以归档。
- 刷新、重新打开、跨日更新每日挑战时符合既有本地日期快照语义。
- 不添加账号、服务器存档或跨设备同步。

如果已有测试已覆盖某项，应指出测试文件与关键断言，并通过完整测试；缺失才增加最小测试。

## 7. 工作包 E — 正式部署与生产网页验收

1. 检查 main 合并提交对应的 Cloudflare Workers Builds / deployment，记录部署状态、commit SHA、时间和正式 URL。
2. 生产页面实际打开后检查首页与静态资源加载；完成首页 → 游戏库 → 启动游戏 → 成功通关（或明确记录受测试时间 / 关卡限制的结果）→ 成就 → 刷新保留状态。
3. 核对生产页面运行的确实是 M6 合并后的 main commit，而不是旧部署或 PR Preview。
4. 对生产环境只做正常用户交互，不执行可能清除真实存档的操作；不运行破坏性测试。
5. 若 Cloudflare 生产部署状态无法由 Muse 直接确认，应在 PR 明确报告阻塞和需要产品负责人的 Dashboard 检查步骤；不可将 Preview 说成 Production。

## 8. 交付物

- 新增 `docs/M7-RESULTS.md`：记录 playable / level / seed 审计表、自动化测试结果、浏览器 / viewport 矩阵、音频覆盖和问题列表、部署 commit / URL、尚未完成的真实设备验收。
- 在 PR 描述中逐项勾选工作包 A–E，附测试输出、桌面 / 移动截图、部署证据。
- 输出给产品负责人的真实设备检查清单，字段至少包含设备型号、OS 版本、浏览器版本、测试日期、测试步骤、音频结果、异常与截图。
- 所有未实际执行的项目标为 Pending / Not tested，不得推断通过。

## 9. 必须保护的范围

- 不修改箭头阻挡规则、solver 规则、游戏难度定义或既有通关规则。
- 不重生成 / 替换 M5b 关卡、词表、音频、字体或许可证资产来“修正”审计数量。
- 不改变 localStorage schema、迁移语义、每日快照语义或明确掌握动作。
- 不做账号、云同步、排行榜、社交功能、AI 学习算法、世界地图或冒险路线。
- 不添加第三方依赖，除非有明确必要并在 PR 说明。
- 不直接部署到 Cloudflare Production；通过 PR 合并触发既定部署流程。
- 不自行合并 PR。一个 M7 实现分支对应一个 PR，等待产品负责人审批。

## 10. 建议执行顺序

1. 先读 `AGENTS.md`、`docs/STATUS.md`、`tasks/README.md`、`docs/DECISIONS.md`、`docs/DESIGN.md`、`docs/PRODUCT-EXPERIENCE.md`、`docs/REVIEW-CHECKLIST.md`。
2. 先完成只读盘点和审计计划，把发现的风险分级；不要一上来大规模改代码。
3. 自动化审计 / 可复现缺陷修复完成后，再做桌面 / 移动浏览器回归。
4. 输出生产和真实设备检查证据；真实设备由产品负责人实际操作确认。
5. 更新 `docs/M7-RESULTS.md` 与状态文件，提交一个 M7 PR 供审查。