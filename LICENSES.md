# LICENSES — 第三方数据 / 字体 / 音频

> 状态“待核对”= 来自二手说明，**必须到原仓库 LICENSE 确认后再改成“已确认”**。
> 本项目不收费（DECISIONS D-001），但仍要遵守署名和“相同方式共享”要求。

| 资源 | 用途 | 许可证 | 状态 |
|---|---|---|---|
| OpenJLPT（`evanclan/OpenJLPT`，JLPT N5–N1 词表 / 汉字 / Tatoeba 例句） | 词表、读音、释义、例句 | CC BY-SA 4.0 | **已确认**（2026-11-29 在原仓库核对：根目录 `LICENSE` 为 CC BY-SA 4.0 全文，README 的 License 节写明 “Dataset and code: CC BY-SA 4.0”；上游署名见该仓库 `NOTICE.md`：JMdict、KANJIDIC2（EDRDG）、Jonathan Waller 的 JLPT 列表、Tatoeba。本仓库固定 commit `0d1d3410bec90bd4098a7c72de820543cb4f707c`，原始文件存 `data/raw/openjlpt-n1.json` ～ `openjlpt-n5.json`（M5a 起含 N1–N5 全量 7,811 词）及 `openjlpt-meta.json`，同目录附 `openjlpt-LICENSE.txt` 与上游 `openjlpt-NOTICE.md`（JMdict / KANJIDIC2、Jonathan Waller 列表、Tatoeba 的逐项归属以 NOTICE 为准）；归一化数据在 `data/words/n1.json` ～ `n5.json`，来源与校验值见 `data/words/catalog-provenance.json`） |
| Tanos JLPT 词表（Jonathan Waller） | OpenJLPT 的上游之一 | CC BY | 待核对 |
| JMdict（EDRDG） | 词典数据 | CC BY-SA（版本以原站为准） | 待核对 |
| Tofugu / WaniKani 旧词汇发音库（`tofugu/japanese-vocabulary-pronunciation-audio`） | 单词读音（男 Kenichi / 女 Kyoko） | CC BY-SA 4.0 | **已确认**（2026-12-01 在原仓库核对：根目录 `LICENSE` 原文标题为 “Attribution-ShareAlike 4.0 International”，GitHub API 的 license 字段同为 CC-BY-SA-4.0；故 WaniKani 公告的 BY-SA 说法正确，第三方文档的 CC BY 4.0 说法有误。固定 commit `9725e0e7d628ab616e8b14e126d3daa33eba8d36`。许可证全文见 https://creativecommons.org/licenses/by-sa/4.0/（LICENSE 原文含第 3(a) 条署名义务与第 3(b) 条 ShareAlike）。本项目使用的音频文件为原文件未作修改（无需裁剪首尾静音）；若日后按任务书裁剪，须注明已作修改。M5b 起实际使用 525 个音频文件（与五级 525 个可玩词一一对应，固定同一 commit），每个文件经完整解码、时长与大小校验后登记 bytes 与 SHA-256 于 `public/audio/manifest.json`，构建/测试时由下载脚本按 bytes + SHA-256 双重校验自动恢复。上游 README 要求署名 Tofugu 与 WaniKani，且说明录音为男声（Kenichi，东京口音）与女声（Kyoko）混合、文件名不带声线标记；M3 按 D-003 先用男声，用基频分析逐个判定 12 个候选词的声线，只采用判定为男声的 10 个，见 `docs/audio-coverage-n5.md`。M5b 按 D-016 扩展使用该库的录音（525 个）；声线标注按 D-020：单条录音的基频不能可靠确认说话人是 Kenichi 还是 Kyoko，故除 M3 已确认的 10 个男声资产外，其余 515 个一律标 unknown，逐个登记在 manifest 中（基频仅作测量数据保存，不作标注依据）；历史 10 个 MVP 男声资产的 id 与声线保持不变。署名已写入应用内“关于 / 致谢”页） |
| Kanji Alive | 汉字读音 / 例词发音 | CC BY 4.0 | 待核对 |
| Noto Sans JP（google/fonts 仓库 `ofl/notosansjp`，可变字体 `NotoSansJP[wght].ttf`） | 构建期渲染汉字 mask | SIL OFL 1.1 | **已确认**（2026-11-29 在原仓库核对 `ofl/notosansjp/OFL.txt`：Copyright 2014-2021 Adobe，SIL Open Font License 1.1；字体与 OFL 原文存 `assets/fonts/`，固定 commit `66a36c8c94b1a5d992ee4e7f392fccfe4945767c`） |
| KanjiVG（`KanjiVG/kanjivg`） | 笔画中心线 / 笔顺数据（stroke-following 原型） | CC BY-SA 3.0 | **已确认**（2026-12-04 在原仓库核对：根目录 `COPYING` 为 CC BY-SA 3.0 全文，各 SVG 文件头含 “Copyright (C) 2009/2010/2011 Ulrich Apel … Creative Commons Attribution-Share Alike 3.0” 声明，README 同。固定发布 r20250816，tag commit `bd13ffbcc9d85cb86ae98bbbf001d9069220b901`。原型实际使用 3 个字符文件：`data/strokes/raw/06c38.svg`（永，2822 B）、`065e5.svg`（日，2366 B）、`05c71.svg`（山，2259 B），字节数即构建脚本的完整性校验值；采样后的中心线多边形存 `data/strokes/proto.json`（派生数据，同样按 CC BY-SA 3.0 署名）。署名：KanjiVG — https://kanjivg.tagaini.net/ ；许可证：https://creativecommons.org/licenses/by-sa/3.0/ 。覆盖率审计见 `docs/kanjivg-audit.md`，原型说明见 `docs/stroke-following-prototype.md`） |

应用内需要有“关于 / 致谢”页面列出以上来源。
