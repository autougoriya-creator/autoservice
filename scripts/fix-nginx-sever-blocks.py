#!/usr/bin/env python3
"""Remove Certbot sever-only nginx server blocks without proxy_pass; fix leading rver typo."""
from pathlib import Path
import re
import sys


def server_names(block_lines: list[str]) -> list[str]:
    names: list[str] = []
    for bl in block_lines:
        s = bl.strip()
        if "#" in s:
            s = s.split("#", 1)[0].strip()
        if not s.startswith("server_name"):
            continue
        rest = s[len("server_name") :].strip().rstrip(";").strip()
        names.extend(n for n in rest.split() if n)
    return names


def is_server_open(line: str) -> bool:
    s = line.lstrip()
    # match "server {" / "server{" but NOT "server_name"
    return bool(re.match(r"server\s*\{", s))


p = Path(sys.argv[1] if len(sys.argv) > 1 else "/etc/nginx/sites-enabled/autoservice")
text = p.read_text()
if text.startswith("rver {"):
    text = "server {" + text[len("rver {") :]
    print("FIXED leading rver { -> server {")

lines = text.splitlines(True)
out, i = [], 0
removed = 0
block_no = 0
while i < len(lines):
    line = lines[i]
    if is_server_open(line):
        block = [line]
        depth = line.count("{") - line.count("}")
        i += 1
        while i < len(lines) and depth > 0:
            block.append(lines[i])
            depth += lines[i].count("{") - lines[i].count("}")
            i += 1
        block_no += 1
        joined = "".join(block)
        names = server_names(block)
        has_proxy = "proxy_pass" in joined
        listens = [ln.strip() for ln in block if ln.strip().startswith("listen")]
        print(f"BLOCK {block_no}: names={names} proxy={has_proxy} listen={listens}")
        only_sever = names == ["sever.washcore.ru"]
        if only_sever and not has_proxy:
            print("REMOVED sever-only block without proxy_pass")
            removed += 1
            continue
        out.extend(block)
        continue
    out.append(line)
    i += 1

p.write_text("".join(out))
print(f"OK written {p} (removed={removed})")
if removed == 0:
    print("NOTE: nothing removed — paste output above + grep server_name")
