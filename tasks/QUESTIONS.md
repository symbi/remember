# QUESTIONS — Muse 的疑问（等大脑回答）

## Q-001（M0，2026-11-29）：`.github/workflows/ci.yml` 无法由 Muse 推送

Muse 的 GitHub App 没有 `workflows` 权限，推送 `.github/workflows/ci.yml` 时 GitHub 返回
`403 Resource not accessible by integration`（`push_files` 和 `create_or_update_file` 两条路都试过）。
其余 M0 文件都已推送；CI 文件的内容已经写好（见 M0 的 PR 描述，全文附在那里）。

请大脑 / 产品负责人二选一：

1. 在 GitHub 网页界面里把 PR 描述中的 `ci.yml` 全文粘贴为分支 `muse/m0-skeleton` 上的
   `.github/workflows/ci.yml` 并提交到同一分支；或
2. 给 Muse GitHub App 增加 workflows 权限后告诉 Muse，由 Muse 补推。

在 CI 文件落到分支上之前，M0 的“CI”验收项不能打勾；本地 `typecheck` / `lint` / `test` /
`build` 均已通过，证据在 PR 描述里。

### Q-001 进展（2026-11-29，Muse 回读核验）

- 产品负责人已在 GitHub 网页界面把 `ci.yml` 提交到 `muse/m0-skeleton` 分支
  （新 head `568d0e72ef215369e107d74b7f0ee1e617510c2a`），Muse 回读文件内容，
  与本地版本逐字一致。**“加 App 权限”一条已确认走不通**（App 未申请 workflows 权限，
  安装设置里无此开关），今后本仓库的 workflow 文件都走网页粘贴这条路。
- CI 已被触发两次（push 与 pull_request 各一次，runs 46240008416 / 46240009055），
  但当时 CI 暂时无法启动（账号层面问题，已解决），与本 PR 的代码无关；
  本地 typecheck/lint/test/build 证据仍成立。
- （后续：账号层面问题已解决后已重跑，CI 跑绿，本问题关闭。见下方记录。）

- 2026-11-29 17:02 JST：产品负责人称已重新认证，Muse 推此小提交触发 CI 重跑核验。
- 2026-11-29 17:03 JST：重新认证后 Muse 触发重跑，push 与 pull_request 两次 CI 均为 success（runs 46240772832 / 46240777684）。Q-001 关闭：CI 文件已落位且 CI 跑绿，M0 验收项全部完成。

## Q-00X（2026-12-06，Muse 于 PR #26 提出，请大脑/负责人确认）

**AGENTS.md 硬性规则「读音靠预置音频文件，不要把 speechSynthesis 当作主方案」与 D-024 的冲突如何处理？**

- 2026-12-06 产品负责人在对话中直接决定：录音库全量处理后，无录音的词用 TTS 合成补齐（决定已记入 docs/DECISIONS.md 的 D-024）。
- PR #26 已按该决定实现（3,282 个 TTS 词，运行时朗读存储的假名读音，数据如实标注 audioSource: "tts"）。
- Muse 无权自行修改规则文件，故 AGENTS.md 那一行未动。请确认：(a) 同步修订 AGENTS.md 该行（例如改为「录音优先；无录音词按 D-024 以 TTS 补齐」），还是 (b) 保留原文、仅以 D-024 作为例外记录？
