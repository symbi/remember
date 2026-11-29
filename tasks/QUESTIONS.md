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
