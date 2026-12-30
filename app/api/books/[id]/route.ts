import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/lib/db";
import { books } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { bookUpdateSchema, definedOnly, parseJsonBody, uuidSchema } from "@/lib/validation";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success)
    return NextResponse.json({ error: "Not found" }, { status: 404 });

  // body をそのまま set() に展開すると userId や id まで書き換えられるため、
  // スキーマで許可したカラムだけを取り出す
  const { data, error } = await parseJsonBody(request, bookUpdateSchema);
  if (error) return error;

  const patch = definedOnly({
    ...data,
    startedAt: data.startedAt === undefined ? undefined : data.startedAt ? new Date(data.startedAt) : null,
    finishedAt: data.finishedAt === undefined ? undefined : data.finishedAt ? new Date(data.finishedAt) : null,
  });
  if (Object.keys(patch).length === 0)
    return NextResponse.json({ error: "No valid fields" }, { status: 400 });

  // ステータスを進めたときに日付が空なら、その日を入れておく。
  // これが無いと統計が updatedAt に頼ることになり、メモを直しただけで
  // 「読み終えた月」が動いてしまう。
  // 明示的に日付が送られてきた場合はそちらを優先する。
  if (patch.status === "reading" || patch.status === "done") {
    const [current] = await db
      .select({ startedAt: books.startedAt, finishedAt: books.finishedAt })
      .from(books)
      .where(and(eq(books.id, id), eq(books.userId, user.id)));

    const now = new Date();
    if (patch.startedAt === undefined && !current?.startedAt) patch.startedAt = now;
    if (patch.status === "done" && patch.finishedAt === undefined && !current?.finishedAt) {
      patch.finishedAt = now;
    }
  }

  // 手でジャンルを直したなら、それが正。NDL が付けた NDC を残すと
  // 統計の内訳だけ古い分類のままになるので捨てる。
  const clearNdc = patch.genre !== undefined ? { ndc: null } : {};

  const [book] = await db.update(books)
    .set({ ...patch, ...clearNdc, updatedAt: new Date() })
    .where(and(eq(books.id, id), eq(books.userId, user.id)))
    .returning();

  if (!book) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(book);
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success)
    return NextResponse.json({ error: "Not found" }, { status: 404 });

  await db.delete(books).where(and(eq(books.id, id), eq(books.userId, user.id)));
  return NextResponse.json({ ok: true });
}
