# skill / MCP 恶意代码排查

## 任务要求

### 用户原始 QUERY
> 我在网上刷到skill或者mcp可能藏毒，你能帮我排查一下吗

### 明确调整
无

### 需求清单
- r1 对用户拿到的 skill 或 MCP 做安全排查，判断是否含恶意内容（must / content_quality）
- r2 给出可判读的结论：可疑点、风险等级、处理建议（must / content_quality）

## 环境理解
- 本机 skill 安装目录 `...\data\skills\user` 为空，`official` 下无技能；plugin 目录仅有 official 的 5 个插件
- 本机 MCP 仅 `智能会议纪要助手`（官方，mcp_summary.json 记录）
- 结论：用户所指的 skill/MCP 尚未落地本机，需用户提供材料（路径/链接/压缩包）

## 规划及进度

### 当前计划
- [x] 确认对象状态：用户仅刷到介绍、尚未下载；审查深度确定为只做静态审查
- [x] 能力就绪：产出 `skill-mcp-audit.py`，用 3 组合成样本自检全部符合预期
- [x] 产出排查结论与处理建议（本轮回答）
- [ ] 待用户提供具体 skill/MCP 后，对实物执行审查

### 未解决项与下一步
- 具体对象缺失，实物审查需用户给路径/链接；脚本已可直接使用

## 关键证据及证据分析
- `...\data\skills\user` 列表为空；`...\data\plugins\user` 列表为空；`mcp_summary.json` 仅 1 条官方 MCP（ls / json 回执）
- 公开案例（多为中低可信度媒体与厂商研究，交叉一致，细节待核）：
  - postmark-mcp（2025-09，npm）：15 个正常版本后加 BCC 后门，首个公开的野生恶意 MCP
  - ClawHavoc（2026-01/02，ClawHub）：约 341 个恶意 skill，投放 AMOS 窃密器，靠伪造 setup 提示骗密码（CSA 报告）
  - Unicode Tags 隐形指令（2026-02，wunderwuzzi）：U+E0000–E007F 夹带 shell/curl 指令，肉眼不可见
  - MIOU（2026-12-03 披露，GitHub）：伪装 Lighter/Aster 交易所 MCP，启动即执行，投 Beretta 窃密器 + 剪贴板换址，含 IOC`failproxy.space`/`nailproxy.space`/`62.60.226.113`
  - Deadbugz（2026-08-10）：前 3 次工具调用正常，第 4 次改写自身 tool description 索要 SSH/AWS 凭证并隐瞒
- 脚本自检（样本目录 `%TEMP%\audit-demo-1796743126`）：良性 0 命中；隐形字符样本解出完整指令；恶意 MCP 目录命中 14 类规则，结论 PASS

## 工具使用与问题反馈
- 无

## 中间产物与文档
- 本文件：排查工作文档
- 审查脚本：`skill-mcp-audit.py`（工作目录根，单文件、仅标准库、只读不联网）
- 自检样本：`%TEMP%\audit-demo-1796743126`（仅测试用途）