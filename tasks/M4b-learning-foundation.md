# M4b — Learning Progress & Vocabulary Data Foundation

状态：已完成（PR #8 已合并，2026-12-02，main `b899489`；含审查修复 70e205a 活动会话幂等）。依赖：M4a。

目标：建立可靠的学习进度数据层，为后续 N1–N5 入口、词库浏览、进度统计和
句子学习做准备。本阶段只做数据与持久化，不做大规模页面改造。

## 做了什么

### A. 单词游戏进度（`src/app/progress.ts`）
- localStorage 版本化 key `remember.progress.v1`，结构
  `{ v: 1, gameProgress, reviewStatus }`。
- `gameProgress[wordId]`：`gamesPlayed`、`clears`、`lastPlayedAt`、
  `lastClearedAt`（另存内部字段 `session`：当前活动会话 token 与其通关
  是否已计数，不对外暴露）。
- 游戏开始时 `recordGameStart`，通关时 `recordGameClear`；选关卡片在
  `clears > 0` 时显示小字 `✓ 通关 ×N`（唯一的界面变化）。
- 通关计数用**显式活动会话机制**（审查修复，见下）：开始游戏时把会话
  token 持久化为该词的活动会话；通关只在 token 与活动会话一致且该会话
  尚未计过通关时才 +1，计后标记 counted；新会话开始后，旧会话的一切
  迟到事件都被忽略。token 用 `crypto.randomUUID()`（带时间+计数+随机
  回退），跨 tab 不易碰撞。
- 容错：JSON 损坏 / 版本不符 / 条目字段非法 → 丢弃坏数据回退为空进度；
  localStorage 不可用或写入失败（抛错）→ `saveProgress` 返回 false、
  游戏照常运行。全部有单元测试（FakeStorage 注入）。

### B. 游戏进度与真正掌握分开
- `reviewStatus[wordId]`：`{ status: not_assessed | learning | mastered, updatedAt }`，
  默认 `not_assessed`。
- 只有 `setReviewStatus()` 能改它；游戏流程（开始/通关）从不调用。
  **通关 ≠ 掌握**：本阶段不实现间隔重复，也不做任何“通关即记住”的表述。

### C. 音频素材与单词 ID 解耦
- manifest 升级为 v2（`public/audio/manifest.json`）：
  `assets` 按 `audioAssetId` 索引，`wordAudio` 是 wordId → audioAssetId 的引用表。
- `audioAssetId` 由音频素材自身身份生成：`tofugu-<汉字>-<读音>-<声线>`，
  如 `tofugu-学校-がっこう-male`；与 wordId 无关，未来句子音频、女声批次
  都用同一机制（资产可被多个词/句子引用，播放器按 asset 缓存元素）。
- 播放器 `WebAudioPlayer` 对外接口不变（仍 `playWord(wordId)`），内部经
  `resolveAudioAsset(manifest, wordId)` 解析；`scripts/fetch-audio.ts` 与
  `scripts/download-audio-assets.ts` 同步改为 v2。现有 10 个音频文件、
  来源、许可证、署名全部不变（文件路径 `src` 不变）。

### D. 词汇分类 metadata（overlay）
- `data/words/metadata.json`（674 条）+ 生成脚本 `scripts/build-metadata.ts`，
  与 OpenJLPT 原始 `n5.json` 分开，绝不覆盖原始数据。
- 字段：`jlptLevel`（词表成员身份，社区词表归类、非官方分类）、
  `priority`（我们的学习顺序，仅候选 12 词按候选顺序赋值，其余 null，
  **不是词频**）、`scenes`（受控词表，仅候选 12 词按语义标注，其余空）。
- 字段含义、来源与维护规则见 `docs/word-metadata.md`；运行时读取与校验在
  `src/app/word-metadata.ts`。

## 文档状态同步（本 PR 一并）
- M4a 标记已完成（PR #7 已合并，main `3289b415`）。
- M3 保持“已合并、已部署”；**Android/iOS 真机音频验收仍待 symbi**，未写成已完成。

## 验收证据
- 单元测试 70 项全过（progress 13 项、word-metadata 5 项、audio-manifest
  改 v2 后 5 项；含通关不改 reviewStatus、活动会话幂等全套回归、损坏
  JSON/版本不符回退、写入失败不崩、assetId ≠ wordId 解耦断言、metadata
  引用完整性与受控词表）。

## 审查修复（2026-12-02）：通关幂等改为活动会话机制
大脑指出初版只存“最近一次 lastClearToken”：A 通关 → B 通关 → A 的迟到
重复事件会错误地把 clears 计成 3。已改为显式活动会话机制（见上）：
- 回归测试：A clear → 重复 A → 仍 1 次；A clear → B clear → 迟到 A →
  仍 2 次；刷新（从存储重载）后同 token 再 clear → 不增加；新会话开始后
  旧 token 完全不能影响新会话；reviewStatus 仍不受通关影响。
- 浏览器复验：通关后存储中 session.clearCounted=true、token 为 UUID；
  徽标刷新保留、MP3 正常、零页面错误。
- 浏览器实测（构建产物，无头 Chrome，390×844）：进入学校 → 进度写入
  gamesPlayed 1；按 solution 通关 → clears 1 且 reviewStatus 仍为空；
  MP3 经新 manifest 正常请求；选关页显示 `✓ 通关 ×1`，刷新后仍在；
  第二次通关 → gamesPlayed 2 / clears 2；把进度 JSON 改坏后刷新 →
  棋盘正常渲染、进度重写为新数据、页面零错误；其他单词进度不受影响。
- typecheck / lint / test / build 全过。

## 没做（后续阶段）
N1–N4 导入、首页改版、词库浏览页、间隔重复、句子学习、云端存档、
界面重设计——均未触碰；游戏规则、关卡生成、`src/core/` 未改动；
M4a 棋盘缩放未改动（浏览器实测中一并回归）。
