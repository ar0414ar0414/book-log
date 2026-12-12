import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * 日次保守は実際に走らせて確かめるのが難しいので、
 * 壊れやすい約束事をソース上で押さえておく。
 */
const route = readFileSync("app/api/cron/maintenance/route.ts", "utf8");
const vercelJson = JSON.parse(readFileSync("vercel.json", "utf8"));

describe("保守用 Cron", () => {
  it("vercel.json の cron パスと実装のパスが一致している", () => {
    const paths = vercelJson.crons.map((c: { path: string }) => c.path);
    expect(paths).toContain("/api/cron/maintenance");
  });

  it("CRON_SECRET による認証がある", () => {
    expect(route).toContain("CRON_SECRET");
    expect(route).toContain("Unauthorized");
  });

  it("キープアライブを続けている（無料プランの自動停止対策）", () => {
    expect(route).toContain("/rest/v1/");
  });

  it("孤児の判定は DB に行が無いオブジェクト", () => {
    expect(route).toContain("LEFT JOIN photos");
    expect(route).toContain("p.id IS NULL");
  });

  it("アップロード中のものを巻き込まない猶予がある", () => {
    // ファイルが先に出来て DB 行が後から入るため、直近のものは対象外にする
    expect(route).toMatch(/created_at < now\(\) - /);
    expect(route).toContain("ORPHAN_GRACE");
  });

  it("1回の実行で消す件数に上限がある", () => {
    expect(route).toContain("ORPHAN_BATCH");
    expect(route).toContain("LIMIT");
  });

  it("storage.objects を直接 DELETE していない（実体が残るため）", () => {
    expect(route).not.toMatch(/DELETE\s+FROM\s+storage\.objects/i);
    expect(route).toContain(".remove(");
  });

  it("サービスロールは保守処理だけで使う", () => {
    const admin = readFileSync("lib/supabase/admin.ts", "utf8");
    expect(admin).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(admin).toContain("persistSession: false");
  });

  it("古い keep-alive のパスが残っていない", () => {
    expect(JSON.stringify(vercelJson)).not.toContain("keep-alive");
    expect(readFileSync("README.md", "utf8")).not.toContain("/api/cron/keep-alive");
  });
});
