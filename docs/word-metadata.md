# 单词 metadata 说明（M4b 建立，M5a 改为稀疏 overlay）

`data/words/metadata.json` 是**我们自己的整理层（overlay）**，与 OpenJLPT 原始词表
`data/words/n5.json` 分开存放：原始词表是第三方来源数据（CC BY-SA 4.0），
永远不被我们的整理覆盖；整理只写进 overlay，按 `wordId` 关联。

结构（v2，稀疏）：`{ "version": 2, "entries": { "<wordId>": { priority, scenes } } }`，
**只存有人工整理值的词条**（当前 12 条），不为无标注词生成默认记录；
`jlptLevel` 不存 overlay，取词条自身的 `level` 字段。由
`scripts/build-metadata.ts` 从脚本内的整理表生成。运行时读取在
`src/app/word-metadata.ts`：未命中 overlay 时返回默认值
（priority `null`、scenes `[]`），非法值一律回退为空。

## 字段定义

| 字段 | 类型 | 含义 | 来源 / 依据 |
|---|---|---|---|
| `jlptLevel` | `"N1".."N5" \| null` | 该词所在的 OpenJLPT 词表等级 | **不存 overlay**：取词条自身的 `level` 字段（M5a 起 N1–N5 全量词条都有）。**这是社区词表的归类，不是官方 JLPT 分类**——JLPT 官方从未发布过词汇表，任何地方不得把本字段表述为“官方 N5 词汇”。 |
| `priority` | `number \| null` | **我们自己的学习顺序**（1 = 先学） | 人工整理。目前仅候选 12 词按 `candidates.json` 顺序赋值，其余为 `null`（未排）。**不是词频排名**，不得表述为频率或官方顺序；没有可靠依据时保持 `null`。 |
| `scenes` | `Scene[]` | 使用场景标签 | 人工整理，只能取下面的受控词表；没有把握就留空数组，禁止猜测填充。 |

## 受控场景词表

`日常生活、学校、工作、交通、饮食、时间、健康、家庭、购物、通讯`
（代码常量 `SCENES`，`src/app/word-metadata.ts`）。新增场景必须先改这份文档和
常量，再给词打标签；不允许在数据里临时发明新标签。

## 维护规则

1. 不改 `n5.json`（原始来源）；所有整理只进 `metadata.json`。
2. `priority` 只按我们明确排定的学习顺序赋值；禁止从任何“词频表”批量导入后
   冒称学习顺序，也禁止给没有依据的词编造排名。
3. `scenes` 只给语义明确的词打标签；多场景可以多标，拿不准就留空。
4. 给新词加整理时，在 `scripts/build-metadata.ts` 的整理表里加记录后重跑，
   并核对 `tests/word-metadata.test.ts`（overlay 的 key 必须全部能在完整
   词库中找到，且不允许出现只有默认值的记录）。
5. `jlptLevel` 随词所在词表走：将来 N4 词表的词标 `"N4"`，依此类推；
   仍是社区词表归类，不是官方分类。
