# -*- coding: utf-8 -*-
"""
行动预算守卫：确保每个会改变状态的动作，要么花时间，要么在分档表里写明为什么不用花。

扫描 legacy-manifest.json 登记的生产引擎与扩展，兼容函数声明、箭头函数、
单行表达式和函数别名等现有 ACT / EXT_ACT 写法。免时间动作必须逐名登记，
不再用 open* 通配豁免所有可能改变状态的动作。

用法：
    python tools/check_time.py
"""
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = json.loads(open(os.path.join(ROOT, 'tools', 'legacy-manifest.json'), encoding='utf-8').read())
ENGINE = next(item['file'] for item in MANIFEST['core'] if item['role'] == 'engine')
GAME = os.path.join(ROOT, ENGINE)
DOC = os.path.join(ROOT, 'docs', '03_玩法设计', '行动预算_分档表.md')
ADVANCE = re.compile(r'\badvance(?:Xun|Month)\s*\(')
IDENTIFIER = re.compile(r'[A-Za-z_$][\w$]*')


def read(path):
    with io.open(path, encoding='utf-8') as f:
        return f.read()


def strip_comments(src):
    """去掉行注释与块注释——注释里提到 advanceXun 不算真的调用。"""
    src = re.sub(
        r'/\*[\s\S]*?\*/',
        lambda match: ''.join('\n' if ch == '\n' else ' ' for ch in match.group()),
        src,
    )
    src = re.sub(r'(?<![:\'"])//[^\n]*', '', src)
    return src


def matching_delimiter(src, start, opening='(', closing=')'):
    """返回配对标点的下标；忽略字符串、模板和正则里的标点。"""
    depth = 0
    quote = None
    escaped = False
    regex = False
    previous = ''
    for index in range(start, len(src)):
        ch = src[index]
        if quote:
            if escaped:
                escaped = False
            elif ch == '\\':
                escaped = True
            elif ch == quote:
                quote = None
            continue
        if regex:
            if escaped:
                escaped = False
            elif ch == '\\':
                escaped = True
            elif ch == '/':
                regex = False
            continue
        if ch in ('\'', '"', '`'):
            quote = ch
            continue
        if ch == '/' and previous in ('=', '(', ',', ':', '!', '?', ';', '{', '[', '>'):
            regex = True
            continue
        if ch == opening:
            depth += 1
        elif ch == closing:
            depth -= 1
            if depth == 0:
                return index
        if not ch.isspace():
            previous = ch
    return -1


def block_at(src, start):
    end = matching_delimiter(src, start, '{', '}')
    return src[start:end + 1] if end >= 0 else ''


def statement_at(src, start):
    """取出赋值右侧，支持无分号的函数别名与跨行函数体。"""
    depth = 0
    quote = None
    escaped = False
    for index in range(start, len(src)):
        ch = src[index]
        if quote:
            if escaped:
                escaped = False
            elif ch == '\\':
                escaped = True
            elif ch == quote:
                quote = None
            continue
        if ch in ('\'', '"', '`'):
            quote = ch
            continue
        if ch in '([{':
            depth += 1
        elif ch in ')]}':
            depth -= 1
        elif ch == ';' and depth == 0:
            return src[start:index].strip()
        elif ch == '\n' and depth == 0:
            return src[start:index].strip()
    return src[start:].strip()


def rhs_body(rhs, definitions, seen=None):
    rhs = rhs.strip()
    if rhs.startswith('function'):
        paren = rhs.find('(')
        if paren >= 0:
            end = matching_delimiter(rhs, paren)
            brace = rhs.find('{', end + 1) if end >= 0 else -1
            if brace >= 0:
                return block_at(rhs, brace)
    arrow = rhs.find('=>')
    if arrow >= 0:
        body = rhs[arrow + 2:].strip()
        return block_at(body, 0) if body.startswith('{') else body
    if IDENTIFIER.fullmatch(rhs):
        seen = seen or set()
        if rhs not in seen and rhs in definitions:
            return rhs_body(definitions[rhs], definitions, seen | {rhs})
    return rhs


