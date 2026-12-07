# 候选区（_pending）

每日 AI 蒸馏任务的产出落在这里，**不直接改三份主文件**。

- 文件命名：`YYYY-MM-DD.md`（候选条目）与 `YYYY-MM-DD.input.md`（当天提交预筛输入包）。
- 只有带有完整五段字段 + commit 指针的候选，才允许合并进 `DECISIONS.md` / `GRAVEYARD.md` / `LESSONS.md`。
- 超过 14 天未处理的候选会被 `npm run check:ai-memory` 警告。
- 合并后把 `last-review` 推进到当天；合并本身走正常 PR / CI，不绕过 `verify:quick`。
