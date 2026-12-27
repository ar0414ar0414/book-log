import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/lib/db";
import { books, bookListColumns } from "@/db/schema";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { Plus } from "lucide-react";
import { STATUS_LABELS, cn } from "@/lib/utils";
import BooksShelf from "@/components/books/BooksShelf";
import { VIEW_MODE_COOKIE, isViewMode } from "@/lib/view-mode";
import { DEFAULT_SORT, SORT_COOKIE, isSortKey, orderByFor } from "@/lib/book-sort";

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  // 表示モードは localStorage ではなく Cookie に持つ。サーバー側で読めるので
  // グリッドで描いてからリストに切り替わるチラつきが起きない。
  const cookieStore = await cookies();
  const savedViewMode = cookieStore.get(VIEW_MODE_COOKIE)?.value;
  const viewMode = isViewMode(savedViewMode) ? savedViewMode : "grid";
  const savedSort = cookieStore.get(SORT_COOKIE)?.value;
  const sortKey = isSortKey(savedSort) ? savedSort : DEFAULT_SORT;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  // 一覧に不要な長文カラム（description / memo / AI 生成テキスト等）は取得しない
  const allBooks = await db
    .select(bookListColumns)
    .from(books)
    .where(eq(books.userId, user.id))
    .orderBy(...orderByFor(sortKey));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">本棚</h1>
        <Link
          href="/books/new"
          className="flex items-center gap-1.5 bg-indigo-600 dark:bg-indigo-500 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-indigo-700 dark:hover:bg-indigo-600 transition-colors"
        >
          <Plus className="w-4 h-4" />
          追加
        </Link>
      </div>

      {/* ステータスフィルタ */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {([undefined, "want", "reading", "done"] as const).map((s) => (
          <Link
            key={s ?? "all"}
            href={s ? `/books?status=${s}` : "/books"}
            className={cn(
              "flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-medium border transition-colors",
              (!status && !s) || status === s
                ? "bg-indigo-600 dark:bg-indigo-500 text-white border-indigo-600 dark:border-indigo-500"
                : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-600 hover:border-indigo-300 dark:hover:border-indigo-600"
            )}
          >
            {s ? STATUS_LABELS[s] : "すべて"}
            <span className="ml-1.5 text-xs opacity-70">
              {s
                ? allBooks.filter((b) => b.status === s).length
                : allBooks.length}
            </span>
          </Link>
        ))}
      </div>

      <BooksShelf
        books={allBooks as import("@/types").BookListItem[]}
        statusFilter={status}
        initialViewMode={viewMode}
        initialSortKey={sortKey}
      />
    </div>
  );
}
