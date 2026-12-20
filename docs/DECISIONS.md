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

- **D-013** 2026-12-02 / symbi：**remember 的产品方向是欢乐的个人单词记忆游戏，不是词典 / 学习管理后台。** 首页以今日挑战、我的游戏库、成就收藏和 N1–N5 冒险等级为核心；完整词表只为选词服务，不以全量字典列表作为主入口。箭头解谜核心玩法保留。理由：用户试玩反馈明确不喜欢学术风格与字典式浏览，希望每天打开就能玩，并通过收藏成就获得正反馈。
- **D-014** 2026-12-02 / symbi：**面向朋友公开试玩的最低内容门槛是 N1–N5 每一级至少 100 个真正可玩的单词（至少 500 个）。** “可玩”必须同时具备有效词条、经过 solver/replay 验证的离线关卡、可用且许可清楚的真实读音；仅导入词表、只匹配到 MP3 或只有关卡 JSON 均不计数。每级 100 是第一版门槛，不是上限。
- **D-015** 2026-12-02 / symbi：**建立个人游戏库 / 今日挑战 / 成就收藏三层机制。** 用户可将某级全部可玩词、随机 10/20 个或手选词加入游戏库；每日默认从游戏库抽 10 个并固定当日清单；通关后由用户选择继续练习、明确标记“我已记住”并归档，或稍后决定。成就词可随时恢复到游戏库。通关不自动等于掌握。
- **D-016** 2026-12-02 / 大脑提议、symbi 同意产品方向：M5 扩展音频时可使用 OpenJLPT / ToFugu 既有许可条件下，经验证可用的男声与女声真实录音；准确记录 voice，无法确认时标 unknown，不猜测。M3 男声 10 词仅是早期 MVP 白名单，不是以后扩展的硬上限。不得使用来源不明或未经授权录音。

- **D-017** 2026-12-02 / Muse 实现、待大脑审查（M5a 任务书）：**全量词表 ID 规则**：N5 历史 ID（`n5-0001`…，按固定文件顺序）原样保留、永不重编号，并由 `data/words/source-ids.json` 给出到 OpenJLPT source ID 的完整映射（导入脚本逐条核对 word/reading/meaning，漂移即失败）；N1–N4 的项目 ID = `<级别小写>-<OpenJLPT source id>`（如 `n1-1cf257772e`），由固定 source ID 确定性生成，重跑不变。metadata overlay 覆盖全量目录的可达性（jlptLevel 取词条自身 level，新词 priority/scenes 默认空，不猜测；存储方式见 D-018 稀疏 overlay）。理由：旧 ID 已被关卡、音频与用户进度引用；source ID 是上游稳定标识，派生 ID 可复现、可审计。

- **D-018** 2026-12-02 / 大脑审查（M5a PR #12）：**metadata overlay 必须稀疏**：只存储带人工整理值（priority / scenes）的词条，不为无标注词生成默认记录；`jlptLevel` 一律取词条自身的 `level` 字段，不在 overlay 中重复保存；未命中 overlay 时运行时返回默认值。此决定取代 D-017 中「overlay 扩展到全量 7,811 词」的实现方式（全量默认记录使主 JS 包从 274 KB 膨胀到 724 KB；稀疏化后 236,541 B / gzip 49,744 B）。

- **D-019** 2026-12-02 / Muse 实现、待大脑审查（M5b 任务书）：**可玩清单与关卡按需加载**：唯一可玩清单 `data/words/playable.json` 只能由 `scripts/build-playable.ts` 从实际验证通过的工件生成（词条 + 音频解码/时长/大小/SHA-256 + mask + 3 seed 关卡 validateLevel/replay/≥30 箭头，四门全过才计入），不得人工填写数量；声线按基频中位数保守分类（<145 Hz male、>175 Hz female、中间带 unknown），不强行归类。【此句的声线分类规则已被 D-020 取代，见下。】关卡文件自 M5b 起放 `public/levels/<wordId>.json` 并在进入单词时按需 fetch（取代 data.ts 的 eager glob 打包；旧 `data/levels/` 删除，12 个历史候选词的关卡重生成结果逐字节一致）；应用只打包紧凑索引 `playable-index.json`。glyph PNG 为构建期产物（prebuild 生成，不经 git）。理由：D-014 的门槛必须可机器审计，且 500+ 关卡不能进首屏 JS。

