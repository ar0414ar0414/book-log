#!/usr/bin/env bash
# Noto Sans JP を Google Fonts から取得して同梱する。
#
# next/font/google はビルドのたびに 124 個の woff2 を取りに行き、
# 失敗するとビルドごと落ちる。それを避けるため同梱している。
# フォントを更新したいときだけ実行する。
set -euo pipefail

cd "$(dirname "$0")/.."
OUT="public/fonts/noto-sans-jp"
CSS="app/fonts.css"
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
SRC="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap"

tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
curl -sf -A "$UA" "$SRC" -o "$tmp"

mkdir -p "$OUT"
urls=$(grep -oE "https://fonts\.gstatic\.com/[^)']+" "$tmp" | sed 's/[")].*//' | sort -u)
count=0
for u in $urls; do
  curl -sf "$u" -o "$OUT/$(basename "$u")"
  count=$((count + 1))
done
echo "取得: ${count} ファイル"

# ヘッダーを残したまま @font-face 部分だけ差し替える
python3 - "$tmp" "$CSS" <<'PY'
import re, sys
raw = open(sys.argv[1]).read()
css = re.sub(r"https://fonts\.gstatic\.com/[^)']+?/([^/)']+\.woff2)", r"/fonts/noto-sans-jp/\1", raw)
old = open(sys.argv[2]).read()
header = old[: old.index("@font-face")]
open(sys.argv[2], "w").write(header + css)
PY
echo "更新: $CSS"
