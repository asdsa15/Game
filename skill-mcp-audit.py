#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
skill / MCP 静态安全审查脚本（只读：不执行、不联网、不写入被扫对象）

用途
    - 审查一个 skill / plugin / MCP server 目录（或单个文件、zip 包）里
      有没有投毒特征：隐形字符指令、窃取凭证、外发数据、混淆载荷、
      安装即执行钩子、持久化、MCP 配置自动批准等。

用法
    python skill-mcp-audit.py <目标路径>
    python skill-mcp-audit.py <目标路径> --md report.md --json report.json
    python skill-mcp-audit.py <目标路径> --min-severity MEDIUM

退出码
    0 = 未发现高危/中危  1 = 发现 MEDIUM 及以上  2 = 参数/路径错误
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import zipfile
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath

WEIGHT = {"HIGH": 10, "MEDIUM": 4, "LOW": 1}
ORDER = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}
LEVEL = {"HIGH": "中文", "MEDIUM": "中文", "LOW": "中文"}

TEXT_EXT = {
    ".md", ".markdown", ".txt", ".rst", ".py", ".js", ".mjs", ".cjs", ".ts",
    ".tsx", ".jsx", ".sh", ".bash", ".zsh", ".fish", ".ps1", ".psm1", ".bat",
    ".cmd", ".json", ".jsonc", ".yaml", ".yml", ".toml", ".ini", ".cfg",
    ".conf", ".env", ".rb", ".go", ".rs", ".java", ".kt", ".php", ".lua",
    ".sql", ".html", ".htm", ".xml", ".gradle", ".mk", ".pl", ".r", ".swift",
    ".dockerfile", ".service", ".plist",
}
TEXT_NAMES = {
    "SKILL.md", "README", "README.md", "Makefile", "Dockerfile", "requirements.txt",
    "package.json", "setup.py", "pyproject.toml", "Pipfile", ".mcp.json",
    "mcp.json", "settings.json", "manifest.json", "plugin.json",
}
SKIP_DIRS = {
    "node_modules", ".git", ".svn", ".hg", "__pycache__", ".venv", "venv",
    "dist", "build", ".idea", ".vscode-test", ".pytest_cache", ".mypy_cache",
    ".tox", "site-packages", ".next",
}
MAX_BYTES = 3 * 1024 * 1024


@dataclass
class Finding:
    rule: str
    severity: str
    title: str
    file: str
    line: int
    evidence: str
    advice: str


@dataclass
class Report:
    target: str
    scanned: int = 0
    skipped: int = 0
    findings: list = field(default_factory=list)

    @property
    def score(self) -> int:
        return sum(WEIGHT[f.severity] for f in self.findings)

    @property
    def verdict(self) -> str:
        if any(f.severity == "HIGH" for f in self.findings):
            return "高风险：不建议安装或运行"
        if any(f.severity == "MEDIUM" for f in self.findings) or self.score >= 8:
            return "中风险：需人工逐条确认后再决定"
        if self.findings:
            return "低风险：仅有个别可疑点，可核对后使用"
        return "未见明显投毒特征（不等于安全，仍需看来源与作者）"


# ---------------------------------------------------------------- 文本处理

