"use client";

import { useState, useRef } from "react";
import { BookOpen, Star, Quote, Image as ImageIcon, Bot, Trash2, ArrowLeft, Sparkles, Copy, Check, Loader2, ChevronDown, ChevronUp, AlertCircle, Brain, Lightbulb, X } from "lucide-react";
import { useAiProvider } from "@/hooks/useAiProvider";
import { useDialog } from "@/hooks/useDialog";
import { useToast } from "@/components/ui/Toast";
import Link from "next/link";
import dynamic from "next/dynamic";
import Image from "next/image";
import { cn, STATUS_COLORS, formatDate, localizeGenre } from "@/lib/utils";
import type { BookStatus } from "@/types";
import QuotesTab from "@/components/quotes/QuotesTab";

// 写真タブと AI タブは開くまで使わない。既定は引用タブなので、
// ここを静的に読み込むと画像圧縮ライブラリなどを常に抱えることになる。
// （バーコード読取が BookForm で既にこの形になっている）
const PhotosTab = dynamic(() => import("@/components/photos/PhotosTab"), {
  ssr: false,
  loading: () => <TabLoading />,
});
const AiChatTab = dynamic(() => import("@/components/ai/AiChatTab"), {
  ssr: false,
  loading: () => <TabLoading />,
});

function TabLoading() {
  return (
    <div className="py-12 flex justify-center" role="status" aria-label="読み込み中">
      <Loader2 className="w-5 h-5 text-slate-300 dark:text-slate-600 animate-spin" />
    </div>
  );
}
import { useRouter } from "next/navigation";
import AutoResizeTextarea from "@/components/ui/AutoResizeTextarea";

type Tab = "quotes" | "photos" | "ai";

interface Props {
  book: {
    id: string; title: string; author: string | null; coverUrl: string | null;
    genre: string | null; status: string; rating: number | null; memo: string | null;
    preMemo: string | null; postMemo: string | null; aiRecord: string | null; aiSummary: string | null;
    currentPage: number | null;
    startedAt: Date | null; finishedAt: Date | null; updatedAt: Date; publisher: string | null;
    publishedDate: string | null; description: string | null; pageCount: number | null;
  };
  initialQuotes: {
    id: string; text: string; pageNumber: number | null; chapter: string | null;
    memo: string | null; isFavorite: boolean; createdAt: Date;
    tags: { id: string; name: string; color: string }[];
  }[];
  initialPhotos: {
    id: string; url: string; caption: string | null; extractedText: string | null; createdAt: Date;
  }[];
  initialChat: { id: string; role: string; content: string; createdAt: Date }[];
  initialTags: { id: string; name: string; color: string }[];
  prevId: string | null;
  nextId: string | null;
}

const tabs: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: "quotes", label: "引用", icon: Quote },
  { id: "photos", label: "写真", icon: ImageIcon },
  { id: "ai", label: "AI", icon: Bot },
];

const STATUS_OPTIONS: { value: BookStatus; label: string }[] = [
  { value: "want", label: "積読" },
  { value: "reading", label: "読中" },
  { value: "done", label: "読了" },
];

function parseRecord(text: string): { heading: string; body: string }[] {
  const sections: { heading: string; body: string }[] = [];
  const lines = text.split("\n");
  let current: { heading: string; body: string } | null = null;
  for (const line of lines) {
    if (line.startsWith("## ")) {
      if (current) sections.push(current);
      current = { heading: line.replace("## ", "").trim(), body: "" };
    } else if (current) {
      current.body += (current.body ? "\n" : "") + line;
    }
  }
  if (current) sections.push(current);
  return sections.length > 0 ? sections : [{ heading: "", body: text }];
}

