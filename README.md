# Folio

読んだ本を記録し、引用を保存し、AI と対話しながら読書を振り返る PWA。

スマートフォンでの利用を前提にしたレイアウトで、ホーム画面に追加するとアプリとして動作します。

## 主な機能

- **本棚** — Google Books 検索・ISBN バーコードスキャンからの登録、積読/読中/読了の管理、読書ページ数の記録
- **引用** — 本の一文を保存し、タグ付け・お気に入り・横断検索。ホームの読中の本から直接追加もできる
- **写真** — 本のページを撮影して保存、AI による OCR でテキスト抽出、そのまま引用化。拡大表示のまま前後の写真へ移動できる
- **AI 対話** — 書籍情報と保存した引用を文脈に、本について AI と対話。読書記録や要約の生成
- **統計** — 年ごとの読了冊数、月別ペース、ジャンル・著者の傾向、平均読了日数

## 技術構成

| 領域 | 使用技術 |
|---|---|
| フレームワーク | Next.js 16 (App Router) / React 19 |
| スタイル | Tailwind CSS 4 |
| DB | Supabase (PostgreSQL) + Drizzle ORM |
| 認証 | Supabase Auth (Google OAuth) |
| ストレージ | Supabase Storage（非公開バケット + 署名付き URL） |
| AI | Gemini (`gemini-2.5-flash`) / Claude (`claude-haiku-4-5`) を設定で切り替え |
| ホスティング | Vercel |
| テスト | Vitest |

Node.js は 24 系を使います（Vercel のランタイムに合わせています）。

## セットアップ

### 1. 依存のインストール

```bash
npm ci
```

### 2. 環境変数

`.env.local.example` をコピーして `.env.local` を作り、値を埋めます。

```bash
cp .env.local.example .env.local
```

| 変数 | 必須 | 用途 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase プロジェクト URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Supabase anon キー |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | サーバー側の管理操作 |
| `DATABASE_URL` | ✅ | Drizzle からの接続（**後述の注意点を参照**） |
| `GEMINI_API_KEY` | △ | Gemini プロバイダーを有効にする |
| `ANTHROPIC_API_KEY` | △ | Claude プロバイダーを有効にする |
| `GOOGLE_BOOKS_API_KEY` | △ | 無くても検索は動くが制限が緩くなる |
| `CRON_SECRET` | △ | keep-alive Cron の認証用。**本番 (Vercel) のみ**で、ローカルでは不要 |

AI キーは最低どちらか 1 つあれば動きます。設定画面に表示されるプロバイダーは
`GET /api/ai/providers` がキーの有無から判定しています。

### 書誌情報の取得先

