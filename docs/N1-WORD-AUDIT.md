# N1 词汇审计报告（2026-12-20）

PR #29（D-025）：Remember 的学习理念从孤立字符记忆改为语境例句记忆。本报告记录 N1 可玩词表的逐词审计；完整逐条记录见 `data/curation/n1-word-audit.json`，例句见 `data/curation/n1-example-sentences.json`，运行时排除名单见 `data/curation/excluded-word-ids.json`。

## 方法

- 范围：N1 目录 3,070 词中当前可玩的 **2,574** 词（其余未通过既有关卡生成/可玩性门槛，本次不自动纳入）。
- 流程：LLM 分 18 批逐词审计 + 原创例句生成（gen-v1），再由独立第二遍 LLM 审查逐批复核（review-v1：改错假名读音、重写不自然句子、纠正错误决定），最后程序化校验覆盖率/假名字符集/目标词出现/去重。**这是 LLM 审查，不是母语者人工验证。**
- 标准：是否值得作为独立词汇学习项并能用真实句子教懂；不按字数一刀切。单字词中真正独立成词的保留（如独立用法成立者），仅作构词成分/词缀/碎片的排除。合法但正式/冷门的 N1 词不因不常用而排除。
- 例句：全部为本项目原创（LLM 生成 + 独立审查），未复制词典/教材/付费材料。每词默认 2 句、1–3 句，含日语原文、全假名读音、英文翻译。假名行为发音式读音（助词 は→わ、へ→え、を→お）。

## 结果

| 决定 | 数量 |
|---|---|
| KEEP | 2076 |
| KEEP_WITH_CONTEXT | 338 |
| EXCLUDE | 135 |
| MANUAL_REVIEW | 25 |
| 合计 | 2574 |

- 保留词 2414 个，全部有例句：共 4818 句，平均 2.00 句/词。
- 独立审查重写例句 231 句；决定被审查改判 9 条（另有条目级修订，见审计 JSON 的 reviewNotes）。
- EXCLUDE 词从活跃学习池移除（新局/每日挑战/可添加池不再出现），但原始目录与 ID 不动，已有进度/成就/存档仍可按 ID 解析，不静默删除。
- MANUAL_REVIEW 词暂不进入例句覆盖，也未被排除出可玩池（决定未定，不冒充已审）；清单见下，等产品负责人裁决。

## EXCLUDE 清单（135）

