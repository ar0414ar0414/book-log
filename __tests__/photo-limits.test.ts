import { describe, it, expect } from "vitest";
import {
  MAX_PHOTO_BYTES, MAX_PHOTOS_PER_BOOK, MAX_TOTAL_BYTES, formatBytes,
} from "@/lib/photo-limits";

describe("写真の上限", () => {
  it("1ファイルの上限が設定されている", () => {
    expect(MAX_PHOTO_BYTES).toBe(10 * 1024 * 1024);
  });

  it("1冊あたりの枚数に上限がある", () => {
    expect(MAX_PHOTOS_PER_BOOK).toBeGreaterThan(0);
  });

  it("合計容量は Supabase 無料枠(1GB)に余裕を残す", () => {
    expect(MAX_TOTAL_BYTES).toBeLessThan(1024 * 1024 * 1024);
  });

  it("1冊を上限まで埋めても合計上限を超えない見積もりになっている", () => {
    // 圧縮後 1 枚あたり約 1MB。50 枚でも 50MB 程度で、合計上限の範囲に収まる
    const perBookWorst = MAX_PHOTOS_PER_BOOK * 1024 * 1024;
    expect(perBookWorst).toBeLessThan(MAX_TOTAL_BYTES);
  });
});

describe("formatBytes", () => {
  it.each([
    [500, "500B"],
    [2048, "2KB"],
    [5 * 1024 * 1024, "5MB"],
    [500 * 1024 * 1024, "500MB"],
  ])("%i → %s", (input, expected) => {
    expect(formatBytes(input)).toBe(expected);
  });
});