- **D-020** 2026-12-02 / 大脑审查（M5b PR #13）：**声线标注不得以基频推断说话人身份**：单条录音的基频中位数不能可靠区分 Kenichi 与 Kyoko，故 M5b 新增录音一律标 `unknown`（基频只作为测量数据保存在 manifest，不作标注依据）；只有 M3 已确认的 10 个 MVP 男声资产保留 male 标注。此决定收紧 D-016 的执行口径（D-016 的「无法确认时标 unknown」以本决定为准：基频分类不构成「确认」），并**取代 D-019 中以基频中位数分类声线的规则**（D-019 的其余部分——可玩清单生成、关卡按需加载、紧凑索引、glyph 构建期生成——继续有效）。声线标注不影响 playable 资格。

- **D-021** 2026-12-02 / Muse 实现、待大脑审查（M5c 任务书）：**存档升级为 `remember.progress.v2`**（`src/app/game-store.ts`）：gameProgress（M4b 语义与活动会话机制不变）/ gamePool / achievements / dailyChallenge / orphans 分开保存。v1 迁移只在 v2 不存在时运行一次：gameProgress 原样保留（未知 ID 入 orphans 不丢弃）；reviewStatus.mastered → achievements（achievedAt 取原 updatedAt，绝不进 gamePool）；learning → gamePool——但仅限 playable 词：v1 词库页可给全部 674 个 N5 词标状态，不可玩词的标记原样保留在 orphans.reviewStatus，不进游戏库/成就（否则每日挑战会抽到无法启动的词）；v2 若不可解析，先把原始字节备份到 `remember.progress.v2.corrupt` 才允许用 v1 恢复覆盖，备份写失败则只在内存恢复、绝不动盘上原文（PR #14 审查修正）；未分类的 10 个 MVP playable 词默认加入首次 gamePool（新装同样播种，保证打开即可玩）；v1 键永久保留为备份，迁移幂等，v2 写失败不覆盖 v1。旧字典式词库页与 `setReviewStatus` 入口随 M5c 退役——掌握状态从此只有一个写入口：通关后用户亲手点「我已经记住了」（`markRemembered`），与 D-010 一致。每日挑战快照存本地日期 + wordIds + completedWordIds，只从当前 gamePool 抽词。

- **D-022** 2026-12-02 / symbi 批准、大脑定义（M6 任务书，PR #15）：**英文优先 + 极简文案**：全部玩家可见 UI（导航、按钮、对话框、空状态、错误、aria 标签、About）使用简洁英文，统一词汇（Play / Continue / Reroll / Add / Remove / Library / Achievements / Remembered）；日语词汇与假名读音保持日语，释义保持英文；删除不帮助下一步行动的解释段落与冗余统计。功能、规则、音频、存档语义不变；世界地图等视觉大改版属 M8，不在 M6 范围。

