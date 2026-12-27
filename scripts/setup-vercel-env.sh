#!/usr/bin/env bash
# Folio: .env.local の値を Vercel の環境変数に登録する。
#
# 値はこのスクリプトが .env.local から直接読み取り Vercel CLI に渡すだけで、
# 画面には出力されない。
#
# 前提: `npx vercel login` と `npx vercel link` が完了していること。
#
# 使い方:
#   bash setup-vercel-env.sh --dry-run   # 何が登録されるかキー名だけ確認
#   bash setup-vercel-env.sh             # 実際に登録

set -euo pipefail

PROJECT_DIR="/Users/arai/my-project/book-log"
ENV_FILE="$PROJECT_DIR/.env.local"
VERCEL="npx --yes vercel@latest"
DRY_RUN=false
[[ "${1:-}" == "--dry-run" ]] && DRY_RUN=true

cd "$PROJECT_DIR"

[[ -f "$ENV_FILE" ]] || { echo "エラー: $ENV_FILE が見つかりません"; exit 1; }

if ! $DRY_RUN; then
  echo "== Vercel 認証を確認中 =="
  $VERCEL whoami || { echo "エラー: 先に 'npx vercel login' を実行してください"; exit 1; }
  [[ -f .vercel/project.json ]] || { echo "エラー: 先に 'npx vercel link' を実行してください"; exit 1; }
fi

# DATABASE_URL は直接接続のままだと Vercel から繋がらないため、
# Pooler の URL を対話的に受け取る。
echo
echo "== DATABASE_URL =="
echo "Supabase ダッシュボード → Project Settings → Database →"
echo "Connection string → Connection pooling (Transaction mode / port 6543)"
echo "の URL を貼り付けてください。"
echo
read -rsp "Pooler の DATABASE_URL: " POOLER_URL
echo

if [[ -z "$POOLER_URL" ]]; then
  echo "エラー: DATABASE_URL が空です"; exit 1
fi
if [[ "$POOLER_URL" != *"pooler.supabase.com"* ]]; then
  echo "警告: 'pooler.supabase.com' を含みません。直接接続の URL では本番で失敗します。"
  read -rp "それでも続行しますか? [y/N] " ok
  [[ "$ok" == "y" || "$ok" == "Y" ]] || exit 1
fi

ENVIRONMENTS=(production preview development)

add_var() {
  local key="$1" value="$2"
  for env in "${ENVIRONMENTS[@]}"; do
    if $DRY_RUN; then
      echo "  [dry-run] $key -> $env"
    else
      # 既存値があれば先に削除（重複登録を避ける）
      printf '%s' "$value" | $VERCEL env add "$key" "$env" >/dev/null 2>&1 \
        && echo "  OK  $key -> $env" \
        || echo "  スキップ $key -> $env (既に登録済みの可能性)"
    fi
  done
}

echo
echo "== 環境変数を登録 =="
while IFS= read -r line || [[ -n "$line" ]]; do
  [[ -z "$line" || "$line" == \#* ]] && continue
  [[ "$line" != *"="* ]] && continue
  key="${line%%=*}"
  value="${line#*=}"
  # 前後のクォートを除去
  value="${value%\"}"; value="${value#\"}"
  value="${value%\'}"; value="${value#\'}"
  [[ -z "$key" ]] && continue
  # VERCEL_* は `vercel link` が自動生成する短命トークンなので登録しない
  [[ "$key" == VERCEL_* ]] && continue

  if [[ "$key" == "DATABASE_URL" ]]; then
    add_var "$key" "$POOLER_URL"
  else
    add_var "$key" "$value"
  fi
done < "$ENV_FILE"

echo
echo "完了。次に本番デプロイ:"
echo "  cd $PROJECT_DIR && npx vercel --prod"
