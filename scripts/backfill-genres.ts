/**
 * ジャンル・ページ数が空の蔵書を、国立国会図書館サーチでさかのぼって埋める。
 *
 *   npm run backfill:genres -- --dry-run
 *   npm run backfill:genres
 *
 * 新規登録時は POST /api/books が同じことをしているので、これは一度流せば済む。
 * 解析は lib/ndl/search.ts をそのまま使う（挙動がずれないように）。
 */
import pg from "pg";
import { fetchNdlByIsbn } from "../lib/ndl/search";
import { isEnglishGenre } from "../lib/utils";

interface Row {
  id: string;
  title: string;
  isbn: string;
  genre: string | null;
  ndc: string | null;
  page_count: number | null;
}

const dryRun = process.argv.includes("--dry-run");

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL が未設定です（.env.local を読めていない可能性があります）");
    process.exitCode = 1;
    return;
  }

  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rows } = await client.query<Row>(
      // ndc が無い本も対象にする。統計の内訳をこれでまとめるため、
      // すでに日本語の件名が入っている本にも NDC だけは入れておきたい。
      `SELECT id, title, isbn, genre, ndc, page_count
         FROM books
        WHERE isbn IS NOT NULL
          AND (genre IS NULL OR genre = '' OR page_count IS NULL OR ndc IS NULL)
        ORDER BY title`,
    );

    console.log(`${dryRun ? "[dry-run] " : ""}対象: ${rows.length}冊\n`);
    let updated = 0;

    for (const book of rows) {
      const ndl = await fetchNdlByIsbn(book.isbn);

      // Google Books の英語カテゴリは NDL の日本語件名で置き換える。
      // 手で直した日本語の値は残す。
      const replaceable = !book.genre || isEnglishGenre(book.genre);
      const genre = replaceable && ndl?.subject ? ndl.subject : book.genre;
      const pageCount = book.page_count ?? ndl?.pageCount ?? null;
      const ndc = book.ndc ?? ndl?.ndc ?? null;

      const changes: string[] = [];
      if (genre !== book.genre) changes.push(`ジャンル ${book.genre ?? "（空）"} → ${genre}`);
      if (book.page_count == null && pageCount != null) changes.push(`ページ数 → ${pageCount}`);
      if (book.ndc == null && ndc != null) changes.push(`NDC → ${ndc}`);

      const label = book.title.slice(0, 18).padEnd(20);
      if (changes.length === 0) {
        console.log(`  - ${label} 見つからず`);
        continue;
      }
      console.log(`  ${dryRun ? "*" : "✓"} ${label} ${changes.join(" / ")}`);

      if (!dryRun) {
        // updated_at は据え置く。本棚の並び順が backfill で入れ替わらないように。
        await client.query(
          `UPDATE books SET genre = $1, page_count = $2, ndc = $3, updated_at = updated_at WHERE id = $4`,
          [genre, pageCount, ndc, book.id],
        );
        updated++;
      }
      await new Promise((resolve) => setTimeout(resolve, 300)); // NDL に連続で叩かない
    }

    console.log(dryRun ? "\n[dry-run] 実際には更新していません" : `\n更新: ${updated}冊`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
