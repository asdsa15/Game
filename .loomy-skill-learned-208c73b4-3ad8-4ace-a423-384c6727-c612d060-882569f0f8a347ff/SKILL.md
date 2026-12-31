---
name: wendao-art-batch-pipeline
description: 在「问道长生」项目（03_v6.2_仙道为主）中生图批次完成后做裁剪、落位、注册与接线时使用。要点：动工前先读生图方案与美术源图台账对齐取舍与键名，方案过时以实测前端消费现状为准；源图目检用联络表、redo_* 副本先哈希比对；Python 一律走 scripts/py.mjs；scenes/ui 两套管线各自新增 spec+成对 npm 脚本、注册表与键数断言；未接线键进 art-wiring 白名单接一批删一批；门禁跑齐并在台账登记后才算完成。
---

## 适用场景

- 用户说生图（商汤等平台）完成，要求对新一批图"裁剪/落位/注册/接线"，或单件重生成（本命法宝等）重新落位。
- 与项目管线文档叠加使用；本技能沉淀批次落位的操作步骤、已踩坑与门禁清单。

## 执行要点

1. 先读文档再动工：批次取舍、键名对照、管线选型以 `docs/07_落地执行/生图需求与接入方案_*.md`、`docs/06_界面视觉/美术与前端顺序实施方案_*.md` 与《美术源图台账》为准。方案可能过时，以实测前端消费现状为准。已发生实例：方案写兽种卡走 plan-b 管线，实测 front_beast_* 六键已在 scene-assets 注册且 CompanionPanel 在消费，遂改走 scenes 补图，plan-b 零改动。
2. 源图定位与取舍：产物可能落项目根 `生图产出/`（试点/批量子目录混废弃图，废弃判据按方案铁律核），也可能已直接落 `art/generated/<批次>_<日期>/`（文件名即最终键名）。目检用 PIL 拼联络表到 `.tmp/` 一次读图，衍生 WebP 出来后再目检一轮，不要逐张读。`redo_*` 重做版先与正式版哈希比对：相同即同图副本，不入 spec、留源目录；不同才在 spec 用 `sourceFile` 覆盖。多版本目录并存时按台账登记与时间戳认定最新版（v3_batchA 取代更早 natal_redo 的实例）。
3. Python 一律经 `node scripts/py.mjs` 调用：本机 `python` 是 3.13 且无 Pillow/numpy/scipy，直接调会在美术对账处必停（py.mjs 探测 py -3.12，可用 WENDAO_PYTHON 覆盖）。
4. scenes 管线（新批次主路径，banner/方图/立绘）：新增 `art/pipeline/specs/<name>.json`（键名对照与取舍写进 `_notes`）+ package.json 成对脚本 `art:<name>` / `check:art:<name>`（prepare_scenes_art.py `--spec <name>`，后者加 `--check`）；新增一张图=改规格表+放源图，不改管线脚本。导出条自动检测（行中位数+近黑/近白+硬边）在白条贴白画面（水墨留白）或亮底时失效，spec 资产写显式 `trim` 跳过自动裁条（natal 亮底实例写全零防误裁）。banner 统一 1320×570，源尺寸不同（如 1568×730 vs 1360×831）时自动裁条后居中裁，目检构图无损再交付。
5. ui 管线（图标/横幅/空态/帧）：`prepare_ui_art.py` 各组注册表新增条目；导出条裁切线是硬校验（cut 与预期 ±4 不符即报错须人工复核），新源目录或裁切线不同时用 dict 条目（源路径+期望裁切线+可选裁窗偏移）。前端注册在 `apps/web/src/ui-art.ts`（banner/icon 键列表+resolve 函数，缺键回 null 不白屏）。
6. scenes 键注册在 `apps/web/src/scene-assets.ts` definitions；注意 import.meta.glob 的前缀模式——新键前缀不在模式内时产物不会被解析成 URL，需同步扩 glob。键数断言（scene-assets.test.ts / ui-art.test.ts）与 manifest 同步更新。
7. 接线检查跑 `scripts/check-art-wiring.cjs`：判定穿透一层（front_event_* 经 eventThemeSceneKey 前缀模板即算已接线，内容表补 art 字段即生效）。内容批未消费的新键登记进 `scripts/art-wiring-allowlist.json`，接一批删一批，不得留过期条目。内容线可能已自行接线并清理白名单——动工前先跑 wiring 看现状，只增量补登本轮键。
8. 接进 UI 的图（创角页卡背、右栏图标等）构建后用浏览器截图确认显示效果（图文清晰、选中态正常）再交付。
9. 门禁跑齐才算完成：各 spec 对账（check:art:*）+ check:art:ui + wiring keys + 全量单测 + typecheck + lint + format + check-file-budget + check:bundle（scenes 总 MiB 与 data URI 惰性 URL 预算，新增大图走惰性 URL 不进内联）。verify:quick 只在共用工作树混有其他线大量未提交改动、会污染门禁结果时（实例：内容线大量未提交改动混入，10 个 golden JSON 格式警告非本线所致）不跑、交该线统一跑；少量无关的未提交文件不影响照跑。lint 报错若属他人文件只报告不代改。
10. 收尾登记（必做）：`docs/06_界面视觉/美术源图台账.md`（§一三层资产体积、源图批次行、§七变更记录）与对应生图/审美方案文档状态节同步，注明键名对照、取舍与体积增量。

## 禁止事项

- 不得直接用 `python` 跑美术管线、对账或压缩脚本。
- 不得把哈希相同的 redo_* 副本当新版本入库，或未核台账就认定多版本中的"最新版"。
- 不得留下未登记的未接线键，或白名单里的过期条目。
- 不得跳过联络表目检与接图截图验证直接交付。
- 台账与方案状态节未登记不得视为本批完成。
