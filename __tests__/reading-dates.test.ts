import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { computeStats } from "@/lib/stats";
import type { BookListItem } from "@/types";

const route = readFileSync("app/api/books/[id]/route.ts", "utf8");

function book(p: Partial<BookListItem>): BookListItem {
  return {
    id: Math.random().toString(36).slice(2), title: "本", author: null, coverUrl: null,
    genre: null, status: "done", rating: null, startedAt: null, finishedAt: null,
    currentPage: null, pageCount: null,
    createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-01"), ...p,
  } as BookListItem;
}

describe("ステータス変更時の日付", () => {
  it("読中・読了にしたとき日付を補う", () => {
    expect(route).toContain('patch.status === "reading" || patch.status === "done"');
    expect(route).toContain("patch.startedAt = now");
    expect(route).toContain("patch.finishedAt = now");
  });

  it("すでに日付がある本は上書きしない", () => {
    expect(route).toContain("!current?.startedAt");
    expect(route).toContain("!current?.finishedAt");
  });

  it("明示的に送られた日付を優先する", () => {
    // 手入力で日付を直したときに当日で潰されては困る
    expect(route).toContain("patch.startedAt === undefined");
    expect(route).toContain("patch.finishedAt === undefined");
  });
});

describe("読了日が無いときに統計がずれる問題", () => {
  const NOW = new Date("2026-07-15T00:00:00Z");

  it("読了日があれば、更新日を変えても集計は動かない", () => {
    const withDate = book({ finishedAt: new Date("2026-03-10"), updatedAt: new Date("2026-03-10") });
    const edited = { ...withDate, updatedAt: new Date("2026-12-27") }; // メモを直した想定

    expect(computeStats([withDate], 2026, NOW).monthly[2]).toBe(1); // 3月
    expect(computeStats([edited], 2026, NOW).monthly[2], "更新しただけで月が動いた").toBe(1);
    expect(computeStats([edited], 2026, NOW).monthly[11]).toBe(0);  // 12月に移っていない
  });

  it("読了日が無いと更新日に引きずられる（これが直したかった状態）", () => {
    const noDate = book({ finishedAt: null, updatedAt: new Date("2026-03-10") });
    const edited = { ...noDate, updatedAt: new Date("2026-12-27") };

    expect(computeStats([noDate], 2026, NOW).monthly[2]).toBe(1);
    expect(computeStats([edited], 2026, NOW).monthly[11], "代用動作の確認").toBe(1);
  });
});

describe("バックフィル", () => {
  const sql = readFileSync("supabase/migrations/007_backfill_reading_dates.sql", "utf8");

  it("いま表示されている値（updated_at）で固定する", () => {
    expect(sql).toContain("SET finished_at = updated_at");
  });

  it("開始日が読了日より後にならないようにする", () => {
    // 平均読了日数の計算に入るため、逆転すると負の日数になる
    expect(sql).toContain("LEAST(created_at");
  });

  it("日付がある本には触らない", () => {
    expect(sql).toContain("finished_at IS NULL");
    expect(sql).toContain("started_at IS NULL");
  });
});
