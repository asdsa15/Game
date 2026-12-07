# 经验记录（LESSONS）

> 存"验证过的做法 + 适用边界"。能被 ESLint / 测试 / CI 表达的，写进工具而不是这里。
> 条目格式与写入纪律见 [INDEX.md](INDEX.md)。只追加，失效标 `superseded by`，不删除。

### L-20261207-01 · 体量预算撞线先判增长性质
- 日期：2026-12-06
- 关联：agents.md §六 · scripts/file-budget.json
- 背景：前端审美批次连续落地后 `styles.css` / `PlayView.vue` 反复触顶，每批都要在压行与调高之间选。
- 结论：先判性质——设计系统落地、依赖强制展开属结构性，直接调高上限 + `$comment` 写理由，同一 commit 提交；纯堆砌代码则拆分下沉。
- 适用边界：守卫用 `git show HEAD:file-budget.json` 比对，调高未提交时本地需 `--allow-raise`；CI 只看 commit 间差异。调高后留拆分提醒。
- 最后验证：2026-12-07

### L-20261207-02 · verify-quick 的 diff 映射依赖 worktree 隔离
- 日期：2026-12-06
- 关联：agents.md §四 · scripts/verify-quick.mjs
- 背景：共用工作树时 `git diff HEAD` 混入他线改动，受影响包被误判，quick 要么漏验要么白跑。
- 结论：一线一树；迁移窗口要求 `git status --short` 修改文件数 ≤ 2 再跑 `verify:quick`。
- 适用边界：只在多线并行期间成立；单线独占主树时无影响。
- 最后验证：2026-12-07