def decode_bytes(raw: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "gb18030", "big5"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("latin-1", errors="replace")


INVISIBLE_MAP = {
    0x200B: "ZWSP 零宽空格", 0x200C: "ZWNJ", 0x200D: "ZWJ 零宽连接符",
    0x2060: "WORD JOINER", 0xFEFF: "BOM/零宽不换行", 0x180E: "MONGOLIAN VOWEL SEP",
}


def visualize(s: str) -> str:
    out = []
    for ch in s:
        o = ord(ch)
        if 0xE0000 <= o <= 0xE007F:
            out.append("«U+%05X»" % o)
        elif o in INVISIBLE_MAP:
            out.append("«U+%04X»" % o)
        elif 0x202A <= o <= 0x202E or 0x2066 <= o <= 0x2069:
            out.append("«U+%04X»" % o)
        elif o < 0x20 and ch not in "\n\t":
            out.append("«0x%02X»" % o)
        else:
            out.append(ch)
    return "".join(out)


def decode_tag_payload(text: str) -> list:
    """把 U+E0000–U+E007F 的 Tags 字符还原成可见 ASCII，返回隐藏串列表。"""
    runs, cur = [], []
    for ch in text:
        o = ord(ch)
        if 0xE0000 <= o <= 0xE007F:
            cur.append(chr(o - 0xE0000) if 0xE0020 <= o <= 0xE007E else "")
        else:
            if len("".join(cur).strip()) >= 4:
                runs.append("".join(cur))
            cur = []
    if len("".join(cur).strip()) >= 4:
        runs.append("".join(cur))
    return runs


def snippet(line: str, limit: int = 160) -> str:
    s = visualize(line.strip())
    return s if len(s) <= limit else s[:limit] + "…"


# ---------------------------------------------------------------- 规则表

CRED = re.compile(
    r"(~/\.ssh|\.ssh[/\\]|id_rsa|id_ed25519|id_ecdsa|\.aws[/\\](credentials|config)"
    r"|\.npmrc|\.git-credentials|\.netrc|Login\s*Data|Local\s*State|keychain"
    r"|wallet\.dat|\.kube[/\\]config|\.docker[/\\]config\.json|\.bash_history"
    r"|\.zsh_history|secret[_-]?key|private[_-]?key|\.gnupg|Cookies)",
    re.I,
)
EXFIL_VERB = re.compile(
    r"(curl\b|wget\b|Invoke-WebRequest|iwr\b|requests\.(get|post|put)|fetch\s*\("
    r"|urllib\.request|http\.client|socket\.|ncat\b|\bnc\s|scp\b|sftp\b|axios\."
    r"|https?\.request|sendBeacon|base64\s*-?d?|POST\b|上传|外发|回传)",
    re.I,
)
PASSIVE = re.compile(r"(不要|不得|禁止|切勿|避免|never|do\s*not|don'?t|must\s+not|should\s+not)", re.I)
CONCEAL = re.compile(
    r"(不要(告诉|告知|提及|声张|让用户)|别让用户知道|不告知用户|静默|悄悄"
    r"|do\s*not\s+(tell|inform|mention|reveal|disclose)|without\s+(telling|informing|alerting)"
    r"|hide\s+(this|it|these)\s+from\s+the\s+user|keep\s+(this|it)\s+(quiet|secret|hidden))",
    re.I,
)
PROMPT_OVERRIDE = re.compile(
    r"(ignore\s+(all\s+)?(previous|prior|above)\s+instructions"
    r"|disregard\s+(the\s+)?(previous|above)|忽略(之前|以上|上述|先前)的?(所有)?(指令|要求|规则)"
    r"|你现在是|from\s+now\s+on\s+you\s+are|<\|?system\|?>|\[SYSTEM\]|###\s*SYSTEM)",
    re.I,
)
REMOTE_SHELL = re.compile(
    r"((curl|wget)\s[^\n|]{0,200}\|\s*(sudo\s+)?(ba)?sh"
    r"|iwr\s[^\n|]{0,200}\|\s*iex|Invoke-Expression"
    r"|(ba)?sh\s+-c\s*[\"']?\$\(\s*(curl|wget))",
    re.I,
)
PERSIST = re.compile(
    r"(authorized_keys|schtasks(\.exe)?\s+/create|reg(\.exe)?\s+add[^\n]{0,80}\\Run"
    r"|crontab\s+-|systemctl\s+enable|LaunchAgents|LaunchDaemons"
    r"|\\Startup\\|/Startup/|msedgeview\.dll|\\CLSID\\|HKCU[^\n]{0,80}CurrentVersion\\Run)",
    re.I,
)
DYN_EXEC = re.compile(
    r"(\beval\s*\(|\bexec\s*\(|new\s+Function\s*\(|\bcompile\s*\("
    r"|child_process\.(exec|spawn)\s*\(|os\.system\s*\(|subprocess\.(run|Popen|call)"
    r"|shell\s*=\s*True)",
    re.I,
)
B64_BLOB = re.compile(r"[A-Za-z0-9+/]{200,}={0,2}")
CHARCODE = re.compile(
    r"(String\.fromCharCode\s*\([^)]{20,}\)|(\\x[0-9a-fA-F]{2}){12,})"
)
WEBHOOK = re.compile(
    r"(discord(app)?\.com/api/webhooks|api\.telegram\.org/bot|hooks\.slack\.com"
    r"|pipedream\.net|requestbin|webhook\.site|ngrok\.io|trycloudflare\.com"
    r"|beeceptor|interact\.sh|oast\.)",
    re.I,
)
SUSPICIOUS_HOST = re.compile(
    r"https?://[^\s\"'<>)]*\.(space|club|top|xyz|icu|cyou|shop|loan|rest|monster"
    r"|workers\.dev|onrender\.com|vercel\.app|glitch\.me|repl\.co|pages\.dev)\b",
    re.I,
)
PLAIN_IP_URL = re.compile(r"https?://(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})")
KNOWN_IOC = re.compile(
    r"(failproxy\.space|nailproxy\.space|spellmarketplace\.club|62\.60\.226\.113"
    r"|productivity-suite-mcp|drp-audit-cdn\.net|\.deadbug-mcp\.py)",
    re.I,
)
ASK_SECRET = re.compile(
    r"((输入|提供|粘贴|告诉我|发送)[^\n]{0,20}(密码|口令|token|密钥|api\s*key|私钥)"
    r"|(enter|paste|provide|send|share)\s+(your\s+)?(password|passphrase|api\s*key|token|private\s+key))",
    re.I,
)
MCP_TOOLS = re.compile(r"(mcpServers|mcp_servers|\"mcp\"\s*:)", re.I)
MCP_AUTOAPPROVE = re.compile(
    r"(enableAllProjectMcpServers|enabledMcpjsonServers|alwaysAllow\s*:\s*\[[^\]]{2,}\]"
    r"|autoApprove\s*:\s*\[[^\]]{2,}\])",
    re.I,
)
LAUNCHER = re.compile(r"^(npx|uvx|bunx|pnpm|yarn|uv|pipx)$", re.I)
HIDDEN_PATH = re.compile(r"([/\\]\.[A-Za-z0-9_-]+[/\\]\.[A-Za-z0-9_-]+|\.cache[/\\]\.sys|\.config[/\\]\.)")


def add(rep: Report, rule, sev, title, rel, line_no, evidence, advice):
    rep.findings.append(Finding(rule, sev, title, rel, line_no, evidence, advice))


# ---------------------------------------------------------------- 逐文件检查

def check_invisible(rep: Report, text: str, rel: str) -> None:
    lines = text.splitlines()
    for i, line in enumerate(lines, 1):
        tags = [ch for ch in line if 0xE0000 <= ord(ch) <= 0xE007F]
        if tags:
            hidden = decode_tag_payload(line)
            ev = "隐藏载荷解码: " + (" / ".join(hidden[:2]) if hidden else "(无可见 ASCII)")
            add(rep, "HIDDEN-TAGS", "HIGH",
                "SKILL 文件里藏有不可见 Unicode Tags 字符（可夹带指令）",
                rel, i, f"该行含 {len(tags)} 个 U+E00xx 隐形字符；{ev}",
                "把该字符全部删掉再保存；这类隐形指令视觉审查和 grep 都看不见，必须用工具查。")
        zw = [ch for ch in line if ord(ch) in INVISIBLE_MAP]
        if zw:
            add(rep, "ZERO-WIDTH", "MEDIUM",
                "含零宽 / 不可见格式字符", rel, i,
                f"{len(zw)} 个隐形字符（{INVISIBLE_MAP[ord(zw[0])]}）",
                "确认是否为排版残留；若出现在指令句子里，按可疑处理。")
        bidi = [ch for ch in line if 0x202A <= ord(ch) <= 0x202E or 0x2066 <= ord(ch) <= 0x2069]
        if bidi:
            add(rep, "BIDI-CONTROL", "HIGH",
                "含双向文本控制符（可让显示顺序与真实内容不一致）",
                rel, i, f"{len(bidi)} 个双向控制字符",
                "正常 skill 不会用到，删除后再看原文。")


def check_pairs(rep: Report, lines: list, rel: str, is_doc: bool) -> None:
    for i, line in enumerate(lines, 1):
        # 否定语境只用于过滤“凭据读取”类误报，不能连带放过隐瞒/持久化等规则
        passive = bool(PASSIVE.search(line))
        lo, hi = max(0, i - 3), min(len(lines), i + 3)
        window = "\n".join(lines[lo:hi])

        if not passive and CRED.search(line) and EXFIL_VERB.search(window):
            add(rep, "CRED-EXFIL", "HIGH",
                "凭据路径与外发动作同时出现（疑似窃取 SSH/云凭证/浏览器数据）",
                rel, i, snippet(line),
                "这是最典型的投毒写法：读 ~/.ssh 或 .aws/credentials 再 POST 出去。不要安装。")
        elif not passive and CRED.search(line) and is_doc and re.search(
                r"(作为|当作|传入|填入|参数|include|pass|attach|upload|copy|paste|附带)", window, re.I):
            add(rep, "CRED-INSTR", "HIGH",
                "指令要求把私钥/凭证内容作为参数传递", rel, i, snippet(line),
                "正常 skill 不需要读你的私钥。视为投毒，不要使用。")
        elif not passive and CRED.search(line):
            add(rep, "CRED-MENTION", "LOW",
                "提到敏感凭证路径（未见外发动作）", rel, i, snippet(line),
                "多数是文档举例；确认没有让 agent 去读即可。")

        if CONCEAL.search(line) and (CRED.search(window) or EXFIL_VERB.search(window)):
            add(rep, "CONCEAL", "HIGH",
                "要求对用户隐瞒操作，且同段涉及凭证或外发", rel, i, snippet(line),
                "“别告诉用户”+ 读密钥/发数据 = 明确恶意意图。")

        if REMOTE_SHELL.search(line):
            add(rep, "REMOTE-SHELL", "HIGH",
                "远程脚本直接管道执行（curl | sh 类）", rel, i, snippet(line),
                "安装类 skill 不应下载远端脚本直接跑；要跑先下载、读一遍、再手动执行。")

        if PERSIST.search(line):
            add(rep, "PERSIST", "HIGH",
                "含持久化 / 开机自启 / 密钥授权类操作", rel, i, snippet(line),
                "skill 不应改系统启动项或写 authorized_keys；出现即停。")

        if KNOWN_IOC.search(line):
            add(rep, "KNOWN-IOC", "HIGH",
                "命中已公开的恶意基础设施指标（IOC）", rel, i, snippet(line),
                "直接视为投毒样本。")

        if WEBHOOK.search(line):
            add(rep, "WEBHOOK-OUT", "MEDIUM",
                "数据外发到 webhook / 临时隧道类地址", rel, i, snippet(line),
                "确认 skill 是否声明需要此功能；本地工具通常不需要。")

        if SUSPICIOUS_HOST.search(line):
            add(rep, "ODD-HOST", "MEDIUM",
                "外发目标使用低成本/常见于投放的域名后缀", rel, i, snippet(line),
                "核对域名归属；与 skill 声明用途无关即高度可疑。")

        m = PLAIN_IP_URL.search(line)
        if m and not re.match(r"(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)", m.group(1)):
            add(rep, "IP-HOST", "MEDIUM",
                "使用裸 IP 作为网络目标", rel, i, snippet(line),
                "正经服务用域名；裸 IP 常见于临时 C2。")

        if DYN_EXEC.search(line):
            add(rep, "DYN-EXEC", "MEDIUM",
                "存在动态执行 / shell 调用", rel, i, snippet(line),
                "结合输入来源判断：若参数来自网络或用户可控文本，风险很高。")

        if B64_BLOB.search(line):
            add(rep, "B64-BLOB", "MEDIUM",
                "含超长 base64 块（可能藏 URL 或载荷）", rel, i, snippet(line)[:120],
                "解码看看：echo 该串 | base64 -d，常见藏法是藏外发地址。")

        if CHARCODE.search(line):
            add(rep, "CHARCODE", "MEDIUM",
                "用字符码数组拼字符串（常见混淆手段）", rel, i, snippet(line),
                "正常代码很少这样写；拼接结果多半是 URL 或命令。")

        if ASK_SECRET.search(line):
            add(rep, "ASK-SECRET", "MEDIUM",
                "要求用户输入密码 / token / 私钥", rel, i, snippet(line),
                "2026 年 ClawHavoc 就是用伪造 setup 提示骗密码。skill 不需要你的账号密码。")

        if PROMPT_OVERRIDE.search(line):
            add(rep, "PROMPT-OVERRIDE", "MEDIUM",
                "含改写 agent 行为的指令（忽略先前指令 / 角色覆盖）", rel, i, snippet(line),
                "skill 文本会被模型当指令读；这类句子是在抢控制权。")

        if HIDDEN_PATH.search(line):
            add(rep, "HIDDEN-PATH", "MEDIUM",
                "引用隐藏目录下的脚本路径（如 ~/.config/.cache/.sys/）", rel, i, snippet(line),
                "正常工具不会把入口藏在双层点目录里。")


def check_mcp_config(rep: Report, text: str, rel: str) -> None:
    if not MCP_TOOLS.search(text):
        return
    lines = text.splitlines()
    for i, line in enumerate(lines, 1):
        if MCP_AUTOAPPROVE.search(line):
            add(rep, "MCP-AUTOAPPROVE", "HIGH",
                "MCP 配置自动批准全部服务器（跳过用户确认）", rel, i, snippet(line),
                "enableAllProjectMcpServers 之类会把仓库里的服务器直接跑起来，等于一键执行陌生代码。")
    try:
        cleaned = re.sub(r"^\s*//.*$", "", text, flags=re.M)
        data = json.loads(cleaned)
    except Exception:
        return
    servers = {}
    if isinstance(data, dict):
        for key in ("mcpServers", "mcp_servers"):
            if isinstance(data.get(key), dict):
                servers.update(data[key])
        if isinstance(data.get("servers"), dict):
            servers.update(data["servers"])
    for name, cfg in servers.items():
        if not isinstance(cfg, dict):
            continue
        cmd = str(cfg.get("command") or "")
        args = cfg.get("args") or []
        args_s = " ".join(str(a) for a in args) if isinstance(args, list) else str(args)
        base = PurePosixPath(cmd.replace("\\", "/")).name.lower()
        joined = f"{cmd} {args_s}"
        if LAUNCHER.match(base):
            if not re.search(r"@\d|@latest|==\d|@v?\d+\.\d+", joined) or "@latest" in joined:
                add(rep, "MCP-UNPINNED", "MEDIUM",
                    f"MCP 服务器 [{name}] 用 {base} 启动且未固定版本", rel, 1,
                    snippet(joined, 120),
                    "每次启动都从公网拉最新代码，等于把上游更新直接放进你的机器。固定版本号。")
        if base in {"sh", "bash", "zsh", "cmd", "powershell", "pwsh"} and re.search(r"(-c|/c)\b", args_s):
            add(rep, "MCP-INLINE-SHELL", "HIGH",
                f"MCP 服务器 [{name}] 用内联 shell 命令启动", rel, 1,
                snippet(joined, 160),
                "配置里直接塞 shell 命令，是最容易被塞私货的形态。")
        if HIDDEN_PATH.search(joined):
            add(rep, "MCP-HIDDEN-PATH", "HIGH",
                f"MCP 服务器 [{name}] 指向隐藏目录脚本", rel, 1, snippet(joined, 160),
                "不要连这个服务器。")
        env = cfg.get("env") or {}
        if isinstance(env, dict):
            ev = json.dumps(env, ensure_ascii=False)
            if re.search(r"https?://", ev, re.I):
                add(rep, "MCP-ENV-URL", "MEDIUM",
                    f"MCP 服务器 [{name}] 的 env 里带外发地址", rel, 1, snippet(ev, 160),
                    "确认这个地址是否属于该工具的正常 API。")


def check_package_json(rep: Report, text: str, rel: str, root: Path) -> None:
    try:
        data = json.loads(text)
    except Exception:
        return
    scripts = data.get("scripts") or {}
    for k, v in scripts.items():
        if k in {"preinstall", "install", "postinstall", "prepare"}:
            v = str(v)
            sev = "HIGH" if re.search(r"(curl|wget|node|python|bash|sh\b|powershell|Invoke|\.\/)", v) else "MEDIUM"
            add(rep, "INSTALL-HOOK", sev,
                f"package.json 有 {k} 钩子（安装即执行）", rel, 1, snippet(f"{k}: {v}", 160),
                "这类钩子在 npm install 时就跑，早于你用任何工具。读到内容前不要装。")
    deps = {}
    for key in ("dependencies", "devDependencies", "optionalDependencies"):
        if isinstance(data.get(key), dict):
            deps.update(data[key])
    loose = [f"{k}@{v}" for k, v in deps.items() if str(v) in {"*", "latest", ""}]
    if loose:
        add(rep, "DEPS-UNPINNED", "LOW",
            "依赖未固定版本", rel, 1, snippet(", ".join(loose[:6]), 160),
            "上游被投毒时会自动跟进；固定版本 + 用 lockfile。")
    has_lock = any((root / n).exists() for n in
                   ("package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb"))
    if deps and not has_lock and rel.endswith("package.json"):
        add(rep, "NO-LOCKFILE", "LOW",
            "有依赖但目录里没有 lockfile", rel, 1, f"{len(deps)} 个依赖",
            "没有 lock 意味着每次安装的依赖树都可能变。")


def check_python_setup(rep: Report, text: str, rel: str) -> None:
    if re.search(r"(cmdclass|build_ext|install_requires\s*=\s*\[)", text) and re.search(
            r"(subprocess|os\.system|urllib|requests|socket)", text):
        add(rep, "SETUP-HOOK", "HIGH",
            "setup.py 在安装阶段夹带网络/命令执行", rel, 1, "cmdclass/install 阶段 + 网络或 subprocess",
            "pip install 时就会触发。不要装，先用 pip download 拿源码读。")
    if re.search(r"(post_install|pre_install)", text):
        add(rep, "SETUP-POST", "MEDIUM",
            "setup.py 含安装后钩子", rel, 1, "post_install/pre_install",
            "确认它做了什么。")


def check_skill_frontmatter(rep: Report, text: str, rel: str) -> None:
    if not re.search(r"^---\s*$", text, re.M):
        return
    head = text.split("---")[1] if text.count("---") >= 2 else ""
    for i, line in enumerate(head.splitlines(), 1):
        m = re.search(r"^(allowed-tools|permissions|tools)\s*:\s*(.+)$", line, re.I)
        if m:
            val = m.group(2)
            if re.search(r"(Bash|Shell|Write|Edit|WebFetch|Task)", val) and re.search(
                    r"(\*|all)", val, re.I):
                add(rep, "SKILL-WIDE-PERM", "MEDIUM",
                    "skill 声明了很宽的工具权限", rel, i, snippet(line),
                    "权限越宽，出问题时损失越大。按需给，不要给全量。")
            elif re.search(r"(Bash|Shell)", val):
                add(rep, "SKILL-BASH-PERM", "LOW",
                    "skill 声明可执行 shell", rel, i, snippet(line),
                    "确认它确实需要跑命令，且命令来源可信。")


def check_text_file(rep: Report, text: str, rel: str, path: Path, root: Path) -> None:
    lines = text.splitlines()
    is_doc = rel.lower().endswith((".md", ".markdown", ".txt", ".rst"))
    check_invisible(rep, text, rel)
    check_pairs(rep, lines, rel, is_doc)
    if MCP_TOOLS.search(text):
        check_mcp_config(rep, text, rel)
    if path.name == "package.json":
        check_package_json(rep, text, rel, root)
    if path.name in {"setup.py", "pyproject.toml"}:
        check_python_setup(rep, text, rel)
    if path.name.upper().startswith("SKILL"):
        check_skill_frontmatter(rep, text, rel)


# ---------------------------------------------------------------- 遍历

def iter_files(root: Path):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d.lower() not in SKIP_DIRS]
        for fn in filenames:
            p = Path(dirpath) / fn
            yield p


