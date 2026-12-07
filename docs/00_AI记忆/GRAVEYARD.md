# 死路记录（GRAVEYARD）

> 存"试过什么、为何失败、什么条件下别再试"，与 `agents.md` §七 高频环境坑分工：这里只放低频、决策级死路。
> 条目格式与写入纪律见 [INDEX.md](INDEX.md)。只追加，失效标 `superseded by`，不删除。

### G-20261207-01 · 手工压行躲体量预算
- 日期：2026-12-06
- 关联：commit 37cfe12 / f1983b6 · agents.md §七
- 背景：`styles.css` 触到体量上限，为省行数把多值 `background-size`、字体栈压成单行。
- 结论：压行是假省——Prettier 强制竖排展开，`format:check` 立刻漂移；正确出路是调高 `file-budget.json` 上限并在 `$comment` 写明理由。
- 适用边界：仅适用于结构性增长；能用拆分下沉解决的仍应拆分。调高上限需与改动同一 commit 提交。
- 最后验证：2026-12-07

### G-20261207-02 · 移动归档文档不检查引用
- 日期：2026-12-06
- 关联：commit 2c7d5a1 · agents.md §七
- 背景：`2c7d5a1` 把文案交付目录移入 `99_归档`，`tools/check_copy_pack.py` 的硬编码路径未同步，`check:copy-pack` 直接 FileNotFoundError。
- 结论：移动或归档任何文档 / 目录前，先 grep 全仓引用（含 `scripts/`、`tools/` 里的硬编码路径），与移动同批提交。
- 适用边界：纯新增文件不涉及；只有路径发生变化才触发。
- 最后验证：2026-12-07
