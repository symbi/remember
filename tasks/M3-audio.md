# M3：10 个单词的读音 + 播放器 + 署名

依赖：M0（可与 M1 并行做第 1–3 项）；第 4 项接入游戏需要 M2。对应设计：`docs/DESIGN.md` 第 7、8 节；`docs/IDEAS.md` 的 I-002（素材权利规则）。

## 目标
点一个箭头就真的读出单词。MVP 需要 **10 个**有音频的 N5 单词，“先用真人男声”。

## 要做的事

### 1. 找音频（`scripts/fetch-audio.ts`）
- 来源：**Tofugu / WaniKani 开源的旧词汇发音库**（GitHub：`tofugu/japanese-vocabulary-pronunciation-audio`），男声（Kenichi）。先查看仓库的真实目录和文件命名规则，再写匹配（按 `(汉字, 读音)`）。
- **确认许可证**：读仓库里的 LICENSE 原文，写清楚是 CC BY 4.0 还是 CC BY-SA 4.0（目前说法不一致），结论写进 `LICENSES.md`。
- **覆盖率报告**：对 `data/words/n5.json` 的全部词统计有多少词能找到男声音频，输出 `docs/audio-coverage-n5.md`（覆盖数、缺口列表）。
- 从 M1b 的 12 个候选词里筛出**有音频的 10 个**，写到 `data/words/mvp10.json`。如果有词没有音频，换掉并说明。
- 把这 10 个音频复制到 `public/audio/words/<id>.mp3`。如果原文件只有 ogg，用 ffmpeg 转 mp3。单文件应 < 200KB、时长 ≤ 3 秒；过长的可以测量后裁掉首尾的静音（仅首尾静音，不得改声音本身）。

### 2. 清单 `public/audio/manifest.json`
```json
{ "n5-0001": { "src": "words/n5-0001.mp3", "voice": "male", "source": "tofugu", "license": "<实际许可证>" } }
```

### 3. 播放器 `src/audio/audio-web.ts`（实现 M2 定义的 `AudioPlayer`）
- `unlock()` 在首次用户点击里调用（浏览器自动播放限制）。
- `preload(ids)` 进入关卡前预加载（按需加载，不要一次加载全部）。
- `playWord(id)`：新读音**打断旧读音**（不叠音）。
- `playSfx('fly'|'wrong'|'win')`：用 Web Audio 合成的短音效（可参考原型：正弦波，520→880Hz，约 0.14 秒），不与读音混在一起。
- 某个词没有音频或加载失败：**静默 + `console.warn`**，不崩。`speechSynthesis` 只能作为最后兜底（可用时），不要依赖。

### 4. 接入游戏
把 `audio-web.ts` 接进 M2 的游戏（换掉 `audio-null`）。

### 5. 署名页
做一个“关于 / 致谢”页（`#about`），列出用到的数据和音频来源及许可证。

## 测试与验收
- [ ] `manifest.json` 覆盖 `mvp10.json` 的全部词；每个文件存在、大小和时长符合要求（写成测试）。
- [ ] `playWord` 打断旧读音的单元测试（用假的 Audio 对象）。
- [ ] **真实手机验证**：iOS Safari 和 Android Chrome（至少一个）点箭头都能听到读音。PR 里写清测试的设备。没有真机就明确写“未在真机验证”，由 symbi 验收。
- [ ] `LICENSES.md` 的音频一行已确认实际许可证，“关于”页面署名完整。

## 不要做
- **不要使用 YouTube 或其他来源不明的录音**，不要对录音变声、拼接后当作我们的素材（见 `docs/IDEAS.md` I-002）。
- 不要做语音合成 / 声音克隆（以后再说）。如果某个词没有真人音频，就换词，不要硬补。
