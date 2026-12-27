import { sql, type SQL } from "drizzle-orm";

/**
 * 本棚の並び順。
 *
 * 一覧の並びと、書籍詳細の「前へ／次へ」が食い違っていると、
 * 一覧で見た順に進めない。両方からこの定義を参照する。
 */
export const SORT_COOKIE = "folio_book_sort";

export const SORT_OPTIONS = [
  { value: "createdAt_desc", label: "追加日（新しい順）" },
  { value: "createdAt_asc", label: "追加日（古い順）" },
  { value: "title_asc", label: "タイトル（五十音）" },
  { value: "rating_desc", label: "評価（高い順）" },
  { value: "finishedAt_desc", label: "読了日（新しい順）" },
] as const;

export type SortKey = (typeof SORT_OPTIONS)[number]["value"];
export const DEFAULT_SORT: SortKey = "createdAt_desc";

export function isSortKey(v: unknown): v is SortKey {
  return SORT_OPTIONS.some((o) => o.value === v);
}

/** 1年間保持。表示設定なのでクライアントから書き換える */
export function sortCookie(key: SortKey): string {
  return `${SORT_COOKIE}=${key}; path=/; max-age=31536000; samesite=lax`;
}

export function isAscending(key: SortKey): boolean {
  return key === "createdAt_asc" || key === "title_asc";
}

/**
 * 並び替えに使う式。テーブル別名を受け取るのは、前後移動のカーソルで
 * サブクエリ側（別名 b2）にも同じ式が要るため。
 *
 * NULL は coalesce で端に寄せる。row 比較は NULL をうまく扱えないので、
 * NULLS LAST を付けるのではなく値を置き換える。
 */
export function sortColumnSql(key: SortKey, alias: string): SQL {
  const a = sql.raw(`"${alias}"`);
  switch (key) {
    case "title_asc":
      return sql`${a}.title`;
    case "rating_desc":
      // 未評価は一番下へ
      return sql`coalesce(${a}.rating, -1)`;
    case "finishedAt_desc":
      // 読了日なしは一番下へ
      return sql`coalesce(${a}.finished_at, '-infinity'::timestamptz)`;
    case "createdAt_asc":
    case "createdAt_desc":
    default:
      return sql`${a}.created_at`;
  }
}

/** 一覧の並び。同値のときの順序を id で固定する（固定しないと前後移動が成立しない） */
export function orderByFor(key: SortKey): SQL[] {
  const col = sortColumnSql(key, "books");
  const dir = sql.raw(isAscending(key) ? "ASC" : "DESC");
  return [sql`${col} ${dir}`, sql`"books"."id" ${dir}`];
}

/**
 * 表示順での隣を引くための条件。
 * 値は JS に往復させずサブクエリで DB 側と直接比べる
 * （timestamp はマイクロ秒精度だが Date はミリ秒までしか持てず、
 *   丸めで自分自身が隣として引っかかる）。
 */
export function neighborQuery(key: SortKey, bookId: string, direction: "prev" | "next") {
  const col = sortColumnSql(key, "books");
  const cursor = sql`(SELECT ${sortColumnSql(key, "b2")}, "b2"."id" FROM books "b2" WHERE "b2"."id" = ${bookId})`;

  // 昇順表示なら next は「より大きい」、降順表示なら「より小さい」
  const forward = isAscending(key) ? direction === "next" : direction === "prev";
  const cmp = sql.raw(forward ? ">" : "<");
  const dir = sql.raw(forward ? "ASC" : "DESC");

  return {
    where: sql`(${col}, "books"."id") ${cmp} ${cursor}`,
    orderBy: [sql`${col} ${dir}`, sql`"books"."id" ${dir}`],
  };
}
