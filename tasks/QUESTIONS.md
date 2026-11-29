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
  但 job **没有真正启动**：GitHub 的标注是
  “The job was not started because your account is locked due to a billing issue.”
  这是账号层面的账单锁定，与本 PR 的代码无关；本地 typecheck/lint/test/build 证据仍成立。
- 待办（产品负责人）：到 GitHub 账号的 Billing 页面解除锁定后，在 Actions 页面对
  失败的 run 点 Re-run，CI 跑绿后本问题关闭。

- 2026-11-29 17:02 JST：产品负责人称已重新认证，Muse 推此小提交触发 CI 重跑核验。
- 2026-11-29 17:03 JST：重新认证后 Muse 触发重跑，push 与 pull_request 两次 CI 均为 success（runs 46240772832 / 46240777684）。Q-001 关闭：CI 文件已落位且 CI 跑绿，M0 验收项全部完成。
