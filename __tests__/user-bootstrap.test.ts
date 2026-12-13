import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * 新規ユーザーの初回ログインで詰まないための取り決め。
 *
 * books / quotes / tags などは public.users への外部キーを持つため、
 * users 行が無い状態で作ろうとすると FK 違反 (23503) になる。
 * 実 DB で「タグを先に入れると失敗、users を先に作れば成功」を確認済み。
 */
const callback = readFileSync("app/auth/callback/route.ts", "utf8");
const booksRoute = readFileSync("app/api/books/route.ts", "utf8");
const helper = readFileSync("lib/ensure-user.ts", "utf8");

describe("初回ログインの初期化", () => {
  it("コールバックで users 行を用意している", () => {
    expect(callback).toContain("ensureUserRow");
  });

  it("users 行の用意はデフォルトタグの作成より前に行う", () => {
    const ensure = callback.indexOf("ensureUserRow(user)");
    const seed = callback.indexOf("DEFAULT_TAGS.map");
    expect(ensure).toBeGreaterThan(-1);
    expect(seed).toBeGreaterThan(-1);
    expect(ensure, "タグ作成より後になっている").toBeLessThan(seed);
  });

  it("初期化に失敗してもログイン自体は通す", () => {
    // ここで例外を投げるとログインできなくなる
    expect(callback).toMatch(/catch\s*\(/);
    expect(callback).toContain("/dashboard");
  });

  it("本の作成でも同じ処理を使い回している（重複実装にしない）", () => {
    expect(booksRoute).toContain("ensureUserRow");
    expect(booksRoute).not.toContain("insert(users)");
  });

  it("既に行があっても壊れない", () => {
    expect(helper).toContain("onConflictDoNothing");
  });
});

describe("スキーマと実 DB の型", () => {
  it("時刻カラムは withTimezone を宣言している", () => {
    // 実 DB は TIMESTAMPTZ。宣言を省くと drizzle-kit が
    // 「timezone を外す」差分を出し、流すと時刻がずれる
    const schema = readFileSync("db/schema.ts", "utf8");
    const plain = schema.match(/timestamp\("\w+"\)(?!\s*,)/g) ?? [];
    expect(plain, `withTimezone 無しの宣言が残っている: ${plain.join(", ")}`).toEqual([]);
    expect((schema.match(/withTimezone: true/g) ?? []).length).toBe(9);
  });
});
