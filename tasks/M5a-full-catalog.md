# M5a — 导入 N1–N5 完整 JLPT 参考词表

状态：已交付（PR 待审查，2026-12-02）。依赖：M4c（已合并）。对应设计：docs/PRODUCT-EXPERIENCE.md 第 2、8、10、11 节。

## 目标

把 OpenJLPT 固定版本的 N1–N5 完整 7,811 个词纳入本项目数据层，为后续每级 100 个可玩词和个人游戏库提供完整、稳定、可追溯的词汇目录。本任务只做数据导入、ID 兼容、来源记录和测试，不负责扩展 500 个关卡或改首页 UI。

## 固定来源与数量

- 仓库：evanclan/OpenJLPT
- commit：0d1d3410bec90bd4098a7c72de820543cb4f707c
- 路径：data/json/vocab/n1.json 到 n5.json
- 许可证：CC BY-SA 4.0，遵守上游 NOTICE / per-field attribution 要求并更新 LICENSES.md。
- 数量必须精确：N1 3,070；N2 1,778；N3 1,659；N4 630；N5 674；总计 7,811。上游 data/json/meta.json 同时包含该统计。

## 必须完成

1. 固定版本抓取脚本覆盖 N1–N5；正常测试、build 和 Cloudflare 构建离线运行，不得在网页运行时请求上游。
2. 保存可复现的源快照 / 归一化数据，并记录 commit、文件 SHA、许可证与生成方式。
3. 统一成项目的 Word 数据模型，至少保留：项目 word ID、OpenJLPT source ID、level、日语表记、reading、英文释义。原始 examples、POS 等数据可以留在 source snapshot；不要为了本任务把全部例句塞进首屏 bundle。
4. **兼容现有 N5 ID**：当前 n5-0001 等 ID 已被进度、关卡、mask 和音频清单引用，不能直接重编号。N5 当前 ID 必须原样保留，并建立到 OpenJLPT source ID 的可验证映射。N1–N4 使用由级别 + OpenJLPT 稳定 source ID 构成的确定性 ID，重跑导入不能改变 ID。
5. 查重与引用完整性：word ID 全局唯一；源 ID 唯一或重复项有明确解释；每个 level 的记录数精确；audio / metadata / playable 清单不得指向不存在的词。
6. 更新 metadata schema / 生成脚本，使 N1–N4 新词可以有 metadata overlay，但没有人工依据时 priority、scene 保持空，不允许猜测词频或场景。
7. 更新 LICENSES.md，明确完整 N1–N5 词表和所有上游归属。

## 验收

- [x] 五级分别达到指定记录数，总计 7,811。
- [x] 每条有非空稳定 ID、level、text、reading；释义按源数据保留。
- [x] N5 旧 ID 全部原样保留，旧 M4b progress 与 M3 audio 引用仍指向同一单词。
- [x] 新 N1–N4 ID 对相同 source commit 重跑完全确定。
- [x] 全局 ID、词条和 overlay 引用完整性测试通过。
- [x] 不在 runtime/build/test 过程中依赖网络；只在显式 download/update 命令中联网。
- [x] LICENSES / About attribution 完整。
- [x] PR 提供五级数量报告、N5 ID 映射样例和测试证据。

## 不要做

- 不改箭头核心规则、现有 N5 word IDs、已有音频 ID 和 progress schema。
- 不把社区级别说成 JLPT 官方词汇分类。
- 不把未经审校的优先级、场景或中文释义写入源词表。
- 不实现 500 个关卡；这属于 M5b。
- 不改首页和游戏库 UI；这属于 M5c。
