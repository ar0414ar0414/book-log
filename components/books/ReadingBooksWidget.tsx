"use client";

import { useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { useDialog } from "@/hooks/useDialog";
import Link from "next/link";
import Image from "next/image";
import { BookOpen, Pencil, Check, X, Quote, Loader2 } from "lucide-react";
import AutoResizeTextarea from "@/components/ui/AutoResizeTextarea";

type ReadingBook = {
  id: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  currentPage: number | null;
  pageCount: number | null;
};

function ReadingBookCard({ book }: { book: ReadingBook }) {
  const toast = useToast();
  const [currentPage, setCurrentPage] = useState(book.currentPage ?? 0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const sheetRef = useDialog<HTMLDivElement>(sheetOpen, () => setSheetOpen(false));
  const [saving, setSaving] = useState(false);

  const percent = book.pageCount
    ? Math.min(Math.round((currentPage / book.pageCount) * 100), 100)
    : null;

  async function savePage(newPage: number) {
    const clamped = book.pageCount ? Math.min(newPage, book.pageCount) : newPage;
    const prev = currentPage;
    setCurrentPage(clamped);
    setSaving(true);
    try {
      const res = await fetch(`/api/books/${book.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPage: clamped }),
      });
      // 通信は通ったがサーバーが拒否した場合も戻す
      if (!res.ok) {
        setCurrentPage(prev);
        toast.error("ページ数を保存できませんでした。");
      }
    } catch {
      setCurrentPage(prev);
      toast.error("ページ数を保存できませんでした。通信状況を確認してください。");
    } finally {
      setSaving(false);
    }
  }

  function handleAdd(n: number) {
    savePage(currentPage + n);
  }

  function handleDirectSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const val = parseInt(draft);
    if (!isNaN(val) && val > 0) {
      savePage(val);
      setDraft("");
      setSheetOpen(false);
    }
  }

  // 読書中に思いついた一文をその場で残せるようにする。
  // これまでは「本を開く → 引用タブ → ＋」と辿る必要があった
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteText, setQuoteText] = useState("");
  const [quotePage, setQuotePage] = useState("");
  const [quoteSaving, setQuoteSaving] = useState(false);
  const quoteSheetRef = useDialog<HTMLDivElement>(quoteOpen, () => setQuoteOpen(false));

  function openQuoteSheet(e: React.MouseEvent) {
    e.preventDefault();
    setQuoteText("");
    // いま読んでいるページを初期値にしておく
    setQuotePage(currentPage > 0 ? String(currentPage) : "");
    setQuoteOpen(true);
  }

  async function saveQuote(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = quoteText.trim();
    if (!text || quoteSaving) return;

    setQuoteSaving(true);
    try {
      const page = parseInt(quotePage, 10);
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId: book.id,
          text,
          pageNumber: Number.isFinite(page) && page > 0 ? page : null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        toast.error(data?.message ?? "引用を保存できませんでした。");
        return;
      }
      // この画面には引用が出ないので、保存できたことを明示する
      setQuoteOpen(false);
      toast.success("引用を保存しました");
    } catch {
      toast.error("引用を保存できませんでした。通信状況を確認してください。");
    } finally {
      setQuoteSaving(false);
    }
  }

  function openSheet(e: React.MouseEvent) {
    e.preventDefault();
    setDraft("");
    setSheetOpen(true);
  }

  return (
    <>
      <div className="bg-gradient-to-r from-indigo-50 dark:from-indigo-950/50 to-white dark:to-slate-800 rounded-xl border border-indigo-100 dark:border-indigo-800 hover:border-indigo-300 dark:hover:border-indigo-600 transition-all overflow-hidden">
        {/* タップで詳細へ */}
        <Link href={`/books/${book.id}`} className="flex items-center gap-4 p-3 pb-2">
          <div className="relative w-12 h-17 flex-shrink-0 rounded-lg overflow-hidden shadow-sm">
            {book.coverUrl ? (
              <Image src={book.coverUrl} alt={book.title} fill sizes="48px" className="object-cover" />
            ) : (
              <div className="w-full h-full bg-indigo-100 dark:bg-indigo-900 flex items-center justify-center">
                <BookOpen className="w-5 h-5 text-indigo-300 dark:text-indigo-500" />
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{book.title}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400 truncate mt-0.5">{book.author ?? "著者不明"}</p>
            {book.pageCount ? (
              <div className="flex items-center gap-2 mt-1.5">
                <div className="flex-1 bg-slate-200 dark:bg-slate-700 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 rounded-full transition-all duration-500"
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums flex-shrink-0">
                  {percent}%
                </span>
              </div>
            ) : null}
          </div>
          <div className="flex-shrink-0 w-1.5 self-stretch rounded-full bg-indigo-400 dark:bg-indigo-500" />
        </Link>

        {/* ページ更新ボタン */}
        <div className="px-3 pb-2.5 flex items-center justify-between">
          <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
            p.{currentPage}{book.pageCount ? ` / ${book.pageCount}` : ""}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={openQuoteSheet}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg active:scale-95 transition-all"
            >
              <Quote className="w-3 h-3" />
              引用を追加
            </button>
            <button
              onClick={openSheet}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/50 border border-indigo-100 dark:border-indigo-800 rounded-lg active:scale-95 transition-all disabled:opacity-50"
            >
              <Pencil className="w-3 h-3" />
              ページ更新
            </button>
          </div>
        </div>
      </div>

      {/* 引用を追加するシート */}
      {quoteOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
            onClick={() => setQuoteOpen(false)}
          />
          <div
            ref={quoteSheetRef}
            role="dialog"
            aria-modal="true"
            aria-label={`${book.title} に引用を追加`}
            tabIndex={-1}
            className="fixed bottom-0 left-0 right-0 z-50 bg-white dark:bg-slate-800 rounded-t-2xl shadow-2xl max-w-lg mx-auto outline-none"
          >
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-600" />
            </div>

            <div className="flex items-start justify-between px-5 pt-2 pb-3">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[240px]">
                  {book.title}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">引用を追加</p>
              </div>
              <button
                onClick={() => setQuoteOpen(false)}
                aria-label="閉じる"
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors text-slate-400 dark:text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={saveQuote} className="px-5 pb-6 space-y-3">
              <AutoResizeTextarea
                aria-label="引用する本文"
                value={quoteText}
                onChange={(e) => setQuoteText(e.target.value)}
                rows={4}
                autoFocus
                placeholder="心に残った一文を入力..."
                className="w-full border border-slate-200 dark:border-slate-600 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-indigo-400 dark:focus:border-indigo-500 bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
              <input
                type="number"
                min={1}
                max={book.pageCount ?? undefined}
                aria-label="ページ番号"
                value={quotePage}
                onChange={(e) => setQuotePage(e.target.value)}
                placeholder="ページ番号"
                className="w-full border border-slate-200 dark:border-slate-600 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-indigo-400 dark:focus:border-indigo-500 bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={!quoteText.trim() || quoteSaving}
                className="w-full flex items-center justify-center gap-2 bg-indigo-600 dark:bg-indigo-500 text-white py-3 rounded-xl font-medium hover:bg-indigo-700 dark:hover:bg-indigo-600 transition-colors disabled:opacity-50"
              >
                {quoteSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {quoteSaving ? "保存中..." : "保存"}
              </button>
            </form>
          </div>
        </>
      )}

      {/* ボトムシート */}
      {sheetOpen && (
        <>
          {/* 背景オーバーレイ */}
          <div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
            onClick={() => setSheetOpen(false)}
          />

          {/* シート本体 */}
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label={`${book.title} の読書ページを更新`}
            tabIndex={-1}
            className="fixed bottom-0 left-0 right-0 z-50 bg-white dark:bg-slate-800 rounded-t-2xl shadow-2xl max-w-lg mx-auto outline-none"
          >
            {/* ドラッグハンドル */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-600" />
            </div>

            {/* ヘッダー */}
            <div className="flex items-start justify-between px-5 pt-2 pb-4">
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[240px]">
                  {book.title}
                </p>
                <p className="text-sm text-indigo-600 dark:text-indigo-400 font-mono mt-0.5">
                  p.{currentPage}{book.pageCount ? ` / ${book.pageCount}` : ""}
                  {book.pageCount && (
                    <span className="text-slate-400 dark:text-slate-500 font-sans ml-2">
                      ({percent}%)
                    </span>
                  )}
                </p>
              </div>
              <button
                aria-label="閉じる"
                onClick={() => setSheetOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* クイック追加ボタン（2×2） */}
            <div className="grid grid-cols-2 gap-3 px-5 pb-4">
              {([10, 25, 50, 100] as const).map((n) => (
                <button
                  key={n}
                  onClick={() => handleAdd(n)}
                  disabled={saving}
                  className="py-4 rounded-2xl bg-indigo-50 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 text-xl font-bold border border-indigo-100 dark:border-indigo-800 active:scale-95 active:bg-indigo-100 dark:active:bg-indigo-900 transition-all disabled:opacity-50"
                >
                  +{n}
                </button>
              ))}
            </div>

            {/* 直接入力 */}
            <div className="px-5 pb-4">
              <form onSubmit={handleDirectSubmit} className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={book.pageCount ?? undefined}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  aria-label="現在のページ数"
                  placeholder={book.pageCount ? `ページ数を入力（1〜${book.pageCount}）` : "ページ数を入力"}
                  className="flex-1 border border-slate-200 dark:border-slate-600 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-indigo-400 dark:focus:border-indigo-500 bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={!draft || saving}
                  className="px-4 py-3 bg-indigo-600 dark:bg-indigo-500 text-white rounded-xl font-medium hover:bg-indigo-700 dark:hover:bg-indigo-600 disabled:opacity-40 transition-colors flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  確定
                </button>
              </form>
            </div>

            <div className="pb-safe-bottom" />
          </div>
        </>
      )}
    </>
  );
}

export default function ReadingBooksWidget({ books }: { books: ReadingBook[] }) {
  if (books.length === 0) return null;
  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          今読んでいる本
        </h2>
        <span className="text-xs text-slate-400 dark:text-slate-500">{books.length}冊</span>
      </div>
      <div className="space-y-2">
        {books.map((book) => (
          <ReadingBookCard key={book.id} book={book} />
        ))}
      </div>
    </section>
  );
}