- **D-023** 2026-12-03 / symbi 明确批准（GitHub Issue #18 / I18，PR #20）：**I18 的可调难度允许在游戏运行时按需生成关卡**，作为 D-008 与 `AGENTS.md`「关卡离线生成并提交；游戏运行时不生成关卡」规则的**窄范围、明确例外**。例外仅适用于 I18 定义的、由现有词条 mask 和确定性 seed 驱动的难度预览/开局生成流程；每个结果仍必须通过 `validateLevel(level, mask)` 与 solver replay，失败不得展示，Worker / 超时 / fallback 保护按 I18 实现执行。它不授权任意运行时生成、远程生成、改变箭头规则或放宽可解性门禁；既有预生成关卡仍保留为 fallback。理由：产品负责人在 Issue #18 明确要求连续难度，必须让玩家在开局前选择实际生成的难度，而非仅切换预生成档位。后续若要扩大此例外，必须另行记录决策。
- **D-024** 2026-12-06 / symbi（产品负责人）直接决定：**可玩词库扩容 + 无录音词以 TTS 补齐**。(1) `build-playable` 不再以每级 105 词为上限：录音库（Tofugu/WaniKani，固定 commit）全部候选逐词处理，通过原四门（词条、音频解码/时长/大小、mask、3 seed 关卡 validateLevel + replay + ≥30 箭头）的共 **3,129 词**（N1 806 / N2 571 / N3 919 / N4 392 / N5 441）。(2) 无匹配录音（或录音不合格）的词改走同一 mask/关卡门，通过者以 **TTS** 形式可玩（共 **3,282 词**）：运行时由设备自带日语语音合成朗读存储的假名读音，数据中如实标注 `audioSource: "tts"`、不进音频 manifest。此条**明确取代** `AGENTS.md`「读音靠预置音频文件，不要把 speechSynthesis 当作主方案」的旧规矩（负责人本人在 2026-12-06 对话中拍板："没有的就用那个 TTS 合成补嘛"）；真人录音仍是首选来源，TTS 只补录音库没有的词。(3) 词数据（关卡/mask/笔画）改以 **分片文件**部署（`public/word-data/shard-*.json`，每片 8 词，按可玩索引顺序）：每词一文件在数千词规模下会超过部署平台的文件数上限；分片是同一离线工件的打包形式，不改变 D-019 的可审计生成规则。可玩总数 **6,411 / 7,811**（其余 1,400 词未过 mask/关卡门）。声线标注、MVP10 兼容、D-020 等既有决定不变。

- **D-025** 2026-12-19 制定、2026-12-20 按产品负责人任务书重写 / symbi：**语境例句学习（My Sentence）+ N1 词表审计；删除用户自写句子笔记本**。学习理念：不背孤立字符，靠真实语境记词。(1) N1 可玩 2,574 词逐词审计（KEEP 2,076 / KEEP_WITH_CONTEXT 338 / EXCLUDE 135 / MANUAL_REVIEW 25；标准是独立词汇价值而非字数，单字词 282 个中排除 116、保留 163）。EXCLUDE 从活跃学习池移除（新局/每日/可添加池），原始目录与 ID 不动，已有进度/成就/存档仍可解析、不静默删除；审计记录 `data/curation/n1-word-audit.json` + `docs/N1-WORD-AUDIT.md`。MANUAL_REVIEW 暂保留可玩、无例句，等裁决。(2) 保留词 2,414 个各 1–3 句原创例句（共 4,818 句，平均 2.00）：开发期 LLM 生成 + 独立第二遍 LLM 审查（重写 231 句；非母语者验证），静态 JSON `data/curation/n1-example-sentences.json` 懒加载；运行时无 LLM 调用、无 API key、无付费服务。例句含 ja 原文、全假名读音（发音式：は→わ/へ→え/を→お）、英文翻译，无 romaji。(3) 游戏画面单词+意思正下方、棋盘上方 "My Sentence" 区：日语句最突出、每句独立 Play、下方假名、再下方英文；无例句的词不显示占位。(4) Play 读 ja 原文（不读 kana），`lang="ja-JP"`，只用已验证本地语音（`localService === true`）；远程或本地性未知的语音一律拒绝，无本地日语语音时明示不可用，绝不静默把句子发给远程 TTS。单词 MP3 与 D-024 词级 TTS 不变。(5) 删除 My Sentences 页面/增删改/localStorage 笔记本（2026-12-19 原方案作废）。

## 待定

- **P-001** App 还是小程序先做（D-004）
- **P-002** 是否加“复习模式 / 错词本”“笔顺模式”（暂放 backlog）
- **P-003** 部署位置（GitHub Pages / Cloudflare Pages / 其他）