| API | キー | 使いどころ |
|---|---|---|
| [Google Books](https://developers.google.com/books) | 任意 | タイトル・著者・表紙・説明文の検索 |
| [国立国会図書館サーチ](https://ndlsearch.ndl.go.jp/help/api) | 不要 | 日本語のジャンル（件名）・NDC 分類・ページ数 |

Google Books はジャンルを英語（`Business & Economics`）で返すか、返さないことが
多いので、ISBN があれば NDL も引いて日本語の件名を優先します（[lib/ndl/search.ts](lib/ndl/search.ts)）。
NDL は補助的な情報源なので、落ちても 4 秒で諦めて登録は続行します。

統計のジャンル内訳は、件名ではなく NDC の第 1 桁（10 分類）で数えます。
NDL の件名は「経営組織」「人生訓」と細かく、そのまま数えると一冊ずつに
散ってしまうためです。ジャンルを手で直すと NDC は破棄され、件名で数え直します。

### 3. データベース

スキーマは `supabase/migrations/*.sql` を Supabase の SQL Editor で順に実行して作ります。
**`npm run db:migrate` は使えません**（後述）。

ストレージは `book-photos` バケットを**非公開**で作成し、`supabase/migrations/004_photos_private_bucket.sql`
のポリシーを適用します。

### 4. 起動

```bash
npm run dev
```

初回ログイン時に、引用用のデフォルトタグ 8 件が自動で作成されます（`app/auth/callback/route.ts`）。

## ⚠️ 注意点

知らないと必ず詰まる点です。

### `npm run db:migrate` は動きません

テーブルは `supabase/migrations/001_initial.sql` を手で流して作られており、Drizzle 側の
管理テーブル `drizzle.__drizzle_migrations` が空のままです。この状態で `db:migrate` を実行すると
`drizzle/0000_*.sql` の `CREATE TABLE` から適用しにいき、既存テーブルと衝突します。

**スキーマ変更の手順:**

1. `db/schema.ts` を編集
2. `npm run db:generate` で `drizzle/` に差分 SQL を生成（レビュー用）
3. 同じ内容を `supabase/migrations/` に連番の `.sql` として追加
4. その SQL を Supabase の SQL Editor で実行

Drizzle の journal をベースライン化すれば `db:migrate` を使えるようになりますが、現状は未対応です。
いずれにせよ `drizzle-kit push` は使わないこと（次項）。

### この Supabase プロジェクトは別アプリと同居している

`public` スキーマには、このアプリのテーブル（`users` / `books` / `quotes` / `tags` /
`quote_tags` / `photos` / `ai_conversations`）のほかに、**別アプリのテーブル**が存在する。

```
ai_requests, asset_snapshots, assets, fire_settings,
liabilities, life_events, monthly_finance
```

このリポジトリのコードは一切参照していないが、**スキーマ操作のときは必ず意識すること**。

- **`drizzle-kit push` は使わないこと。** `db/schema.ts` と実 DB を直接突き合わせるため、
  スキーマに無い上記テーブルを削除対象として提案する。事故防止のため
  `db:push` スクリプトは package.json から外してある
- `drizzle-kit generate` は `drizzle/` のスナップショットとの差分を見るだけなので安全
- 手で SQL を流すときも、対象テーブルを明示すること

### 写真には上限がある

Supabase 無料プランのストレージは 1GB。圧縮後でも 1 枚 1MB 近くなるため、
`lib/photo-limits.ts` で上限を決めている。

| 対象 | 上限 |
|---|---|
| 1 ファイル | 10MB |
| 1 冊あたりの枚数 | 50 枚 |
| 1 ユーザーの合計 | 500MB |

上限に達したときは API が 409 / 507 を返し、画面に理由を出す。

### 削除は少し待ってから実行される

引用と写真の削除は、画面上はすぐ消えるが実際の削除は 6 秒後
（`hooks/usePendingDelete.ts`）。その間は通知の「元に戻す」で取り消せる。
写真はストレージから実体が消えると戻せないため、消してから復元する
方式ではなくこの形にしている。待っている間に画面を離れた場合は
その場で実行するので、消し忘れは起きない。

本の削除だけは対象外。引用・写真・AI の会話まで連鎖して消えるため、
確認ダイアログで失われるものを明示する方針を取っている。

### 失敗は必ず画面に出す

保存や削除の結果を見ずに進むと、できていないのに成功したように
見えてしまう。更新系の通信はすべて応答を確認し、失敗したら
画面を元に戻して通知（`components/ui/Toast.tsx`）で知らせる。
この約束は `__tests__/failure-feedback.test.tsx` が全ファイル走査で
見張っている。

セッション切れ（401）だけは他の失敗と区別し、ログインし直せば
直ることを伝えてログイン画面へ送る（`components/ui/SessionWatcher.tsx`）。

### 本棚の並び順は Cookie で共有する

一覧の並びと書籍詳細の「前へ／次へ」が食い違わないよう、
並び順と表示モードを Cookie に持ちサーバーと共有している
（`lib/book-sort.ts` / `lib/view-mode.ts`）。
並び順を変えると前後移動もその順序に従う。

### `DATABASE_URL` は Connection Pooler を使う

Supabase の直接接続 (`db.<ref>.supabase.co:5432`) は **IPv6 のみ**です。
IPv6 が通らない環境では名前解決に失敗して接続できません。

- **ローカル**: Session pooler (`aws-1-ap-northeast-1.pooler.supabase.com:5432`)
- **本番 (Vercel)**: Transaction pooler (`:6543`) ※サーバーレスは接続数が多いため

ユーザー名は直接接続の `postgres` ではなく `postgres.<project-ref>` になります。
URL は Supabase ダッシュボードの Connect から取得してください。

なお `lib/db.ts` では Pool の上限を 5 に制限し、dev では HMR で Pool が増殖しないよう使い回しています。

### 写真は署名付き URL で配信する

`book-photos` バケットは**非公開**です。公開 URL (`getPublicUrl`) は機能しません。
読み取り時に `lib/supabase/photo-urls.ts` の `withSignedUrls()` で署名付き URL（有効期限 1 時間）を
発行してください。`photos` テーブルに URL 列は無く、`storage_path` から都度生成します。

ストレージのパスは `<user_id>/<book_id>/<uuid>-<filename>` で、RLS ポリシーが先頭フォルダを
`auth.uid()` と突き合わせて所有者のみに読み取りを許可しています。

### 書体は同梱している

`next/font/google` はビルドのたびに Google Fonts から 124 個の woff2 を
取りに行き、この取得が失敗するとビルドごと落ちる（ローカルで 6 回に 1 回、
本番で 30 回に 1 回ほど発生していた）。外部依存を無くすため
`public/fonts/noto-sans-jp/` に同梱し、`app/fonts.css` で読み込んでいる。

- 3 つのウェイト（400 / 500 / 700）は同じ可変フォントを共有するので
  実ファイルは 124 個・5.5MB
- `unicode-range` はそのまま残してあるので、ブラウザは必要な範囲だけを
  取得する（日本語ページでも 5.5MB 全部を落とすわけではない）
- 更新したいときは `bash scripts/fetch-fonts.sh`
- `proxy.ts` の matcher から `fonts` を除外している。外すとログイン画面で
  書体が `/login` にリダイレクトされて落ちる

### ビルドには Supabase の公開環境変数が必要

`/login` は静的プリレンダリングされ、その中で Supabase クライアントを生成するため、
`NEXT_PUBLIC_SUPABASE_URL` と `NEXT_PUBLIC_SUPABASE_ANON_KEY` が無いとビルドが失敗します。
CI では疎通確認が目的ではないのでダミー値を渡しています（`.github/workflows/ci.yml`）。

## スクリプト

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run build` / `npm start` | 本番ビルド / 起動 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run verify` | 型チェック → lint → テストをまとめて実行（CI と同じ内容） |
| `npm run lint` | ESLint |
| `npm test` | Vitest（1 回実行） |
| `npm run test:watch` | Vitest（監視） |
| `npm run db:generate` | スキーマ差分から SQL 生成 |
| `npm run backfill:genres` | 既存の蔵書のジャンル・NDC を NDL で埋める（`-- --dry-run` で確認可） |

`.env.local` の値を Vercel に登録したいときは
`bash scripts/setup-vercel-env.sh --dry-run` でキー名だけ確認してから、
引数なしで実行します（値はスクリプトが直接 Vercel CLI へ渡すので画面には出ません）。

`db:*` は `.env.local` を読み込むよう `node --env-file-if-exists` を経由しています。

## テストと CI

`__tests__/` にテストを置いています。`.test.ts` は純粋なロジック（Node 環境）、
`.test.tsx` は画面を描画するもので、ファイル先頭の `// @vitest-environment jsdom` で
環境を切り替えます。描画を伴うテストは `renderApp`（`__tests__/test-utils.tsx`）を
使ってください。通知は `ToastProvider` の下でしか動きません。

ソースを静的に検査するテストもあります。アクセシビリティ（アイコンだけの
ボタンや入力欄に名前があるか）、更新系の通信が応答を確認しているか、
遅延読み込みの方針などを、実装が後戻りしないよう見張っています。

GitHub Actions で `typecheck → lint → test → build` を実行します。

ESLint は警告も含めて 0 件です。`--max-warnings=0` を付けてあるので、
警告が 1 件でも増えると CI が落ちます。

## デプロイ

Vercel の GitHub 連携により `main` への push で自動デプロイされます。

`vercel.json` の Cron で毎日 `GET /api/cron/maintenance` を叩いています
（18:00 UTC = 翌 03:00 JST）。`CRON_SECRET` による Bearer 認証を要求します。

このエンドポイントは 2 つの役割を持ちます。

1. **キープアライブ** — Supabase の無料プランは 7 日間アクセスが無いと自動停止するため
2. **孤児ファイルの回収** — 写真の削除は「DB 行 → ストレージ」の順で行っており、
   後半が失敗するとファイルだけが残る。DB に対応する行が無いオブジェクトを回収する
   （アップロード中のものを巻き込まないよう、作成から 1 日経過したものだけが対象）

## ディレクトリ構成

```
app/
  (app)/          認証後の画面（本棚・引用・統計・設定）
  (auth)/login/   ログイン
  api/            API ルート
  auth/callback/  OAuth コールバック（初回のデフォルトタグ投入もここ）
components/       UI コンポーネント
db/schema.ts      Drizzle スキーマ
drizzle/          Drizzle が生成した SQL（レビュー用・適用はしない）
supabase/migrations/  本番に適用する SQL（こちらが正）
lib/              Supabase / AI / DB クライアントと純粋ロジック
__tests__/        Vitest
```
