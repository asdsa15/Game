# -*- coding: utf-8 -*-
"""文案包校验（只读，从原 .tmp/verify_copy_pack_e.py 迁入 tools/）。

检查 C 线交付的 copy_pack.json 与可读稿是否自洽：
结构、命名空间、字数、空态 next/target 成对且在 play-tabs.ts 派生枚举内、
开发词/参考产品词/emoji、灵虫 id、可读稿同步。
用法（仓库根）：python tools/check_copy_pack.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACK = ROOT / "docs/04_叙事与文本/文案交付_20261207/copy_pack.json"
READABLE = ROOT / "docs/04_叙事与文本/文案交付_20261207/copy_pack_可读稿.md"
SPIRITS = ROOT / "packages/content/plan-b/tables/spirits_texts.json"
PLAY_TABS = ROOT / "apps/web/src/play-tabs.ts"

NS = ("empty.", "micro.", "btn.", "chron.", "ending.", "flavor.")
DEV_WORDS = ("create", "start", "apps/api", "pglite", "localhost", "npm", "vue", "pinia", "todo", "fixme", "selectTab", "target")
REF_WORDS = ("蛊界永生", "六转", "仙元", "化蛊入窍", "积累底蕴", "蛊真人")
EMOJI = re.compile("[\U0001F000-\U0001FAFF☀-➿]")
# 文风红线：文案上屏不用省略号/破折号（引擎既有文案不在本包管辖内）
STYLE_PUNCT = re.compile(r"\.{3}|……|——")


def load_allowed_targets(play_tabs_path: Path = PLAY_TABS) -> set[str]:
    """从 apps/web/src/play-tabs.ts 的 TAB_DEFS 动态派生全部合法 play/<main>/<tab>。"""
    text = play_tabs_path.read_text(encoding="utf-8")
    m = re.search(r"const\s+TAB_DEFS\s*=\s*\{(.*?)\}\s*as\s+const\s*;", text, re.S)
    if not m:
        raise ValueError(f"无法从 {play_tabs_path} 解析 TAB_DEFS")
    block = m.group(1)
    targets: set[str] = set()
    for group in re.finditer(r"\b([a-z][a-z0-9_]*)\s*:\s*\[(.*?)\]", block, re.S):
        main_tab = group.group(1)
        for tab_id in re.findall(r"\bid\s*:\s*'([a-z][a-z0-9_]*)'", group.group(2)):
            targets.add(f"play/{main_tab}/{tab_id}")
    if not targets:
        raise ValueError(f"从 {play_tabs_path} 的 TAB_DEFS 解析到 0 条 target")
    return targets


def main() -> int:
    allowed_targets = load_allowed_targets()
    data = json.loads(PACK.read_text(encoding="utf-8"))
    issues = []
    if set(data.keys()) != {"version", "entries"}:
        issues.append(f"顶层键异常: {sorted(data.keys())}")
    if data.get("version") != 1:
        issues.append("version != 1")
    entries = data["entries"]
    keys = [e["key"] for e in entries]
    dup = {k for k in keys if keys.count(k) > 1}
    if dup:
        issues.append(f"重复键: {sorted(dup)}")

    counts = {}
    for e in entries:
        k = e["key"]
        ns = k.split(".")[0]
        counts[ns] = counts.get(ns, 0) + 1
        for f in ("key", "scene", "text", "note"):
            if f not in e:
                issues.append(f"{k} 缺字段 {f}")
        if not k.startswith(NS):
            issues.append(f"{k} 命名空间非法")
        text = e["text"]
        if ns == "empty":
            if not e.get("next") or not e.get("target"):
                issues.append(f"{k} 缺 next/target")
            elif e["target"] not in allowed_targets:
                issues.append(f"{k} target 不在枚举: {e['target']}")
            if len(text) > 60:
                issues.append(f"{k} 超60字: {len(text)}")
        if ns == "micro" and len(text) > 18:
            issues.append(f"{k} micro 超18字: {len(text)}")
        if ns in ("btn", "chron") and len(text) > 60:
            issues.append(f"{k} 超60字: {len(text)}")
        if ns == "ending" and k not in {"ending.sit", "ending.fall", "ending.ascend", "ending.modao"}:
            issues.append(f"{k} 结局篇目越界")
        blob = text + e.get("note", "")
        for w in DEV_WORDS:
            if w in blob.lower() and not (w == "target" and ns != "empty"):
                # note 中允许出现接线术语 target/selectTab（给 E/A 的说明），仅 text 严格禁
                if w in text.lower():
                    issues.append(f"{k} text 含开发词 {w}")
        for w in REF_WORDS:
            if w in blob:
                issues.append(f"{k} 含参考产品词 {w}")
        if EMOJI.search(blob):
            issues.append(f"{k} 含 emoji")
        if STYLE_PUNCT.search(text):
            issues.append(f"{k} text 含省略号/破折号，违反文风红线")
        if "待核" in text:
            issues.append(f"{k} text 带待核标记，不得上屏")

    empty_keys = {k for k in keys if k.startswith("empty.")}
    need = {"empty." + x for x in ("beastyard", "xingnang", "fangshi", "daozang", "renshi", "jishi", "zhangmu", "fudi", "tuteng", "gongming", "lianzhao", "yiji", "sect", "clan", "beast", "shinto", "shenrealm")}
    if empty_keys != need:
        issues.append(f"空态17页不齐: 缺{sorted(need - empty_keys)} 多{sorted(empty_keys - need)}")

    spirit_ids = set(re.findall(r'"id":\s*"([^"]+)"', SPIRITS.read_text(encoding="utf-8")))
    for k in keys:
        if k.startswith("flavor."):
            sid = k[len("flavor."):]
            if sid not in spirit_ids:
                issues.append(f"{k} 灵虫id不存在")

    # C-7 双源对账：ending.* 整文必须与 ending-texts.ts（前端实显源）逐字一致。
    ending_ts_path = ROOT / "apps/web/src/ending-texts.ts"
    ending_keys = ("sit", "fall", "ascend", "modao")

    def ts_string_list(block: str, field: str) -> list[str]:
        m = re.search(rf"{field}: \[(.*?)\]", block, re.S)
        if not m:
            raise SystemExit(f"ending-texts.ts 解析失败：{field} 数组缺失")
        return re.findall(r"'([^']*)'", m.group(1))

    ending_ts = ending_ts_path.read_text(encoding="utf-8")
    ending_blocks = {}
    for key in ending_keys:
        m = re.search(rf"\b{key}: \{{\n(.*?)\n  \}},", ending_ts, re.S)
        if not m:
            issues.append(f"ending.{key} 在 ending-texts.ts 中缺失")
            continue
        block = m.group(1)
        paragraphs = ts_string_list(block, "paragraphs")
        poem = ts_string_list(block, "poem")
        ending_blocks[key] = "\n\n".join(paragraphs) + "\n\n" + "\n".join(poem)

    for key in ending_keys:
        entry = next((e for e in entries if e["key"] == f"ending.{key}"), None)
        if entry is None:
            issues.append(f"ending.{key} 在文案包中缺失")
            continue
        expected = ending_blocks.get(key)
        if expected is None:
            continue
        if entry["text"] != expected:
            issues.append(
                f"ending.{key} 与 ending-texts.ts 漂移：双源必须逐字一致（改文案须同步两侧）"
            )

    # 可读稿与 JSON 一致性：每条 text 的首句应出现在可读稿
    readable = READABLE.read_text(encoding="utf-8")
    for e in entries:
        probe = e["text"].split("\n")[0][:18]
        if probe not in readable:
            issues.append(f"{e['key']} 可读稿缺对应文本")

    print("counts:", counts, "total:", len(entries))
    print("ISSUES:" if issues else "ALL CHECKS PASSED")
    for i in issues:
        print(" -", i)
    return 1 if issues else 0


if __name__ == "__main__":
    sys.exit(main())
