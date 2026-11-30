#!/usr/bin/env python3
"""Remove Certbot sever-only nginx server blocks without proxy_pass; fix leading rver typo."""
from pathlib import Path
import sys

p = Path(sys.argv[1] if len(sys.argv) > 1 else "/etc/nginx/sites-enabled/autoservice")
text = p.read_text()
if text.startswith("rver {"):
    text = "server {" + text[len("rver {") :]
    print("FIXED leading rver { -> server {")

lines = text.splitlines(True)
out, i = [], 0
removed = 0
while i < len(lines):
    line = lines[i]
    if line.lstrip().startswith("server"):
        block = [line]
        depth = line.count("{") - line.count("}")
        i += 1
        while i < len(lines) and depth > 0:
            block.append(lines[i])
            depth += lines[i].count("{") - lines[i].count("}")
            i += 1
        joined = "".join(block)
        names = []
        for bl in block:
            s = bl.strip()
            if s.startswith("server_name"):
                names.extend(s.replace("server_name", "", 1).rstrip(";").split())
        only_sever = names and all(n == "sever.washcore.ru" for n in names)
        has_proxy = "proxy_pass" in joined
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
