import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  SORT_OPTIONS, DEFAULT_SORT, isSortKey, sortCookie, isAscending,
  orderByFor, neighborQuery, SORT_COOKIE,
} from "@/lib/book-sort";

/** 生成された SQL を文字列で見る */
const sqlText = (chunks: { queryChunks?: unknown[] }[] | { queryChunks?: unknown[] }) =>
  JSON.stringify(chunks);

describe("並び順の定義", () => {
  it("壊れた Cookie 値を弾く", () => {
    for (const v of [undefined, null, "", "createdAt", "DROP TABLE", 1]) {
      expect(isSortKey(v)).toBe(false);
    }
    expect(isSortKey(DEFAULT_SORT)).toBe(true);
  });

  it("すべての選択肢が有効なキーとして扱える", () => {
    for (const o of SORT_OPTIONS) expect(isSortKey(o.value)).toBe(true);
  });

  it("Cookie はサイト全体・1年保持", () => {
    const c = sortCookie("title_asc");
    expect(c).toContain(`${SORT_COOKIE}=title_asc`);
    expect(c).toContain("path=/");
    expect(c).toContain("max-age=31536000");
  });

  it("昇順で並べるのはタイトルと追加日（古い順）だけ", () => {
    expect(isAscending("title_asc")).toBe(true);
    expect(isAscending("createdAt_asc")).toBe(true);
    expect(isAscending("createdAt_desc")).toBe(false);
    expect(isAscending("rating_desc")).toBe(false);
    expect(isAscending("finishedAt_desc")).toBe(false);
  });
});

describe("SQL の組み立て", () => {
  it("同値のときの順序を id で固定する（固定しないと前後移動が成立しない）", () => {
    for (const o of SORT_OPTIONS) {
      expect(sqlText(orderByFor(o.value)), `${o.value} に id が無い`).toContain("id");
    }
  });

  it("未評価・読了日なしは端へ寄せる（row 比較は NULL を扱えない）", () => {
    expect(sqlText(orderByFor("rating_desc"))).toContain("coalesce");
    expect(sqlText(orderByFor("finishedAt_desc"))).toContain("coalesce");
  });

  it("前後の条件は向きが逆になる", () => {
    for (const o of SORT_OPTIONS) {
      const prev = sqlText(neighborQuery(o.value, "11111111-1111-4111-8111-111111111111", "prev").where);
      const next = sqlText(neighborQuery(o.value, "11111111-1111-4111-8111-111111111111", "next").where);
      expect(prev, `${o.value} の前後が同じ条件`).not.toBe(next);
    }
  });

  it("カーソルは DB 側の値と比べる（JS の Date を往復させない）", () => {
    // Date はミリ秒までしか持てず、timestamp を往復させると
    // 丸めで自分自身が隣として引っかかる
    const q = neighborQuery("createdAt_desc", "11111111-1111-4111-8111-111111111111", "next");
    expect(sqlText(q.where)).toContain("SELECT");
    expect(sqlText(q.where)).toContain("b2");
  });
});

describe("一覧と前後移動が同じ定義を使う", () => {
  it("本棚ページとクライアントが共通の定義を参照する", () => {
    const page = readFileSync("app/(app)/books/page.tsx", "utf8");
    const shelf = readFileSync("components/books/BooksShelf.tsx", "utf8");
    expect(page).toContain("orderByFor");
    expect(shelf).toContain("@/lib/book-sort");
    // 選択肢をコンポーネント側で持ち直していないこと
    expect(shelf).not.toMatch(/const SORT_OPTIONS\s*[:=]/);
  });

  it("書籍詳細の前後も同じ定義を使う", () => {
    const detail = readFileSync("app/(app)/books/[id]/page.tsx", "utf8");
    expect(detail).toContain("neighborQuery");
    // 更新日固定の実装が残っていないこと
    expect(detail).not.toContain("books.updatedAt), desc(books.id)");
  });
});
