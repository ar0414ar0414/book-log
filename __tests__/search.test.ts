import { describe, it, expect } from "vitest";
import { normalizeForSearch, matchesNormalized } from "@/lib/search";

const match = (haystack: string, query: string) =>
  matchesNormalized([normalizeForSearch(haystack)], normalizeForSearch(query));

describe("normalizeForSearch", () => {
  it("カタカナをひらがなに寄せる", () => {
    expect(normalizeForSearch("ホン")).toBe(normalizeForSearch("ほん"));
  });

  it("全角英数を半角にそろえる", () => {
    expect(normalizeForSearch("ＡＢＣ１２３")).toBe("abc123");
  });

  it("半角カナを全角にそろえてから比較できる", () => {
    expect(normalizeForSearch("ﾊﾞｯｸ")).toBe(normalizeForSearch("バック"));
  });

  it("英字の大小を吸収する", () => {
    expect(normalizeForSearch("Design")).toBe(normalizeForSearch("design"));
  });

  it("長音はそのまま残す（別語になるため）", () => {
    expect(normalizeForSearch("コーヒー")).toContain("ー");
  });

  it("濁点・半濁点は区別する", () => {
    expect(normalizeForSearch("はし")).not.toBe(normalizeForSearch("ばし"));
    expect(normalizeForSearch("ハット")).not.toBe(normalizeForSearch("バット"));
  });

  it("前後の空白を落とす", () => {
    expect(normalizeForSearch("  本  ")).toBe("本");
  });
});

describe("実際の検索で当たってほしい組み合わせ", () => {
  it.each([
    ["カタカナ入力でひらがなの本文に当たる", "読書のほん", "ホン"],
    ["ひらがな入力でカタカナの本文に当たる", "デザインの本", "ではいん".replace("ではいん", "デザイン")],
    ["全角入力で半角の本文に当たる", "React入門", "Ｒｅａｃｔ"],
    ["大文字入力で小文字の本文に当たる", "typescript", "TypeScript"],
  ])("%s", (_label, haystack, query) => {
    expect(match(haystack, query)).toBe(true);
  });

  it("関係ない語には当たらない", () => {
    expect(match("読書の本", "料理")).toBe(false);
  });

  it("空の検索語はすべて通す", () => {
    expect(match("なんでも", "")).toBe(true);
    expect(match("なんでも", "   ")).toBe(true);
  });
});

describe("matchesNormalized", () => {
  it("複数の候補のどれかに当たればよい", () => {
    const fields = ["ほんぶん", "めも", "しょせきめい"].map(normalizeForSearch);
    expect(matchesNormalized(fields, normalizeForSearch("ショセキ"))).toBe(true);
    expect(matchesNormalized(fields, normalizeForSearch("みつからない"))).toBe(false);
  });
});
