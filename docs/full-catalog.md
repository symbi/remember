# 全量词表（M5a）— N1–N5 数据基础

## 来源

- OpenJLPT（`evanclan/OpenJLPT`），固定 commit
  `0d1d3410bec90bd4098a7c72de820543cb4f707c`，目录 `data/json/vocab/`。
- 许可证 CC BY-SA 4.0；上游归属（JMdict / KANJIDIC2、Jonathan Waller
  的 JLPT 列表、Tatoeba）见 `data/raw/openjlpt-NOTICE.md` 与 `LICENSES.md`。
- 这是社区整理的参考词表，**不是 JLPT 官方发布的词汇表**（官方不发布词表）。

## 数量（与上游 meta.json 一致）

| 级别 | 词数 |
| --- | ---: |
| N1 | 3,070 |
| N2 | 1,778 |
| N3 | 1,659 |
| N4 | 630 |
| N5 | 674 |
| 合计 | 7,811 |

## 文件

- 原始快照：`data/raw/openjlpt-n1.json` ～ `openjlpt-n5.json`、`openjlpt-meta.json`
  （上游原文件，逐字节保存；校验 SHA-256 在 `data/words/catalog-provenance.json`）。
- 归一化数据：`data/words/n1.json` ～ `n5.json`，字段
  `id / sourceId（N1–N4 文件内）/ level / text / reading / meaning_en`。
  例句、POS 等大字段只留在原始快照，不进运行时数据。
- 映射：`data/words/source-ids.json` — 全部 7,811 个项目 ID → OpenJLPT source ID。
- 元数据 overlay：`data/words/metadata.json` 是**稀疏 overlay**（v2）——只存有
  人工整理值的词条（当前 12 个候选词），其余词条运行时解析为默认值
  （priority 空、scenes 空），jlptLevel 取词条自身的 level 字段，不重复存储。

## ID 规则（D-017）

- N5：历史 ID `n5-0001` … `n5-0674` 原样保留（关卡、音频、用户进度都在引用），
  永不重编号。导入脚本逐条核对 N5 文件与原始快照的 word / reading / meaning，
  任何漂移都会让导入失败，而不是静默改号。
- N1–N4：`n1-<sourceId>` 形式（如 `n1-1cf257772e`），由上游稳定 source ID
  确定性生成；相同输入重跑结果逐字节一致（有测试与重复运行验证）。

## 导入方式

```bash
npm run import-catalog            # 离线：读 data/raw 快照生成 / 校验
npm run import-catalog -- --download   # 仅在需要时联网重抓固定 commit
```

词表部分在 test / build / Cloudflare 构建中不联网（只读本地快照）。注意：M3 既有的音频下载钩子（pretest / prebuild）在音频文件缺失时仍会联网下载音频，那是 M3 的既有行为，不是 M5a 引入的。词表收录 ≠ 可玩：可玩词仍以
「有关卡 + 有已验证音频」为准（当前 10 个），扩大可玩数量是 M5b。
