# M5b 报告 — 五级可玩词构建结果

生成：`scripts/build-playable.ts`。词表 OpenJLPT `0d1d3410bec90bd4098a7c72de820543cb4f707c`；音频 tofugu/japanese-vocabulary-pronunciation-audio `9725e0e7d628ab616e8b14e126d3daa33eba8d36`（CC BY-SA 4.0）。
可玩 = 词条有效 + 音频下载/解码/时长/大小合格 + mask 合格 + 3 个 seed 关卡全部 validateLevel（含 replay）且每关 ≥ 30 箭头。声线标注遵循 D-020：单条录音的基频不能可靠确认说话人身份，故除历史已确认的 10 个 MVP 男声外，其余一律标 unknown（基频只作为测量数据保存在 manifest，不作标注依据）。

| 级别 | 词库 | MP3 候选 | 已处理 | 音频合格 | mask 合格 | 关卡合格 | 最终 playable |
|---|---:|---:|---:|---:|---:|---:|---:|
| N1 | 3070 | 827 | 421 | 110 | 110 | 105 | 105 |
| N2 | 1778 | 592 | 337 | 109 | 109 | 105 | 105 |
| N3 | 1659 | 934 | 184 | 108 | 108 | 105 | 105 |
| N4 | 630 | 418 | 173 | 113 | 113 | 105 | 105 |
| N5 | 674 | 459 | 161 | 115 | 114 | 105 | 105 |

## 排除原因（已处理词条内统计）

### N1

- 没有匹配音频：311
- 箭头数量不足（默认+compact 均 < 30）：5

### N2

- 没有匹配音频：228
- 箭头数量不足（默认+compact 均 < 30）：4

### N3

- 没有匹配音频：76
- 箭头数量不足（默认+compact 均 < 30）：3

### N4

- 没有匹配音频：60
- 箭头数量不足（默认+compact 均 < 30）：8

### N5

- 没有匹配音频：45
- 音频下载失败：1
- mask 太薄/太小（格子数 < 30）：1
- 箭头数量不足（默认+compact 均 < 30）：9

注：处理顺序为词表顺序（N5 先处理历史候选词），达到每级目标后停止；「已处理」之外的词条未逐个判定，不计入排除统计。最终清单见 `data/words/playable.json`（可从该文件自动重算五级数量）。

## 音频汇总

- 实际使用音频：525 个（与 playable 词一一对应），全部来自固定上游 commit，逐个通过 ffmpeg 完整解码、时长（0.2–5 s）与大小（≤ 500 KB）检查，manifest 登记 bytes 与 SHA-256，下载脚本按 bytes + SHA-256 双重校验恢复。
- 声线分布：male 10（历史 MVP 已确认资产）/ unknown 515。第一轮审查指出基频阈值不足以区分 Kenichi 与 Kyoko，已按 D-020 修正：其余录音只有能可靠确认时才标 male/female，目前一律 unknown；这不影响任何词的 playable 资格。
- 署名：Tofugu、WaniKani（CC BY-SA 4.0），见 LICENSES.md 与应用 About。

## 性能与懒加载验证

- 主 JS 包：M5a 合并后 raw 236,541 B / gzip 49,744 B → M5b raw **159,608 B** / gzip **46,678 B**（不升反降：关卡改为按需文件后，原 eager 打包的关卡数据移出主包；应用只打包紧凑的 playable 索引 playable-index.json，完整审计清单 playable.json 不进包）。
- `src/app/data.ts` 已无 eager glob：关卡在 `public/levels/<wordId>.json`，进入某个词的游戏时才 fetch 该词文件（会话内缓存）。
- 实测（本地构建 + 无头 Chrome）：首页 0 个关卡请求、0 个音频请求；点击 N1 卡片后只请求 1 个关卡文件（该词）与 1 张 glyph 图，游戏正常渲染、无 JS 错误。音频 manifest 仍为运行时 fetch 的集中索引，MP3 本体只在进入游戏时按词预加载。
- glyph PNG 改为构建期生成（prebuild 的 build-glyphs，与音频下载同链），不经 git 携带；525 张与 public/levels、public/audio 一起由构建产出。

## 代表性 preview

`docs/m5b-previews/n1.svg` ～ `n5.svg`：每级 6 个代表词的棋盘图（mask 格 + seed 1 箭头），含 compact 参数词、单字词、多字词。逐词 preview PNG 由 build-masks 流程在本机生成（data/masks/preview/，不入库）。

## 验证

- `tests/playable.test.ts` 从磁盘工件重算全部数字：五级计数、词条一致性、音频 bytes/SHA-256/时长、1,575 个关卡逐个 validateLevel + replay + ≥30 箭头、抽样关卡重生成与提交文件逐字节一致、MVP10 资产兼容、M5a 目录测试保持通过。
- 审查修正（第二轮）：压缩 mask（"0"/"1" 字符串行）在测试中必须先解码为 boolean 再传 validateLevel——初版测试误把字符串行直接传入，"0" 在 JS 中为 truthy 使笔画检查失效；已修正，并用变异验证证明测试有效（真实 mask 0 错误、反转 mask 每关 210+ 错误、旧写法 0 错误即空转）。流水线的 ffmpeg 解码检查已加 `-xerror` 严格退出。