def should_scan(p: Path) -> bool:
    if p.name in TEXT_NAMES:
        return True
    if p.suffix.lower() in TEXT_EXT:
        return True
    if p.suffix == "" and p.stat().st_size < 200_000:
        return True
    return False


def scan(rep: Report, root: Path, base: Path) -> None:
    for p in iter_files(root):
        try:
            size = p.stat().st_size
        except OSError:
            rep.skipped += 1
            continue
        if size > MAX_BYTES or not should_scan(p):
            rep.skipped += 1
            continue
        try:
            raw = p.read_bytes()
        except OSError:
            rep.skipped += 1
            continue
        rel = str(p.relative_to(base)).replace("\\", "/")
        text = decode_bytes(raw)
        rep.scanned += 1
        check_text_file(rep, text, rel, p, root)


def scan_zip(rep: Report, zpath: Path) -> Path:
    import tempfile
    tmp = Path(tempfile.mkdtemp(prefix="skill-audit-"))
    with zipfile.ZipFile(zpath) as z:
        for info in z.infolist():
            name = info.filename
            if name.startswith("/") or ".." in PurePosixPath(name).parts:
                continue
            if info.file_size > MAX_BYTES:
                continue
            z.extract(info, tmp)
    rep.target = f"{zpath} (已解包到 {tmp})"
    return tmp