def function_definitions(src):
    definitions = {}
    for match in re.finditer(r'\bfunction\s+([A-Za-z_$][\w$]*)\s*\(', src):
        paren = src.find('(', match.start(1) + len(match.group(1)))
        end = matching_delimiter(src, paren)
        brace = src.find('{', end + 1) if end >= 0 else -1
        if brace >= 0:
            definitions[match.group(1)] = src[brace:]
    pattern = re.compile(
        r'\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*', re.MULTILINE,
    )
    for match in pattern.finditer(src):
        rhs = statement_at(src, match.end())
        if rhs.startswith('function') or '=>' in rhs:
            definitions[match.group(1)] = rhs
    return definitions


def collect_actions(src, source='wxcs3-game.js'):
    """抓取 ACT.foo / ACT['foo'] / EXT_ACT.foo 的全部现有赋值形式。"""
    definitions = function_definitions(src)
    pattern = re.compile(
        r'^[ \t]*(ACT|EXT_ACT)(?:\.([A-Za-z_$][\w$]*)|\[\s*[\'"]([A-Za-z_$][\w$]*)[\'"]\s*\])\s*=',
        re.MULTILINE,
    )
    actions = []
    for match in pattern.finditer(src):
        name = match.group(2) or match.group(3)
        rhs = statement_at(src, match.end())
        body = rhs_body(rhs, definitions)
        actions.append({
            'name': name,
            'registry': match.group(1),
            'body': body,
            'rhs': rhs,
            'resolved': bool(body),
            'source': source,
            'line': src.count('\n', 0, match.start()) + 1,
        })
    return actions


def doc_names(doc):
    """免时间动作只接受逐名登记，宽泛通配符会让新动作静默漏检。"""
    raw = re.findall(r'`([A-Za-z_$][\w$]*\*?)`', doc)
    wildcard = [name for name in raw if name.endswith('*')]
    if wildcard:
        raise ValueError('行动分档表不允许通配动作名，请逐名登记：' + ', '.join(wildcard))
    return set(raw)


def classify(actions, exact):
    paid, free, unknown, unresolved = [], [], [], []
    for action in actions:
        if not action['resolved']:
            unresolved.append(action)
        elif ADVANCE.search(action['body']):
            paid.append(action)
        elif action['name'] in exact:
            free.append(action)
        else:
            unknown.append(action)
    return paid, free, unknown, unresolved


def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    if not os.path.exists(GAME):
        print('找不到 ' + ENGINE)
        return 2
    if not os.path.exists(DOC):
        print('找不到分档表：' + DOC)
        return 2

    actions = []
    for relative in [ENGINE] + [item['file'] for item in MANIFEST['extensions']]:
        actions.extend(collect_actions(strip_comments(read(os.path.join(ROOT, relative))), relative))
    try:
        exact = doc_names(read(DOC))
    except ValueError as error:
        print(str(error))
        return 2
    paid, free, unknown, unresolved = classify(actions, exact)

    print('动作总数 %d ｜ 占时间 %d ｜ 已归档为免时间 %d ｜ 未分类 %d ｜ 无法解析 %d'
          % (len(actions), len(paid), len(free), len(unknown), len(unresolved)))
    for action in unresolved:
        print('  · %-18s (%s:%d) 无法解析动作定义' %
              (action['name'], action['source'], action['line']))
    if unknown:
        print('\n以下动作既没有推进时间，也没有在分档表里逐名说明——')
        print('要么给它加 advanceXun(1)，要么写进 docs/03_玩法设计/行动预算_分档表.md：')
        for action in unknown:
            print('  · %-18s (%s:%d)' %
                  (action['name'], action['source'], action['line']))
    if unknown or unresolved:
        return 1

    print('\n✔ 每个动作都有明确的时间口径。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
