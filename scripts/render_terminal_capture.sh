#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/.."
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
{
 echo '$ node dist/cli.js examples/02-missing-refresh-no-record-route.sip'
 node dist/cli.js examples/02-missing-refresh-no-record-route.sip --color || true
} > "$tmp"
python3 scripts/render_terminal.py "$tmp" docs/terminal-output.png