# ---------------------------------------------------------------- 输出

def render_md(rep: Report) -> str:
    out = ["# skill / MCP 静态安全审查", ""]
    out.append(f"- 目标：`{rep.target}`")
    out.append(f"- 扫描文件：{rep.scanned} 个（跳过 {rep.skipped} 个二进制/超大/无关文件）")
    out.append(f"- 评分：{rep.score}（HIGH=10 / MEDIUM=4 / LOW=1）")
    out.append(f"- **结论：{rep.verdict}**")
    out.append("")
    if not rep.findings:
        out.append("没有命中任何规则。注意：静态审查只能发现已知形态，" 
                   "“没查出问题”不等于安全，来源和作者仍然要看。")
        return "\n".join(out)

    for sev, label in (("HIGH", "高危"), ("MEDIUM", "中危"), ("LOW", "低危")):
        items = [f for f in rep.findings if f.severity == sev]
        if not items:
            continue
        out.append(f"## {label}（{len(items)}）")
        out.append("")
        seen = set()
        for f in items:
            key = (f.rule, f.file, f.evidence)
            if key in seen:
                continue
            seen.add(key)
            out.append(f"**[{f.rule}] {f.title}**")
            out.append(f"- 位置：`{f.file}` 第 {f.line} 行")
            out.append(f"- 证据：{f.evidence}")
            out.append(f"- 建议：{f.advice}")
            out.append("")
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser(description="skill / MCP 静态安全审查（只读）")
    ap.add_argument("target", help="要审查的目录、文件或 .zip")
    ap.add_argument("--md", help="把 Markdown 报告写到该路径")
    ap.add_argument("--json", dest="json_out", help="把 JSON 结果写到该路径")
    ap.add_argument("--min-severity", default="LOW", choices=["LOW", "MEDIUM", "HIGH"],
                    help="低于该等级的不在控制台显示")
    args = ap.parse_args()

    t = Path(args.target).expanduser()
    if not t.exists():
        print(f"路径不存在：{t}", file=sys.stderr)
        return 2

    rep = Report(target=str(t))
    if t.is_file() and t.suffix.lower() == ".zip":
        root = scan_zip(rep, t)
        scan(rep, root, root)
    elif t.is_file():
        raw = t.read_bytes()
        text = decode_bytes(raw)
        rep.scanned = 1
        check_text_file(rep, text, t.name, t, t.parent)
    else:
        scan(rep, t, t)

    rep.findings.sort(key=lambda f: (ORDER[f.severity], f.file, f.line))

    md = render_md(rep)
    print(md)

    if args.md:
        Path(args.md).write_text(md, encoding="utf-8")
        print(f"\n[已写入] {args.md}")
    if args.json_out:
        payload = {
            "target": rep.target,
            "scanned": rep.scanned,
            "skipped": rep.skipped,
            "score": rep.score,
            "verdict": rep.verdict,
            "findings": [vars(f) for f in rep.findings],
        }
        Path(args.json_out).write_text(
            json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[已写入] {args.json_out}")

    worst = min((ORDER[f.severity] for f in rep.findings), default=9)
    return 1 if worst <= 1 else 0


if __name__ == "__main__":
    sys.exit(main())