- 児（こ）— 児 read こ is a bound element (孤児, 園児); standalone 'child' is 子.
- 乙（おつ）— 乙 おつ is attributive/archaic (乙な味) or a rank label, not a useful independent word.
- 丁々（とうとう）— Literary mimetic for clashing sounds; not an independent useful vocabulary item.
- 非（ひ）— Prefix 非- (non-/un-), not an independent word.
- 体（てい）— 体 read てい is bound (suffix/compound element); standalone word is からだ.
- 未（ひつじ）— Zodiac sign label (Ram), not a useful independent vocabulary word; 未 is otherwise a prefix.
- 偏（へん）— 偏 へん is a radical name/bound element, not an independent word.
- 故（こ）— Prefix meaning 'the late' (e.g. before a deceased person's name); bound, not an independent vocabulary item.
- 圏（けん）— Suffix-like bound morpheme (e.g. 首都圏, 圏内); not used as an independent word.
- 字（あざ）— Address element meaning a section of a village, used in place names; not a useful independent vocabulary item.
- 画（かく）— Counter/bound morpheme for kanji strokes (e.g. 一画); not an independent noun.
- 店（てん）— Reading てん is a bound suffix in compounds (本店, 支店); the standalone word for shop is 店 (みせ), a different reading.
- 液（えき）— Bound morpheme in compounds (液体, 血液); rarely stands alone as an independent word.
- 原（げん）— Prefix meaning original/primitive in compounds (原作, 原料); bound, not an independent word.
- 鼠（ねず）— Reading ねず is bound (e.g. 鼠色); the animal word is 鼠 (ねずみ), so this entry as given is misleading.
- 長（おさ）— 長 read おさ (chief) is bound/archaic, mainly in compounds; not a standalone learner word.
- 戸（こ）— 戸 read こ is a counter suffix for houses, not an independent vocabulary item.
- 弱（じゃく）— 弱 read じゃく is a bound suffix (e.g. after numbers); the standalone word is 弱い (よわい).
- 助（じょ）— 助 read じょ is a bound prefix/suffix element; not an independent word.
- 番目（ばんめ）— 番目 is an ordinal-number suffix, not an independent vocabulary item.
- 前（ぜん）— 前 read ぜん is a bound prefix (former/previous); the standalone word is まえ.
- 喫茶（きっさ）— 喫茶 is mainly bound in compounds such as 喫茶店; sentences using 喫茶店 do not teach 喫茶 as an independent item.
- 流（りゅう）— 流 read りゅう is a bound suffix meaning style of (e.g. 自己流), not an independent word.
- 艶（えん）— 艶 read えん is bound in compounds; standalone charm is つや. Not an independent learner word.
- と（と）— と is a grammatical particle/conjunction, not an independent vocabulary item.
- 情（じょう）— 情 read じょう is bound in compounds; standalone feeling is なさけ. Not independent here.
- 織（おり）— 織 read おり is a bound noun stem (as in 織物), not a standalone word without okurigana.
- 魂（こん）— 魂 read こん is bound in compounds; standalone soul is たましい. Not independent here.
- 様（さま）— Honorific suffix 〜様 and bound element; not an independent vocabulary item in this sense.
- 権（けん）— Bound morpheme in compounds like 権力/選挙権; not used independently in modern Japanese.
- 宛（あて）— Suffix 〜宛 (addressed to) attached to names; not independent vocabulary.
- 沿い（ぞい）— Suffix 〜沿い (along) attached to nouns; not independent vocabulary.
- 住（じゅう）— Bound morpheme in compounds like 住所/居住; not independent vocabulary.
- 弟（おと）— Modern standalone reading is otouto; oto is only a bound/archaic form, not an independent word.
- 毎（ごと）— Bound suffix meaning each/every, as in higoto; not an independent word.
- 共（とも）— Bound/particle-like form; not an independent modern vocabulary item on its own.
- 症（しょう）— Bound suffix in words for symptoms/illness; not an independent word.
- 街（がい）— Catalog reading がい is a bound suffix meaning ~street/quarters, not an independent word (standalone まち is a different reading).
- 天津（あまつ）— Archaic bound modifier (as in 天津神), not an independent modern vocabulary item; also easily confused with the place-name reading.
- 等（とう）— Suffix meaning etc. attached to nouns, not an independent vocabulary item with this reading.
- 向け（むけ）— Suffix-like form meaning intended for, attached to a preceding noun rather than used independently.
- さん（さん）— Honorific suffix attached to names, not an independent vocabulary item
- 期（き）— Bound morpheme for periods, normally used in compounds or with counters
- 同（どう）— Bound prefix-like element meaning the same, not independent vocabulary
- 制（せい）— Bound morpheme for systems and control, not a standalone vocabulary item
- 付き（つき）— Suffix meaning attached or furnished with, not independent vocabulary
- 個（こ）— Counter for objects, a grammatical fragment rather than independent vocabulary
- 節（せつ）— Bound morpheme for sections or nodes, not standalone vocabulary in this reading
- 乾（けん）— Bound classical morpheme for heaven or emperor, not independent modern vocabulary
- 冊（さつ）— Counter for books; a bound counter suffix, not an independent vocabulary item.
- 否（いな）— Archaic bound negation seen in set phrases; not a standalone modern word.
- 会（え）— Bound morpheme meaning understanding in compounds only; not an independent word.
- 周（しゅう）— Bound element for circuit/lap in compounds and counters; not a standalone word.
- 重（え）— Suffix meaning -fold/-ply; a bound suffix, not an independent word.
- 了（りょう）— Bound element meaning finish/understanding in compounds; not standalone.
- 南（なん）— Reading なん is a bound on-reading used in compounds like 南北; standalone south is みなみ, so this entry is not an independent word.
- 三（み）— Reading み is a bound form seen in counters like 三つ; it is not an independent word for three.
- 版（はん）— Reading はん for edition is a bound suffix-like element (〜版, e.g. 英語版); it does not stand alone as an independent word.
- 人（じん）— Reading じん is a bound suffix-like element (〜人, e.g. 日本人); standalone person is ひと, so this is not an independent word.
- 実（じつ）— Reading じつ appears mainly in fixed forms like 実は and 実に; it is not a freely independent noun meaning truth in modern usage.
- 種（しゅ）— Reading しゅ is a bound element in compounds and suffix-like use (〜種); standalone seed/kind is たね, so this entry is not independent.
- 難い（かたい）— Reading かたい is mainly a bound suffix-like element (〜難い, e.g. 信じ難い); it rarely stands alone as an independent adjective.
- 過ぎ（すぎ）— 過ぎ is a bound suffix-like element (〜過ぎ, e.g. 食べ過ぎ, 三時過ぎ) rather than an independent word meaning past/after.
- 製（せい）— Suffix meaning '-made'; bound morpheme, not an independent word
- 歎（たん）— Bound kanji (感歎 etc.); not an independent vocabulary item
- 仏（ふつ）— Abbreviation prefix for France (仏語・仏国); bound, not standalone
- 派（は）— Suffix-like element (〜派 faction/school); bound, not standalone
- 員（いん）— Suffix meaning member (会社員 etc.); bound morpheme
- 群（ぐん）— ぐん is bound/technical (症候群, math group); not general independent vocabulary
- 初（はつ）— Prefix meaning first/new (初雪・初恋); bound, not standalone
- 溝（こう）— Reading こう is an enormous number unit (10^32), a bound numeral fragment, not independent vocabulary; ditch sense reads みぞ.
- 管（かん）— Reading かん is bound (水道管 etc.); standalone pipe is 管 くだ. Not independent with catalog reading.
- 給う（たまう）— Archaic honorific auxiliary (〜たまう), grammatical fragment not suited to independent vocabulary learning.
- がる（がる）— Suffix-like auxiliary verb fragment (〜がる), not an independent vocabulary item.
- 園（えん）— Reading えん is a bound suffix (動物園/幼稚園); standalone garden is 園 その.
- 新（しん）— Prefix/bound morpheme (新〜); not an independent word with reading しん.
- 発（はつ）— Bound suffix/counter (〜発); not independent vocabulary.
- 作（さく）— Bound suffix (名作/〜作) with reading さく; not independent vocabulary.
- 諸（しょ）— Prefix (諸〜) meaning various; bound morpheme, not independent.
- 優（やさ）— Reading やさ is only the stem of 優しい; standalone 優 is not an independent word with this reading/meaning.
- 費（ひ）— Bound suffix meaning cost (e.g. 光熱費); does not stand alone as a word.
- 次（じ）— Reading じ is bound (次回, 次第); the independent word is 次 (つぎ), a different entry.
- 館（かん）— Bound suffix for buildings (図書館, 旅館); not an independent word.
- 棟（とう）— Bound counter/suffix for buildings (e.g. 一棟, 病棟); standalone word is 棟 (むね).
- 衆（しゅう）— Bound morpheme (大衆, 群衆); does not stand alone as a word.
- 甲（きのえ）— Archaic calendar stem きのえ; not a useful independent vocabulary item, and listed meanings belong to other readings.
- 分（ふん）— Counter suffix for minutes; bound to numbers, not an independent word.
- 御（ご）— Honorific prefix ご-; bound prefix, not an independent word.
- 財（ざい）— Bound morpheme (財産, 財布); does not stand alone as a word.
- 代（しろ）— Reading しろ is archaic/bound (代物); not a useful independent word.
- 料（りょう）— Bound suffix for fees/materials (授業料, 原料); not an independent word.
- 仙（せん）— Bound morpheme (仙人); does not stand alone as a useful word.
- 的（てき）— Suffix -like/-typical; grammatical fragment, not an independent word.
- 反（たん）— Bound counter/unit for cloth and land; not an independent vocabulary item.
- 年生（ねんせい）— Bound suffix after a numeral (e.g. third-year student); not independent.
- 号（ごう）— Bound counter/suffix for numbers and issues; not independent.
- 際（きわ）— Bound element in compounds like 窓際; bare use is not a useful independent item.
- 庁（ちょう）— Bound suffix for government agencies; not independent.
- 畳（じょう）— Bound counter for tatami-mat room size; the mat itself is a different reading.
- 系（けい）— Bound suffix for systems/groups (e.g. solar system); not independent.
- 状（じょう）— Bound morpheme used as suffix/component (letter, state); not an independent vocabulary item meaning 'shape'.
- 科（か）— Bound suffix for departments/sections (e.g. internal medicine, subject); not used independently.
- 女史（じょし）— Honorific title suffix attached to surnames; not an independent vocabulary item.
- 輪（りん）— Counter suffix for wheels/flowers with reading rin; standalone ring is wa, a different item.
- 巻（まき）— Counter/suffix for volumes (e.g. first volume); not an independent vocabulary item.
- 象（しょう）— Bound morpheme meaning phenomenon, not an independent word.
- 編（へん）— Bound suffix/counter for parts of a book, not independent vocabulary.
- 役（えき）— Bound historical morpheme for campaign, not independent modern vocabulary.
- 尉（じょう）— Bound rank suffix, not an independent vocabulary item.
- 泊（はく）— Counter suffix for nights of a stay, not independent vocabulary.
- 総（そう）— Bound prefix meaning total/general; not an independent word.
- 超（ちょう）— Bound prefix meaning super-/ultra-; not an independent vocabulary item.
- 傑（けつ）— Bound morpheme meaning excellence; not used as an independent word.
- 第（だい）— Bound ordinal prefix; not an independent word.
- 再（さい）— Bound prefix meaning re-/again; not an independent word.
- 商（しょう）— Bound morpheme (quotient/commerce); not an independent vocabulary item.
- 観（かん）— Bound morpheme (as in 景観・観点); not a standalone vocabulary item with this reading.
- 枚（まい）— Counter suffix for flat objects; grammatical fragment, not an independent vocabulary item.
- 階（かい）— Counter suffix for floors/stories; grammatical fragment, not an independent vocabulary item.
- 校（こう）— Bound suffix (-school) / bound morpheme; not a standalone vocabulary item.
- 嬢（じょう）— Bound suffix (as in お嬢さん・令嬢); not used as a standalone vocabulary item.
- 易い（やすい）— In modern use mainly the grammatical suffix 〜やすい; as an independent adjective it is literary and easily confused with 安い.
- ヶ月（かげつ）— Counter suffix for months; grammatical fragment, not an independent vocabulary item.
- 生（き）— 生 read き is a bound prefix (生ビール); not an independent word.
- 箇箇（ここ）— Rare variant spelling of 個々; ここ is misleading as it usually means here.
- 画期（かっき）— Bound stem only used in 画期的; not independent.
- 共産（きょうさん）— Bound stem in 共産党/共産主義; not standalone.
- 問（もん）— 問 read もん is bound in compounds/counters; not independent.
- 末（うら）— 末 read うら tip is archaic; no independent modern usage.
- 室（しつ）— 室 read しつ is a bound suffix in compounds; not standalone.
- 塩（えん）— 塩 read えん is a bound compound reading; standalone salt is しお. Not an independent item at this reading.
- 相（あい）— 相 read あい is a bound prefix; not independent.
- 匹（ひき）— Counter for small animals; grammatical fragment.
- 着（ちゃく）— Counter for clothing/arrival; grammatical fragment.
- 歳（さい）— Reading さい is a bound age-counter suffix, not an independent vocabulary item.

## MANUAL_REVIEW 清单（25）

- 悪日（あくび，unlucky day）— 悪日 reading あくび conflicts with あくにち and homophone 'yawn'; rarely used, needs verification.
- 宝器（ほうき，treasured article or vessel; outstanding individual）— 宝器 is archaic/rare; usefulness as independent N1 vocabulary is doubtful.
- 悪口（あっこう，abuse; insult; slander; evil speaking）— Catalog reading あっこう is not the everyday reading (わるくち) and あっこう survives mainly in compounds such as 悪口雑言; standalone sentences would teach a misleading reading, so manual review.
- 一定（いちじょう，fixed; settled; definite; uniform; regularized; defined; standardized; certain; prescribed）— Catalog reading いちじょう is a nonstandard variant; modern standard reading of 一定 (including 一定の) is いってい. Sentences teaching いちじょう would mislead; needs catalog reading correction before use.
- 門（かど，gate）— Catalog reading かど is literary; the modern standalone word for a gate is usually もん. Resolve intended reading before teaching.
- 眼鏡（がんきょう，spectacles; glasses）— Catalog reading がんきょう is a rare formal reading; everyday reading is めがね. Reading to be resolved before teaching.
- 地方（じかた，area; locality; district; region; the coast）— Catalog reading じかた (locality/coast) conflicts with common reading ちほう (region); resolve intended reading before teaching.
- 悪い（にくい，hateful; abominable; poor-looking）— Catalog reading にくい for 悪い is archaic; modern word for hateful is 憎い and 悪い is normally わるい, so entry is misleading.
- 合わせ（あわせ，joint together; opposite; facing）— Noun use is narrow (e.g. blended miso) and catalog gloss is vague; independent teachable sense unclear.
- 興業（こうぎょう，industrial enterprise）— Rare formal term; catalog gloss 'industrial enterprise' is doubtful and natural independent usage is unclear.
- 作物（さくぶつ，literary work）— Catalog meaning 'literary work' conflicts with 作物 さくぶつ meaning crops; meaning must be corrected before teaching
- 何々（どれどれ，which (emphatic)）— Catalog reading and meaning for 何々 are unclear; どれどれ usage and sense need verification
- 梯子（ていし，ladder; stairs）— Catalog reading ていし conflicts with dominant everyday reading はしご for ladder; intended reading cannot be reliably established in a natural sentence
- 中腹（ちゅうっぱら，irritated; offended）— Text 中腹 normally reads ちゅうふく (mountainside); catalog reading ちゅうっぱら (irritated) belongs to 中っ腹. Conflicting entry.
- 強気（ごうぎ，great; grand）— Catalog reading ごうぎ with meaning great/grand conflicts with usual 強気 つよき (bullish); ごうぎ normally 豪儀. Unreliable entry.
- 出切る（できる，to be out of; to have no more at hand）— Rare verb easily confused with 出来る (dekiru); reading/usage cannot be reliably established from catalog.
- 予言（かねごと，prediction; promise; prognostication）— Catalog reading kane-goto is archaic; standard reading is yogen, so the intended entry is unclear.
- 認める（したためる，to write up）— Catalog reading shitameru (write) conflicts with the usual mitomeru; intended entry is unclear.
- 凝らす（こごらす，to freeze; to congeal）— 凝らす usually read こらす (devote/concentrate); こごらす 'freeze' is obscure and reading/meaning cannot be reliably pinned for learners.
- 利根（りこん，intelligence）— 利根 りこん for intelligence is archaic; modern use is mostly a proper name, usefulness unclear.
- 捲る（まくる，verb suffix to indicate reckless abandon to the activity）— Catalog meaning is the bound verb suffix sense; independent verb sense roll up differs.
- 奴（やっこ，servant; fellow）— 奴 read やっこ servant is archaic; common reading is やつ, status unclear.
- 濠（ごう，moat）— 濠 read ごう standalone moat is rare; usual word is 堀, status unclear.
- 天皇（すめらぎ，Emperor of Japan）— Catalog reading すめらぎ is archaic; standard reading is てんのう.
- 丈夫（じょうふ，hero; gentleman; warrior; manly person; good health; robustness; strong; solid; durable）— Catalog conflates じょうふ hero with じょうぶ sturdy senses.
