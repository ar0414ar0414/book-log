import { describe, it, expect } from "vitest";
import { normalizeIsbn, isbnForStorage } from "@/lib/isbn";

describe("normalizeIsbn", () => {
  it("ISBN-13 はそのまま", () => {
    expect(normalizeIsbn("9784815629120")).toBe("9784815629120");
  });

  it("ISBN-10 を ISBN-13 に変換する", () => {
    // ISBN-10 → 13 では検査数字が変わる（末尾をそのまま持ち越さない）
    // 0306406152 ↔ 9780306406157 は ISBN の仕様書にある対応例
    expect(normalizeIsbn("0306406152")).toBe("9780306406157");
    // 実データの 2 冊
    expect(normalizeIsbn("4479797939")).toBe("9784479797937");
    expect(normalizeIsbn("4478117748")).toBe("9784478117743");
  });

  it("同じ本は 10 桁でも 13 桁でも同じ値になる（これが重複判定の肝）", () => {
    expect(normalizeIsbn("0306406152")).toBe(normalizeIsbn("9780306406157"));
    expect(normalizeIsbn("4478117748")).toBe(normalizeIsbn("9784478117743"));
  });

  it("ハイフンや空白を無視する", () => {
    expect(normalizeIsbn("978-0-306-40615-7")).toBe("9780306406157");
    expect(normalizeIsbn(" 0-306-40615-2 ")).toBe("9780306406157");
  });

  it("末尾が X の ISBN-10 も扱える", () => {
    expect(normalizeIsbn("080442957X")).toBe("9780804429573");
  });

  it("ISBN として読めないものは null", () => {
    for (const v of [null, undefined, "", "   ", "abc", "12345", "97848156291201"]) {
      expect(normalizeIsbn(v)).toBeNull();
    }
  });
});

describe("isbnForStorage", () => {
  it("正規化できれば ISBN-13 を保存する", () => {
    expect(isbnForStorage("4479797939")).toBe("9784479797937");
  });

  it("正規化できない入力は捨てずに残す", () => {
    expect(isbnForStorage("社内管理番号-123")).toBe("社内管理番号-123");
  });

  it("空は null", () => {
    expect(isbnForStorage("")).toBeNull();
    expect(isbnForStorage("   ")).toBeNull();
    expect(isbnForStorage(null)).toBeNull();
  });
});
