import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET } from "@/lib/supabase/photo-urls";

/**
 * 日次の保守処理。
 *
 * 1. Supabase の自動一時停止を防ぐ（無料プランは7日間アクセスが無いと止まる）
 * 2. 孤児ファイルの掃除
 *    写真の削除は「DB 行を消す → ストレージを消す」の順で行っており、
 *    後半が失敗するとファイルだけが残る。実際に発生したことがあるため、
 *    DB に対応する行が無いオブジェクトを定期的に回収する。
 */

// アップロード中（ファイルは出来たが DB 行はまだ）を巻き込まないための猶予
const ORPHAN_GRACE = "1 day";
const ORPHAN_BATCH = 100;

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 1. キープアライブ
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const ping = await fetch(`${url}/rest/v1/tags?select=id&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  if (!ping.ok) {
    return NextResponse.json({ ok: false, step: "keep-alive", status: ping.status }, { status: 502 });
  }

  // 2. 孤児の回収
  let orphansFound = 0;
  let orphansDeleted = 0;
  let orphanError: string | null = null;

  try {
    const rows = await db.execute<{ name: string }>(sql`
      SELECT o.name
      FROM storage.objects o
      LEFT JOIN photos p ON p.storage_path = o.name
      WHERE o.bucket_id = ${PHOTO_BUCKET}
        AND p.id IS NULL
        AND o.created_at < now() - ${ORPHAN_GRACE}::interval
      LIMIT ${ORPHAN_BATCH}
    `);
    const names = rows.rows.map((r) => r.name);
    orphansFound = names.length;

    if (names.length > 0) {
      // ストレージ API 経由で消す。storage.objects を直接削除すると実体が残る
      const admin = createAdminClient();
      const { error } = await admin.storage.from(PHOTO_BUCKET).remove(names);
      if (error) orphanError = error.message;
      else orphansDeleted = names.length;
    }
  } catch (e) {
    orphanError = e instanceof Error ? e.message : String(e);
  }

  return NextResponse.json({
    ok: true,
    ranAt: new Date().toISOString(),
    orphans: { found: orphansFound, deleted: orphansDeleted, error: orphanError },
  });
}