export default function BookDetail({ book, initialQuotes, initialPhotos, initialChat, initialTags, prevId, nextId }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>("quotes");
  const [ocrDraft, setOcrDraft] = useState<string | null>(null);

  function handleOcrToQuote(text: string) {
    setOcrDraft(text);
    setActiveTab("quotes");
  }
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteDialogRef = useDialog<HTMLDivElement>(confirmDelete, () => setConfirmDelete(false));

  // 本を消すと紐づくものも連鎖して消える（DB 側が ON DELETE CASCADE）
  const deletedCounts = [
    initialQuotes.length > 0 ? `引用${initialQuotes.length}件` : null,
    initialPhotos.length > 0 ? `写真${initialPhotos.length}枚` : null,
    initialChat.length > 0 ? `AIとの会話${initialChat.length}件` : null,
  ].filter((v): v is string => v !== null);
  const [status, setStatus] = useState<BookStatus>(book.status as BookStatus);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [rating, setRating] = useState<number>(book.rating ?? 0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [memo, setMemo] = useState<string>(book.memo ?? "");
  const [editingMemo, setEditingMemo] = useState(false);
  const [memoDraft, setMemoDraft] = useState("");
  const [memoSaving, setMemoSaving] = useState(false);
  const [aiRecord, setAiRecord] = useState<string | null>(book.aiRecord ?? null);
  const [aiRecordLoading, setAiRecordLoading] = useState(false);
  const [aiRecordOpen, setAiRecordOpen] = useState(false);
  const [aiRecordError, setAiRecordError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [preMemo, setPreMemo] = useState(book.preMemo ?? "");
  const [postMemo, setPostMemo] = useState(book.postMemo ?? "");
  const [editingPreMemo, setEditingPreMemo] = useState(false);
  const [editingPostMemo, setEditingPostMemo] = useState(false);
  const [preDraft, setPreDraft] = useState("");
  const [postDraft, setPostDraft] = useState("");
  const [reflectionSaving, setReflectionSaving] = useState(false);
  const [showPostPopup, setShowPostPopup] = useState(false);
  const [pageCount, setPageCount] = useState<number | null>(book.pageCount ?? null);
  const [editingPageCount, setEditingPageCount] = useState(false);
  const [pageCountDraft, setPageCountDraft] = useState("");
  const [genre, setGenre] = useState<string | null>(book.genre ?? null);
  const [editingGenre, setEditingGenre] = useState(false);
  const [genreDraft, setGenreDraft] = useState("");
  const [title, setTitle] = useState(book.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [author, setAuthor] = useState<string | null>(book.author ?? null);
  const [editingAuthor, setEditingAuthor] = useState(false);
  const [authorDraft, setAuthorDraft] = useState("");
  const [coverUrl, setCoverUrl] = useState<string | null>(book.coverUrl ?? null);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [coverCandidates, setCoverCandidates] = useState<string[]>([]);
  const [coverSearching, setCoverSearching] = useState(false);
  const coverDialogRef = useDialog<HTMLDivElement>(coverPickerOpen, () => setCoverPickerOpen(false));
  const [currentPage, setCurrentPage] = useState<number | null>(book.currentPage ?? null);
  const [editingCurrentPage, setEditingCurrentPage] = useState(false);
  const [currentPageDraft, setCurrentPageDraft] = useState("");
  const { provider } = useAiProvider();
  const toast = useToast();

  /**
   * 本の更新。画面は先に変えておき、失敗したら元に戻して知らせる。
   * これまでは結果を見ておらず、保存できていなくても成功したように見えていた。
   */
  async function patchBook(patch: Record<string, unknown>, rollback: () => void) {
    try {
      const res = await fetch(`/api/books/${book.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) return true;
      const data = await res.json().catch(() => null);
      rollback();
      toast.error(data?.message ?? "保存できませんでした。もう一度お試しください。");
    } catch {
      rollback();
      toast.error("保存できませんでした。通信状況を確認してください。");
    }
    return false;
  }
  const postPopupRef = useDialog<HTMLDivElement>(showPostPopup, () => setShowPostPopup(false));
  const router = useRouter();
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const cardTouchStartX = useRef<number | null>(null);
  const [cardOffset, setCardOffset] = useState(0);

  // スワイプ判定の共通ルール
  const SWIPE_MIN_PX = 60;          // これ未満はタップ扱い
  const CARD_SWIPE_MIN_PX = 70;
  const HORIZONTAL_RATIO = 1.5;     // 横が縦よりこの倍率以上なら横スワイプ

  /** モーダルの中での操作は、背後のタブや本の切り替えに使わない */
  function insideDialog(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest('[role="dialog"]') !== null;
  }

  /** ピンチ（2本指）はスワイプとして扱わない。写真の拡大操作を奪ってしまうため */
  function isMultiTouch(e: React.TouchEvent): boolean {
    return e.touches.length > 1;
  }

  function handleCardTouchStart(e: React.TouchEvent) {
    if (isMultiTouch(e) || insideDialog(e.target)) {
      cardTouchStartX.current = null;
      setCardOffset(0);
      return;
    }
    cardTouchStartX.current = e.touches[0].clientX;
  }

  function handleCardTouchMove(e: React.TouchEvent) {
    // 途中で指が増えたら（ピンチに変わったら）取り消す
    if (isMultiTouch(e)) {
      cardTouchStartX.current = null;
      setCardOffset(0);
      return;
    }
    if (cardTouchStartX.current === null) return;
    const diff = e.touches[0].clientX - cardTouchStartX.current;
    if (Math.abs(diff) > 10) setCardOffset(Math.sign(diff) * Math.min(Math.abs(diff) * 0.3, 40));
  }

  function handleCardTouchEnd(e: React.TouchEvent) {
    const start = cardTouchStartX.current;
    cardTouchStartX.current = null;
    setCardOffset(0);
    if (start === null) return;
    if (e.touches.length > 0) return; // まだ指が残っている
    const diff = e.changedTouches[0].clientX - start;
    if (Math.abs(diff) < CARD_SWIPE_MIN_PX) return;
    if (diff < 0 && nextId) router.push(`/books/${nextId}`);
    if (diff > 0 && prevId) router.push(`/books/${prevId}`);
  }

  function handleTouchStart(e: React.TouchEvent) {
    if (isMultiTouch(e) || insideDialog(e.target)) {
      touchStartX.current = null;
      touchStartY.current = null;
      return;
    }
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (isMultiTouch(e)) {
      touchStartX.current = null;
      touchStartY.current = null;
    }
  }

  function handleTouchEnd(e: React.TouchEvent) {
    const startX = touchStartX.current;
    const startY = touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;
    if (startX === null || startY === null) return;
    if (e.touches.length > 0) return; // ピンチの途中

    const dx = startX - e.changedTouches[0].clientX;
    const dy = Math.abs(e.changedTouches[0].clientY - startY);
    if (Math.abs(dx) < SWIPE_MIN_PX) return;
    // 縦方向が優勢ならスクロール操作とみなす
    if (Math.abs(dx) < dy * HORIZONTAL_RATIO) return;

    const order: Tab[] = ["quotes", "photos", "ai"];
    const idx = order.indexOf(activeTab);
    if (dx > 0 && idx < order.length - 1) setActiveTab(order[idx + 1]);
    if (dx < 0 && idx > 0) setActiveTab(order[idx - 1]);
  }

  async function saveCurrentPage() {
    const val = currentPageDraft.trim() ? Math.min(parseInt(currentPageDraft), pageCount ?? Infinity) : null;
    const prev = currentPage;
    setCurrentPage(val);
    setEditingCurrentPage(false);
    await patchBook({ currentPage: val }, () => setCurrentPage(prev));
  }

  async function savePageCount() {
    const val = pageCountDraft.trim() ? parseInt(pageCountDraft) : null;
    const prev = pageCount;
    setPageCount(val);
    setEditingPageCount(false);
    await patchBook({ pageCount: val }, () => setPageCount(prev));
  }

  async function saveTitle() {
    const val = titleDraft.trim();
    // タイトルは必須。空のまま Enter を押しても閉じず、入力を促す
    if (!val) return;
    const prev = title;
    setTitle(val);
    setEditingTitle(false);
    await patchBook({ title: val }, () => { setTitle(prev); setEditingTitle(true); });
  }

  async function saveAuthor() {
    const val = authorDraft.trim() || null;
    const prev = author;
    setAuthor(val);
    setEditingAuthor(false);
    await patchBook({ author: val }, () => setAuthor(prev));
  }

  /**
   * 表紙は URL を手で入れさせない。next.config.ts が books.google.com しか
   * 許可しておらず、他所の URL を入れると next/image が表示に失敗するため、
   * Google Books の検索結果から選ばせる。
   */
  async function openCoverPicker() {
    setCoverPickerOpen(true);
    setCoverSearching(true);
    setCoverCandidates([]);
    try {
      const q = [title, author].filter(Boolean).join(" ");
      const res = await fetch(`/api/books/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error(String(res.status));
      const data: { coverUrl: string }[] = await res.json();
      setCoverCandidates([...new Set(data.map((d) => d.coverUrl).filter(Boolean))]);
    } catch {
      toast.error("表紙を探せませんでした。通信状況を確認してください。");
    } finally {
      setCoverSearching(false);
    }
  }

  async function chooseCover(url: string | null) {
    const prev = coverUrl;
    setCoverUrl(url);
    setCoverPickerOpen(false);
    await patchBook({ coverUrl: url }, () => setCoverUrl(prev));
  }

  async function saveGenre() {
    const val = genreDraft.trim() || null;
    const prev = genre;
    setGenre(val);
    setEditingGenre(false);
    await patchBook({ genre: val }, () => setGenre(prev));
  }

  async function handleRatingChange(newRating: number) {
    const next = newRating === rating ? 0 : newRating;
    const prev = rating;
    setRating(next);
    await patchBook({ rating: next || null }, () => setRating(prev));
  }

  function openMemoEdit() {
    setMemoDraft(memo);
    setEditingMemo(true);
  }

  async function saveMemo() {
    setMemoSaving(true);
    const prev = memo;
    setMemo(memoDraft.trim());
    setEditingMemo(false);
    await patchBook({ memo: memoDraft.trim() || null }, () => {
      setMemo(prev);
      setEditingMemo(true);
    });
    setMemoSaving(false);
  }

  async function handleStatusChange(newStatus: BookStatus) {
    if (newStatus === status || updatingStatus) return;
    setUpdatingStatus(true);
    const prev = status;
    setStatus(newStatus);
    const ok = await patchBook({ status: newStatus }, () => setStatus(prev));
    setUpdatingStatus(false);
    if (!ok) return;
    if (newStatus === "done" && !postMemo) {
      setPostDraft("");
      setShowPostPopup(true);
    }
  }

  async function saveReflection(field: "preMemo" | "postMemo", value: string) {
    setReflectionSaving(true);
    const prevPre = preMemo;
    const prevPost = postMemo;
    if (field === "preMemo") { setPreMemo(value.trim()); setEditingPreMemo(false); }
    else { setPostMemo(value.trim()); setEditingPostMemo(false); setShowPostPopup(false); }

    await patchBook({ [field]: value.trim() || null }, () => {
      // 書いた内容を失わないよう、編集状態に戻す
      if (field === "preMemo") { setPreMemo(prevPre); setEditingPreMemo(true); }
      else { setPostMemo(prevPost); setEditingPostMemo(true); }
    });
    setReflectionSaving(false);
  }

  async function generateAiRecord() {
    setAiRecordLoading(true);
    setAiRecordOpen(true);
    setAiRecordError(null);
    try {
      const res = await fetch("/api/ai/reading-record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId: book.id, provider }),
      });
      const data = await res.json();
      if (!res.ok) { setAiRecordError(data.message ?? "エラーが発生しました"); return; }
      setAiRecord(data.record);
    } finally {
      setAiRecordLoading(false);
    }
  }

  async function copyRecord() {
    if (!aiRecord) return;
    await navigator.clipboard.writeText(aiRecord);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/books/${book.id}`, { method: "DELETE" });
      if (!res.ok) {
        // 以前は結果を見ずに一覧へ戻していたため、失敗しても消えたように見えた
        setDeleteError("削除できませんでした。通信状況を確認してもう一度お試しください。");
        return;
      }
      router.push("/books");
    } catch {
      setDeleteError("削除できませんでした。通信状況を確認してもう一度お試しください。");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/books" className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg transition-colors active:scale-90 active:opacity-60">
          <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
        </Link>
        <button aria-label="この本を削除" onClick={() => setConfirmDelete(true)} disabled={deleting} className="p-2 hover:bg-red-50 dark:hover:bg-red-950/50 text-red-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* book info card */}
      <div
        className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 p-4 flex gap-4 transition-transform duration-75 select-none"
        style={{ transform: `translateX(${cardOffset}px)` }}
        onTouchStart={handleCardTouchStart}
        onTouchMove={handleCardTouchMove}
        onTouchEnd={handleCardTouchEnd}
      >
        <button
          onClick={openCoverPicker}
          aria-label={coverUrl ? "表紙を変更" : "表紙を設定"}
          className="flex-shrink-0 rounded-lg"
        >
          {coverUrl ? (
            <Image src={coverUrl} alt={title} width={80} height={112} className="w-20 h-28 object-cover rounded-lg shadow" />
          ) : (
            <div className="w-20 h-28 bg-indigo-50 dark:bg-indigo-950 rounded-lg flex flex-col items-center justify-center gap-1">
              <BookOpen className="w-7 h-7 text-indigo-200 dark:text-indigo-700" />
              <span className="text-[10px] text-indigo-400 dark:text-indigo-500">表紙を設定</span>
            </div>
          )}
        </button>
        <div className="flex-1 min-w-0 space-y-2">
          <div>
            {editingTitle ? (
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") saveTitle(); if (e.key === "Escape") setEditingTitle(false); }}
                // 空のまま外をタップしたら編集欄に閉じ込めず、元の題に戻す
                onBlur={() => (titleDraft.trim() ? saveTitle() : setEditingTitle(false))}
                aria-label="タイトル"
                className="w-full border border-indigo-300 dark:border-indigo-600 rounded-lg px-2 py-0.5 font-semibold text-base bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none"
              />
            ) : (
              <button
                onClick={() => { setTitleDraft(title); setEditingTitle(true); }}
                aria-label={`タイトル ${title} を変更`}
                className="font-semibold text-slate-900 dark:text-slate-100 text-base leading-tight text-left hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              >
                {title}
              </button>
            )}
            {editingAuthor ? (
              <input
                type="text"
                autoFocus
                value={authorDraft}
                onChange={(e) => setAuthorDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") saveAuthor(); if (e.key === "Escape") setEditingAuthor(false); }}
                onBlur={saveAuthor}
                aria-label="著者"
                placeholder="著者"
                className="mt-0.5 w-full border border-indigo-300 dark:border-indigo-600 rounded-lg px-2 py-0.5 text-sm bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none"
              />
            ) : (
              <button
                onClick={() => { setAuthorDraft(author ?? ""); setEditingAuthor(true); }}
                aria-label={author ? `著者 ${author} を変更` : "著者を追加"}
                className="block text-sm text-slate-500 dark:text-slate-400 text-left hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              >
                {author ?? "著者不明"}
              </button>
            )}
            {book.publisher && <p className="text-xs text-slate-400 dark:text-slate-500">{book.publisher}{book.publishedDate && ` · ${book.publishedDate}`}</p>}
            {editingPageCount ? (
              <div className="flex items-center gap-1 mt-0.5">
                <input
                  type="number"
                  min={1}
                  autoFocus
                  value={pageCountDraft}
                  onChange={(e) => setPageCountDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") savePageCount(); if (e.key === "Escape") setEditingPageCount(false); }}
                  aria-label="本の総ページ数"
                  placeholder="ページ数"
                  className="w-24 border border-indigo-300 dark:border-indigo-600 rounded-lg px-2 py-0.5 text-xs focus:outline-none bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100"
                />
                <button onClick={savePageCount} className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300">保存</button>
                <button onClick={() => setEditingPageCount(false)} className="text-xs text-slate-400 dark:text-slate-500">×</button>
              </div>
            ) : (
              <button
                onClick={() => { setPageCountDraft(pageCount?.toString() ?? ""); setEditingPageCount(true); }}
                className="text-xs text-slate-400 dark:text-slate-500 hover:text-indigo-500 dark:hover:text-indigo-400 transition-colors mt-0.5 text-left"
              >
                {pageCount ? `${pageCount}ページ` : "+ ページ数を追加"}
              </button>
            )}
          </div>
          {editingGenre ? (
            <div className="flex items-center gap-1">
              <input
                type="text"
                autoFocus
                value={genreDraft}
                onChange={(e) => setGenreDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") saveGenre(); if (e.key === "Escape") setEditingGenre(false); }}
                aria-label="ジャンル"
                placeholder="ジャンル"
                className="w-40 border border-indigo-300 dark:border-indigo-600 rounded-lg px-2 py-0.5 text-xs focus:outline-none bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100"
              />
              <button onClick={saveGenre} className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300">保存</button>
              <button onClick={() => setEditingGenre(false)} className="text-xs text-slate-400 dark:text-slate-500">×</button>
            </div>
          ) : (
            <button
              onClick={() => { setGenreDraft(genre ?? ""); setEditingGenre(true); }}
              className="w-fit"
              aria-label={genre ? `ジャンル ${localizeGenre(genre)} を変更` : "ジャンルを追加"}
            >
              {genre ? (
                <span className="text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors px-2 py-0.5 rounded-full">{localizeGenre(genre)}</span>
              ) : (
                <span className="text-xs text-slate-400 dark:text-slate-500 hover:text-indigo-500 dark:hover:text-indigo-400 transition-colors">+ ジャンルを追加</span>
              )}
            </button>
          )}
          <div className="flex gap-0.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <button
                key={i}
                onClick={() => handleRatingChange(i + 1)}
                onMouseEnter={() => setHoverRating(i + 1)}
                onMouseLeave={() => setHoverRating(0)}
                aria-label={`星${i + 1}つ`}
                aria-pressed={i < rating}
                className="p-0.5 transition-transform hover:scale-110"
              >
                <Star className={cn(
                  "w-4 h-4 transition-colors",
                  i < (hoverRating || rating) ? "fill-amber-400 text-amber-400" : "text-slate-200 dark:text-slate-700"
                )} />
              </button>
            ))}
          </div>
          <div className="text-xs text-slate-400 dark:text-slate-500 space-y-0.5">
            {book.startedAt && <p>開始: {formatDate(book.startedAt)}</p>}
            {book.finishedAt && <p>読了: {formatDate(book.finishedAt)}</p>}
          </div>
        </div>
      </div>

      {/* ステータス */}
      <div className="flex gap-2">
        {STATUS_OPTIONS.map(({ value, label }) => (
          <button
            key={value}
            onClick={() => handleStatusChange(value)}
            disabled={updatingStatus}
            className={cn(
              "flex-1 py-2.5 rounded-xl text-sm font-medium border transition-colors",
              status === value
                ? STATUS_COLORS[value] + " border-transparent"
                : "bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-600 hover:border-slate-300 dark:hover:border-slate-500"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 読書進捗 */}
      {status === "reading" && (
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 p-4 space-y-3">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">読書進捗</p>
          {pageCount ? (
            <>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-400">
                  <span>{currentPage ?? 0} / {pageCount} ページ</span>
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                    {Math.round(((currentPage ?? 0) / pageCount) * 100)}%
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-700 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(((currentPage ?? 0) / pageCount) * 100, 100)}%` }}
                  />
                </div>
                {currentPage && pageCount > currentPage && (
                  <p className="text-xs text-slate-400 dark:text-slate-500">あと {pageCount - currentPage} ページ</p>
                )}
              </div>
              {editingCurrentPage ? (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={pageCount}
                    autoFocus
                    value={currentPageDraft}
                    onChange={(e) => setCurrentPageDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") saveCurrentPage(); if (e.key === "Escape") setEditingCurrentPage(false); }}
                    aria-label="現在のページ"
                  placeholder="現在のページ"
                    className="flex-1 border border-indigo-300 dark:border-indigo-600 rounded-xl px-3 py-2 text-sm focus:outline-none bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <button onClick={saveCurrentPage} className="px-4 py-2 bg-indigo-600 dark:bg-indigo-500 text-white rounded-xl text-sm font-medium">保存</button>
                  <button onClick={() => setEditingCurrentPage(false)} className="text-slate-400 dark:text-slate-500 text-sm">×</button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  {([10, 25, 50] as const).map((n) => (
                    <button
                      key={n}
                      onClick={async () => {
                        const prev = currentPage;
                        const next = Math.min((currentPage ?? 0) + n, pageCount ?? Infinity);
                        setCurrentPage(next);
                        await patchBook({ currentPage: next }, () => setCurrentPage(prev));
                      }}
                      className="flex-1 py-2 text-sm font-medium bg-indigo-50 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-xl hover:bg-indigo-100 dark:hover:bg-indigo-900 active:scale-95 transition-all"
                    >
                      +{n}p
                    </button>
                  ))}
                  <button
                    onClick={() => { setCurrentPageDraft(currentPage?.toString() ?? ""); setEditingCurrentPage(true); }}
                    className="flex-1 py-2 border border-dashed border-indigo-200 dark:border-indigo-700 rounded-xl text-sm text-indigo-500 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors"
                  >
                    {currentPage ? "直接入力" : "入力"}
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-400 dark:text-slate-500">進捗を表示するにはページ数を先に設定してください</p>
          )}
        </div>
      )}

      {editingMemo ? (
        <div className="bg-amber-50 dark:bg-amber-950/30 rounded-xl p-4 border border-amber-200 dark:border-amber-800 space-y-2">
          <AutoResizeTextarea
            value={memoDraft}
            onChange={(e) => setMemoDraft(e.target.value)}
            rows={4}
            autoFocus
            aria-label="この本のメモ"
                  placeholder="感想・メモを自由に..."
            className="w-full bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-700 rounded-xl px-3 py-2.5 text-sm text-amber-900 dark:text-amber-200 focus:outline-none focus:border-amber-400 dark:focus:border-amber-600"
          />
          <div className="flex gap-2">
            <button onClick={() => setEditingMemo(false)} className="flex-1 py-2 rounded-xl border border-amber-200 dark:border-amber-700 text-amber-700 dark:text-amber-300 text-sm hover:bg-amber-100 dark:hover:bg-amber-900/30 transition-colors">キャンセル</button>
            <button onClick={saveMemo} disabled={memoSaving} className="flex-1 py-2 rounded-xl bg-amber-500 text-white text-sm font-medium hover:bg-amber-600 disabled:opacity-50 transition-colors">
              {memoSaving ? "保存中..." : "保存"}
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={openMemoEdit}
          className={cn(
            "w-full text-left rounded-xl p-4 border transition-colors group",
            memo
              ? "bg-amber-50 dark:bg-amber-950/30 border-amber-100 dark:border-amber-800 hover:border-amber-300 dark:hover:border-amber-700"
              : "bg-slate-50 dark:bg-slate-800 border-dashed border-slate-200 dark:border-slate-600 hover:border-indigo-300 dark:hover:border-indigo-600 hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20"
          )}
        >
          {memo ? (
            <p className="text-sm text-amber-800 dark:text-amber-200 leading-relaxed whitespace-pre-wrap">{memo}</p>
          ) : (
            <p className="text-sm text-slate-400 dark:text-slate-500 group-hover:text-indigo-500 dark:group-hover:text-indigo-400 transition-colors">メモを追加...</p>
          )}
        </button>
      )}

      {/* 読書前後の思考変化 */}
      <div className="rounded-2xl border border-slate-100 dark:border-slate-700 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700 flex items-center gap-2">
          <Brain className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">思考の変化</p>
        </div>
        <div className={cn("grid divide-slate-100 dark:divide-slate-700", status === "done" ? "grid-cols-2 divide-x" : "grid-cols-1")}>
          {/* 読む前 */}
          <div className="p-3 space-y-2">
            <p className="text-xs font-medium text-slate-400 dark:text-slate-500 flex items-center gap-1"><BookOpen className="w-3 h-3" />Before</p>
            {editingPreMemo ? (
              <div className="space-y-2">
                <AutoResizeTextarea
                  value={preDraft}
                  onChange={(e) => setPreDraft(e.target.value)}
                  autoFocus
                  rows={4}
                  aria-label="読む前のふりかえり"
                  placeholder="この本への期待・仮説・疑問..."
                  className="w-full text-sm border border-indigo-200 dark:border-indigo-700 rounded-lg px-2.5 py-2 focus:outline-none focus:border-indigo-400 dark:focus:border-indigo-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
                <div className="flex gap-1.5">
                  <button onClick={() => setEditingPreMemo(false)} className="flex-1 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700">キャンセル</button>
                  <button onClick={() => saveReflection("preMemo", preDraft)} disabled={reflectionSaving} className="flex-1 py-1.5 text-xs rounded-lg bg-indigo-600 dark:bg-indigo-500 text-white font-medium disabled:opacity-50">保存</button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => { setPreDraft(preMemo); setEditingPreMemo(true); }}
                className="w-full text-left text-sm text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-wrap hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg p-1.5 -mx-1.5 transition-colors min-h-[3rem]"
              >
                {preMemo || <span className="text-slate-300 dark:text-slate-600 text-xs">タップして入力...</span>}
              </button>
            )}
          </div>

          {/* 読んだ後（読了時のみ） */}
          {status === "done" && (
            <div className="p-3 space-y-2">
              <p className="text-xs font-medium text-slate-400 dark:text-slate-500 flex items-center gap-1"><Lightbulb className="w-3 h-3" />After</p>
              {editingPostMemo ? (
                <div className="space-y-2">
                  <AutoResizeTextarea
                    value={postDraft}
                    onChange={(e) => setPostDraft(e.target.value)}
                    autoFocus
                    rows={4}
                    aria-label="読んだ後のふりかえり"
                  placeholder="考えが変わったこと・気づき..."
                    className="w-full text-sm border border-emerald-200 dark:border-emerald-700 rounded-lg px-2.5 py-2 focus:outline-none focus:border-emerald-400 dark:focus:border-emerald-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex gap-1.5">
                    <button onClick={() => setEditingPostMemo(false)} className="flex-1 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700">キャンセル</button>
                    <button onClick={() => saveReflection("postMemo", postDraft)} disabled={reflectionSaving} className="flex-1 py-1.5 text-xs rounded-lg bg-emerald-600 dark:bg-emerald-500 text-white font-medium disabled:opacity-50">保存</button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => { setPostDraft(postMemo); setEditingPostMemo(true); }}
                  className="w-full text-left text-sm text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-wrap hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg p-1.5 -mx-1.5 transition-colors min-h-[3rem]"
                >
                  {postMemo || <span className="text-slate-300 dark:text-slate-600 text-xs">タップして入力...</span>}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 削除確認。本を消すと引用・写真・AIの会話も一緒に消えるため、
          何が失われるかを具体的に出す */}
      {coverPickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4">
          <div
            ref={coverDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="表紙を選ぶ"
            tabIndex={-1}
            className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-sm p-5 space-y-4 outline-none"
          >
            <h2 className="font-bold text-slate-900 dark:text-slate-100">表紙を選ぶ</h2>

            {coverSearching ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">「{title}」で検索しています…</p>
            ) : coverCandidates.length > 0 ? (
              <ul className="flex gap-3 overflow-x-auto pb-1">
                {coverCandidates.map((url) => (
                  <li key={url}>
                    <button
                      onClick={() => chooseCover(url)}
                      aria-label="この表紙にする"
                      className={cn(
                        "rounded-lg overflow-hidden border-2 transition-colors",
                        url === coverUrl ? "border-indigo-500" : "border-transparent hover:border-indigo-300"
                      )}
                    >
                      <Image src={url} alt="" width={80} height={112} className="w-20 h-28 object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                表紙が見つかりませんでした。タイトルや著者を直すと見つかることがあります。
              </p>
            )}

            <div className="flex gap-2">
              {coverUrl && (
                <button
                  onClick={() => chooseCover(null)}
                  className="flex-1 py-2.5 rounded-xl text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                >
                  表紙を外す
                </button>
              )}
              <button
                onClick={() => setCoverPickerOpen(false)}
                className="flex-1 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4">
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="本の削除"
            tabIndex={-1}
            className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-sm p-5 space-y-4 outline-none"
          >
            <div className="space-y-2">
              <h2 className="font-bold text-slate-900 dark:text-slate-100">
                「{title}」を削除しますか？
              </h2>
              {deletedCounts.length > 0 ? (
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  この本に紐づく{deletedCounts.join("・")}も一緒に削除されます。
                  <span className="block mt-1 text-red-600 dark:text-red-400">元に戻せません。</span>
                </p>
              ) : (
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  <span className="text-red-600 dark:text-red-400">元に戻せません。</span>
                </p>
              )}
            </div>

            {deleteError && (
              <div role="alert" className="flex items-start gap-2 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2.5">
                <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-red-700 dark:text-red-300">{deleteError}</p>
              </div>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
              >
                キャンセル
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                {deleting ? "削除中..." : "削除する"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 読了ポップアップ */}
      {showPostPopup && (
        <div
          ref={postPopupRef}
          role="dialog"
          aria-modal="true"
          aria-label="読了後のふりかえりを書く"
          tabIndex={-1}
          className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4 outline-none"
        >
          <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-bold text-slate-900 dark:text-slate-100">読了おめでとう🎉</p>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">読んで何が変わりましたか？</p>
              </div>
              <button aria-label="閉じる" onClick={() => setShowPostPopup(false)} className="text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <AutoResizeTextarea
              value={postDraft}
              onChange={(e) => setPostDraft(e.target.value)}
              autoFocus
              rows={4}
              aria-label="読んだ後のふりかえり"
                  placeholder="考えが変わったこと・気づき・印象に残ったこと..."
              className="w-full border border-slate-200 dark:border-slate-600 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-400 bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100"
            />
            <div className="flex gap-2">
              <button onClick={() => setShowPostPopup(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400 text-sm hover:bg-slate-50 dark:hover:bg-slate-700">スキップ</button>
              <button
                onClick={() => saveReflection("postMemo", postDraft)}
                disabled={reflectionSaving || !postDraft.trim()}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 dark:bg-emerald-500 text-white text-sm font-medium hover:bg-emerald-700 dark:hover:bg-emerald-600 disabled:opacity-50"
              >
                {reflectionSaving ? "保存中..." : "保存する"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI読書記録 */}
      {status === "done" && (
        <div className="rounded-2xl border border-indigo-100 dark:border-indigo-800 overflow-hidden">
          <button
            onClick={() => aiRecord ? setAiRecordOpen((v) => !v) : generateAiRecord()}
            disabled={aiRecordLoading}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-gradient-to-r from-indigo-50 dark:from-indigo-950/60 to-purple-50 dark:to-purple-950/40 hover:from-indigo-100 dark:hover:from-indigo-900/60 hover:to-purple-100 dark:hover:to-purple-900/40 transition-colors"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 bg-indigo-600 dark:bg-indigo-500 rounded-xl flex items-center justify-center flex-shrink-0">
                {aiRecordLoading
                  ? <Loader2 className="w-4 h-4 text-white animate-spin" />
                  : <Sparkles className="w-4 h-4 text-white" />
                }
              </div>
              <div className="text-left">
                <p className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                  {aiRecord ? "AI読書記録" : "AI読書記録を生成"}
                </p>
                <p className="text-xs text-indigo-500 dark:text-indigo-400">
                  {aiRecord ? "メモ・引用・写真メモをもとに作成" : "メモ・引用・写真メモから自動まとめ"}
                </p>
              </div>
            </div>
            {aiRecord && (
              aiRecordOpen
                ? <ChevronUp className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                : <ChevronDown className="w-4 h-4 text-indigo-400 flex-shrink-0" />
            )}
          </button>

          {aiRecordLoading && (
            <div className="px-4 py-6 text-center">
              <Loader2 className="w-6 h-6 text-indigo-400 animate-spin mx-auto mb-2" />
              <p className="text-sm text-slate-400 dark:text-slate-500">AIが読書記録を作成しています...</p>
            </div>
          )}

          {aiRecordError && !aiRecordLoading && (
            <div className="mx-4 mb-4 flex items-start gap-2.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl px-4 py-3">
              <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="text-sm text-red-700 dark:text-red-300">{aiRecordError}</p>
                <button onClick={() => { setAiRecordError(null); setAiRecordOpen(false); }} className="text-xs text-red-400 hover:text-red-600 mt-0.5">閉じる</button>
              </div>
            </div>
          )}

          {aiRecord && aiRecordOpen && (
            <div className="bg-white dark:bg-slate-800 px-4 pb-4 pt-3 space-y-4">
              {parseRecord(aiRecord).map((section, i) => (
                <div key={i}>
                  {section.heading && (
                    <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wide mb-1.5">
                      {section.heading}
                    </p>
                  )}
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {section.body.trim()}
                  </p>
                </div>
              ))}
              <div className="flex gap-2 pt-1 border-t border-slate-100 dark:border-slate-700">
                <button
                  onClick={copyRecord}
                  className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                >
                  {copied
                    ? <><Check className="w-3.5 h-3.5 text-emerald-500" /><span className="text-emerald-500">コピーしました</span></>
                    : <><Copy className="w-3.5 h-3.5" />クリップボードにコピー</>
                  }
                </button>
                <button
                  onClick={generateAiRecord}
                  disabled={aiRecordLoading}
                  className="ml-auto flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 hover:text-indigo-500 dark:hover:text-indigo-400 transition-colors disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  再生成
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* tabs */}
      <div className="flex border-b border-slate-100 dark:border-slate-700">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 py-2.5 text-sm font-medium border-b-2 transition-colors",
              activeTab === id
                ? "border-indigo-600 dark:border-indigo-400 text-indigo-600 dark:text-indigo-400"
                : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            )}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {activeTab === "quotes" && <QuotesTab bookId={book.id} initialQuotes={initialQuotes} initialTags={initialTags} ocrDraft={ocrDraft} onOcrDraftConsumed={() => setOcrDraft(null)} />}
        {activeTab === "photos" && <PhotosTab bookId={book.id} initialPhotos={initialPhotos} onOcrToQuote={handleOcrToQuote} />}
        {activeTab === "ai" && <AiChatTab bookId={book.id} initialChat={initialChat} initialSummary={book.aiSummary ?? null} />}
      </div>
    </div>
  );
}
