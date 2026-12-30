import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/lib/db";
import { books } from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { randomUUID } from "crypto";
import { bookCreateSchema, parseJsonBody } from "@/lib/validation";
import { ensureUserRow } from "@/lib/ensure-user";
import { isbnForStorage } from "@/lib/isbn";
import { fetchNdlByIsbn } from "@/lib/ndl/search";
import { isEnglishGenre } from "@/lib/utils";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const result = await db.select().from(books).where(eq(books.userId, user.id)).orderBy(desc(books.updatedAt));
  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await ensureUserRow(user);

  const { data: body, error } = await parseJsonBody(request, bookCreateSchema);
  if (error) return error;

  // ISBN-10 と ISBN-13 が混在するので ISBN-13 に揃えてから扱う
  const isbn = isbnForStorage(body.isbn);

  if (isbn) {
    const [existing] = await db
      .select({ id: books.id, title: books.title })
      .from(books)
      .where(and(eq(books.userId, user.id), eq(books.isbn, isbn)))
      .limit(1);
    if (existing) return duplicateResponse(user.id, isbn);
  }

  // Google Books のジャンルは英語か空。フォームから来る値はほぼこれなので、
  // ISBN があれば国立国会図書館サーチ（キー不要・無料）を必ず引いて、
  // 日本語の件名があればそちらを採る。失敗しても登録は続ける。
  let genre = body.genre || null;
  let pageCount = body.pageCount ?? null;
  let publisher = body.publisher || null;
  let ndc: string | null = null;
  if (isbn) {
    const ndl = await fetchNdlByIsbn(isbn);
    if (ndl) {
      if (ndl.subject && (!genre || isEnglishGenre(genre))) genre = ndl.subject;
      pageCount = pageCount ?? ndl.pageCount;
      publisher = publisher || ndl.publisher;
      ndc = ndl.ndc;
    }
  }

  const id = randomUUID();

  let book;
  try {
    [book] = await db.insert(books).values({
      id,
      userId: user.id,
      title: body.title,
      author: body.author || null,
      isbn,
      coverUrl: body.coverUrl || null,
      publisher,
      publishedDate: body.publishedDate || null,
      genre,
      ndc,
      description: body.description || null,
      status: body.status,
      rating: body.rating || null,
      memo: body.memo || null,
      pageCount,
      startedAt: body.startedAt ? new Date(body.startedAt) : null,
      finishedAt: body.finishedAt ? new Date(body.finishedAt) : null,
    }).returning();
  } catch (e) {
    // 事前チェックと挿入の間に同じ本が入ることがあるため、
    // DB の一意インデックス違反もここで受け止める
    if (!isUniqueViolation(e)) throw e;
    return duplicateResponse(user.id, isbn);
  }

  if (!book) return NextResponse.json({ error: "Insert failed" }, { status: 500 });
  return NextResponse.json(book);
}

/** Postgres の一意制約違反 */
function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "23505";
}

async function duplicateResponse(userId: string, isbn: string | null) {
  const [existing] = isbn
    ? await db
        .select({ id: books.id, title: books.title })
        .from(books)
        .where(and(eq(books.userId, userId), eq(books.isbn, isbn)))
        .limit(1)
    : [];
  return NextResponse.json(
    {
      error: "duplicate_book",
      message: existing ? `「${existing.title}」はすでに登録されています。` : "この本はすでに登録されています。",
      bookId: existing?.id ?? null,
    },
    { status: 409 }
  );
}
