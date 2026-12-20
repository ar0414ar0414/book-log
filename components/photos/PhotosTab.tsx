"use client";

import { useState, useRef, useEffect } from "react";
import { Camera, Upload, Trash2, FileText, Loader2, Image as ImageIcon, MessageSquare, X, AlertCircle, Check, Quote, Maximize2, Minimize2, ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import AutoResizeTextarea from "@/components/ui/AutoResizeTextarea";
import { useAiProvider } from "@/hooks/useAiProvider";
import { useDialog } from "@/hooks/useDialog";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";
import { usePendingDelete } from "@/hooks/usePendingDelete";

interface PhotoItem {
  id: string; url: string; caption: string | null; extractedText: string | null; createdAt: Date;
}

const SS_KEY = "folio_deleted_photos";

/** 写真の代替テキスト。キャプションがあればそれを使い、無ければ既定の説明にする */
function photoAlt(caption: string | null | undefined): string {
  const c = caption?.trim();
  return c ? c : "本の写真";
}

function getDeletedIds(): Set<string> {
  try { return new Set(JSON.parse(sessionStorage.getItem(SS_KEY) || "[]")); }
  catch { return new Set(); }
}
function addDeletedId(id: string) {
  try {
    const ids = getDeletedIds(); ids.add(id);
    sessionStorage.setItem(SS_KEY, JSON.stringify([...ids]));
  } catch {}
}
function removeDeletedId(id: string) {
  try {
    const ids = getDeletedIds(); ids.delete(id);
    sessionStorage.setItem(SS_KEY, JSON.stringify([...ids]));
  } catch {}
}
function clearDeletedIds() {
  try { sessionStorage.removeItem(SS_KEY); } catch {}
}

export default function PhotosTab({ bookId, initialPhotos, onOcrToQuote }: { bookId: string; initialPhotos: PhotoItem[]; onOcrToQuote?: (text: string) => void }) {
  // sessionStorage に保存した削除済みIDをフィルターすることでマウント時のフラッシュを防ぐ
  const [photoList, setPhotoList] = useState(() => {
    if (typeof window === "undefined") return initialPhotos;
    const deleted = getDeletedIds();
    return deleted.size > 0 ? initialPhotos.filter((p) => !deleted.has(p.id)) : initialPhotos;
  });
  const [uploading, setUploading] = useState(false);
  const [ocrLoading, setOcrLoading] = useState<string | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<PhotoItem | null>(null);
  const [captionDraft, setCaptionDraft] = useState("");
  const [captionSaving, setCaptionSaving] = useState(false);
  const [captionSaved, setCaptionSaved] = useState(false);
  // URL を控えると署名が切れたときに差し替えられないので、開閉だけを持つ
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { provider } = useAiProvider();
  const toast = useToast();
  const pendingDelete = usePendingDelete();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  // マウント時にサーバーから最新の写真一覧を取得し、sessionStorage の削除済みIDもクリア
  useEffect(() => {
    fetch(`/api/photos?bookId=${bookId}`)
      .then((r) => r.json())
      .then((fresh) => {
        setPhotoList(fresh as PhotoItem[]);
        clearDeletedIds();
      })
      .catch(() => {});
  }, [bookId]);

  // 写真が切り替わったらキャプションをリセット。
  // effect ではなくレンダリング中に前回値と比較して調整する
  // （effect だと一度古いキャプションを描いてから差し替わる）。
  // モーダルを閉じたとき (null) も追従させる。そうしないと同じ写真を
  // 開き直したときに前回の未保存の下書きが残ってしまう。
  const selectedPhotoId = selectedPhoto?.id ?? null;
  const [captionPhotoId, setCaptionPhotoId] = useState<string | null>(selectedPhotoId);
  if (selectedPhotoId !== captionPhotoId) {
    setCaptionPhotoId(selectedPhotoId);
    if (selectedPhoto) {
      setCaptionDraft(selectedPhoto.caption ?? "");
      setCaptionSaved(false);
    }
  }

  const photoDialogRef = useDialog<HTMLDivElement>(Boolean(selectedPhoto), closeModal);
  // 閉じ方が複数あるので1か所にまとめる（倍率の戻し忘れを防ぐ）
  function closeFullscreen() {
    setFullscreenOpen(false);
    setZoomed(false);
  }

  function toggleZoom() {
    setZoomed((z) => !z);
  }
  const fullscreenRef = useDialog<HTMLDivElement>(fullscreenOpen, closeFullscreen);

  // 拡大すると左上が表示されるので、中央から見られるようにスクロール位置を寄せる
  useEffect(() => {
    const el = fullscreenRef.current;
    if (!el) return;
    el.scrollLeft = zoomed ? (el.scrollWidth - el.clientWidth) / 2 : 0;
    el.scrollTop = zoomed ? (el.scrollHeight - el.clientHeight) / 2 : 0;
  }, [zoomed, fullscreenOpen, fullscreenRef]);


  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    setUploadError(null);
    try {
      // 120KB ほどあるので、実際にアップロードするまで読み込まない
      const { default: imageCompression } = await import("browser-image-compression");

      for (const file of Array.from(files)) {
        const compressed = await imageCompression(file, {
          maxSizeMB: 1,
          maxWidthOrHeight: 1920,
          useWebWorker: true,
        });
        const formData = new FormData();
        formData.append("file", compressed, file.name);
        formData.append("bookId", bookId);
        const res = await fetch("/api/photos", { method: "POST", body: formData });
        if (!res.ok) {
          // 以前は黙って握り潰していたため、上限に達しても何も起きないように見えていた
          const body = await res.json().catch(() => null);
          setUploadError(body?.message ?? "写真をアップロードできませんでした。");
          break;
        }
        const photo = await res.json();
        setPhotoList((p) => [...p, photo]);
      }
      router.refresh();
    } finally {
      setUploading(false);
    }
  }

  // 署名付き URL は1時間で切れる。画面を開いたままにしていると
  // 画像が 400 になって表示できなくなるので、失敗を拾って取り直す。
  const refreshingUrls = useRef(false);
  const urlRetried = useRef<Set<string>>(new Set());

  async function refreshPhotoUrls() {
    if (refreshingUrls.current) return;
    refreshingUrls.current = true;
    try {
      const res = await fetch(`/api/photos?bookId=${bookId}`);
      if (!res.ok) return;
      const fresh: PhotoItem[] = await res.json();
      const urlById = new Map(fresh.map((p) => [p.id, p.url]));
      setPhotoList((list) =>
        list.map((p) => (urlById.has(p.id) ? { ...p, url: urlById.get(p.id)! } : p))
      );
      setSelectedPhoto((p) => (p && urlById.has(p.id) ? { ...p, url: urlById.get(p.id)! } : p));
    } catch {
      // 取り直せなければ壊れた画像のまま。次の操作で再度試みる
    } finally {
      refreshingUrls.current = false;
    }
  }

  /** 同じ写真で何度も取り直さないよう1回だけ試す */
  function handleImageError(photoId: string) {
    if (urlRetried.current.has(photoId)) return;
    urlRetried.current.add(photoId);
    refreshPhotoUrls();
  }

  async function handleOcr(photo: PhotoItem) {
    setOcrLoading(photo.id);
    setOcrError(null);
    try {
      // 画像は送らない。サーバーが storage_path から直接読む
      const res = await fetch("/api/ai/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoId: photo.id, provider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOcrError(data.message ?? "エラーが発生しました");
        return;
      }
      setPhotoList((p) => p.map((item) => item.id === photo.id ? { ...item, extractedText: data.text } : item));
      if (selectedPhoto?.id === photo.id) setSelectedPhoto((p) => p ? { ...p, extractedText: data.text } : p);
    } catch {
      setOcrError("AI処理中にエラーが発生しました。もう一度お試しください。");
    } finally {
      setOcrLoading(null);
    }
  }

  // 変更があった場合のみ保存
  async function saveCaption(photoId: string) {
    const trimmed = captionDraft.trim();
    const current = photoList.find((p) => p.id === photoId)?.caption ?? "";
    if (trimmed === current) return;

    setCaptionSaving(true);
    const next = trimmed || null;
    // 先に反映する。失敗したら元に戻す
    setPhotoList((p) => p.map((item) => (item.id === photoId ? { ...item, caption: next } : item)));
    setSelectedPhoto((p) => (p && p.id === photoId ? { ...p, caption: next } : p));

    try {
      const res = await fetch(`/api/photos/${photoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caption: next }),
      });
      if (!res.ok) throw new Error("failed");
      setCaptionSaved(true);
      setTimeout(() => setCaptionSaved(false), 2000);
    } catch {
      const prev = current || null;
      setPhotoList((p) => p.map((item) => (item.id === photoId ? { ...item, caption: prev } : item)));
      setSelectedPhoto((p) => (p && p.id === photoId ? { ...p, caption: prev } : p));
      toast.error("キャプションを保存できませんでした。");
    } finally {
      setCaptionSaving(false);
    }
  }

  function handleDelete(id: string) {
    const removed = photoList.find((item) => item.id === id);
    const removedAt = photoList.findIndex((item) => item.id === id);
    if (!removed) return;

    // 写真はストレージから消すと戻せないので、すぐには消さず少し待つ。
    // その間は取り消せる
    // 削除IDをsessionStorageに記録 → 次回マウント時に initialPhotos からフィルターされる
    addDeletedId(id);
    setPhotoList((p) => p.filter((item) => item.id !== id));
    setSelectedPhoto(null);
    setConfirmingDelete(false);

    const restore = () => {
      removeDeletedId(id);
      setPhotoList((p) => {
        if (p.some((item) => item.id === id)) return p;
        const next = [...p];
        next.splice(Math.max(removedAt, 0), 0, removed);
        return next;
      });
    };

    pendingDelete.schedule(id, async () => {
      try {
        const res = await fetch(`/api/photos/${id}`, { method: "DELETE" });
        if (!res.ok) throw new Error("delete failed");
        router.refresh();
      } catch {
        restore();
        toast.error("写真を削除できませんでした。");
      }
    });

    toast.action("写真を削除しました", {
      label: "元に戻す",
      onClick: () => {
        if (pendingDelete.cancel(id)) restore();
      },
    });
  }

  function closeModal() {
    if (selectedPhoto) saveCaption(selectedPhoto.id);
    setSelectedPhoto(null);
    setConfirmingDelete(false);
  }

  // 一覧での並び順に沿って前後へ移動する
  const selectedIndex = selectedPhoto ? photoList.findIndex((p) => p.id === selectedPhoto.id) : -1;
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < photoList.length - 1;

  /**
   * 隣の写真へ移動する。
   * 開いたまま移動できないと、見比べるたびに閉じ直すことになる。
   */
  function goToPhoto(offset: -1 | 1) {
    if (selectedIndex < 0) return;
    const next = photoList[selectedIndex + offset];
    if (!next) return;
    // 書きかけのキャプションを捨てないよう、移動前に保存する
    if (selectedPhoto) saveCaption(selectedPhoto.id);
    setSelectedPhoto(next);
    setConfirmingDelete(false);
    // 倍率は写真ごとに持ち越さない
    setZoomed(false);
  }

  // 左右キーでも移動できるようにする
  useEffect(() => {
    if (!selectedPhoto) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") { e.preventDefault(); goToPhoto(-1); }
      if (e.key === "ArrowRight") { e.preventDefault(); goToPhoto(1); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button
          onClick={() => { if (inputRef.current) { inputRef.current.accept = "image/*"; inputRef.current.capture = "environment"; inputRef.current.click(); } }}
          className="flex-1 flex items-center justify-center gap-2 bg-indigo-600 dark:bg-indigo-500 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-indigo-700 dark:hover:bg-indigo-600 transition-colors"
        >
          <Camera className="w-4 h-4" />
          撮影する
        </button>
        <button
          onClick={() => { if (inputRef.current) { inputRef.current.removeAttribute("capture"); inputRef.current.click(); } }}
          className="flex-1 flex items-center justify-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-300 py-2.5 rounded-xl text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          disabled={uploading}
        >
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          アップロード
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleUpload(e.target.files)}
      />

      {uploadError && (
        <div role="alert" className="flex items-start gap-2.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2.5 mb-3">
          <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-xs text-red-700 dark:text-red-300">{uploadError}</p>
            <button onClick={() => setUploadError(null)} className="text-xs text-red-400 hover:text-red-600 mt-0.5">
              閉じる
            </button>
          </div>
        </div>
      )}

      {photoList.length === 0 ? (
        <div className="text-center py-12">
          <ImageIcon className="w-10 h-10 text-slate-200 dark:text-slate-700 mx-auto mb-2" />
          <p className="text-slate-400 dark:text-slate-500 text-sm">写真がありません</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {photoList.map((photo) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => setSelectedPhoto(photo)}
              aria-label={`${photoAlt(photo.caption)}を開く`}
              className="relative block w-full text-left rounded-xl overflow-hidden border border-slate-100 dark:border-slate-700 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
            >
              {/* ボタン自体に名前を付けているので、画像は装飾として扱う */}
              {/* 署名付き URL は毎回変わり next/image の最適化が効かないため <img> を使う */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.url}
                alt=""
                loading="lazy"
                onError={() => handleImageError(photo.id)}
                className="w-full aspect-[4/3] object-cover"
              />
              {(photo.caption || photo.extractedText) && (
                <div className="absolute bottom-0 left-0 right-0 bg-black/50 px-2 py-1">
                  <p className="text-white text-xs line-clamp-1">
                    {photo.caption ?? photo.extractedText}
                  </p>
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {/* fullscreen image viewer */}
      {fullscreenOpen && selectedPhoto && (
        <div
          ref={fullscreenRef}
          role="dialog"
          aria-modal="true"
          aria-label="写真を拡大表示"
          tabIndex={-1}
          className="fixed inset-0 z-[60] bg-black outline-none overflow-auto overscroll-contain"
          // pinch-zoom だけを許可するとパン（指でのスクロール）が禁止され、
          // 拡大しても見たい場所へ移動できなくなる。両方を許可する
          style={{ touchAction: "pan-x pan-y pinch-zoom" }}
          onClick={closeFullscreen}
        >
          <button
            className="fixed top-4 right-4 z-10 p-2 text-white/70 hover:text-white bg-black/40 rounded-full"
            onClick={(e) => { e.stopPropagation(); closeFullscreen(); }}
            aria-label="拡大表示を閉じる"
          >
            <X className="w-5 h-5" />
          </button>

          <button
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-4 py-2 text-sm text-white bg-black/50 rounded-full"
            onClick={(e) => { e.stopPropagation(); toggleZoom(); }}
            aria-pressed={zoomed}
            aria-label={zoomed ? "画面に合わせる" : "もっと拡大する"}
          >
            {zoomed ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            {zoomed ? "画面に合わせる" : "拡大"}
          </button>

          {/* 前後の移動。拡大中は横スクロールで位置を動かすので出さない */}
          {!zoomed && photoList.length > 1 && (
            <>
              <button
                className="fixed left-2 top-1/2 -translate-y-1/2 z-10 p-3 text-white/70 hover:text-white bg-black/40 rounded-full disabled:opacity-20"
                onClick={(e) => { e.stopPropagation(); goToPhoto(-1); }}
                disabled={!hasPrev}
                aria-label="前の写真"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                className="fixed right-2 top-1/2 -translate-y-1/2 z-10 p-3 text-white/70 hover:text-white bg-black/40 rounded-full disabled:opacity-20"
                onClick={(e) => { e.stopPropagation(); goToPhoto(1); }}
                disabled={!hasNext}
                aria-label="次の写真"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
              <p className="fixed top-4 left-1/2 -translate-x-1/2 z-10 px-3 py-1 text-xs text-white/80 bg-black/40 rounded-full">
                {selectedIndex + 1} / {photoList.length}
              </p>
            </>
          )}

          {/* 拡大中は画面からはみ出させ、スクロールで見たい場所へ移動できるようにする */}
          <div className={cn("min-h-full flex items-center justify-center", zoomed && "min-w-max")}>
            {/* 署名付き URL は毎回変わり next/image の最適化が効かないため <img> を使う */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={selectedPhoto.url}
              alt={photoAlt(selectedPhoto?.caption)}
              onError={() => handleImageError(selectedPhoto.id)}
              className={cn(
                "object-contain",
                zoomed ? "max-w-none w-[250vw]" : "max-w-full max-h-screen"
              )}
              onClick={(e) => { e.stopPropagation(); toggleZoom(); }}
            />
          </div>
        </div>
      )}

      {/* photo modal */}
      {selectedPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-4"
          onClick={closeModal}
        >
          <div
            ref={photoDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="写真の詳細"
            tabIndex={-1}
            className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-lg flex flex-col max-h-[90vh] outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            {/* ヘッダー（常に表示） */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100 dark:border-slate-700 flex-shrink-0 min-h-[52px]">
              {confirmingDelete ? (
                /* 削除確認UI */
                <>
                  <p className="text-sm font-medium text-red-600 dark:text-red-400">削除しますか？</p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setConfirmingDelete(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 rounded-lg transition-colors"
                    >
                      キャンセル
                    </button>
                    <button
                      onClick={() => handleDelete(selectedPhoto.id)}
                     
                      className="px-3 py-1.5 text-xs font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors disabled:opacity-60 flex items-center gap-1"
                    >
                      削除する
                    </button>
                  </div>
                </>
              ) : (
                /* 通常UI */
                <>
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">写真詳細</p>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setConfirmingDelete(true)}
                      className="p-2.5 text-red-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl transition-colors"
                      aria-label="写真を削除"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                    <button
                      onClick={closeModal}
                      className="p-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors"
                      aria-label="閉じる"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* スクロール可能エリア */}
            <div className="overflow-y-auto flex-1 rounded-b-2xl">
            {/* 画像（タップで拡大）。モバイルでは cursor が見えないので
                拡大できることが分かるボタンを重ねておく */}
            <div className="relative">
              {/* 署名付き URL は毎回変わり next/image の最適化が効かないため <img> を使う */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selectedPhoto.url}
                alt={photoAlt(selectedPhoto.caption)}
                onError={() => handleImageError(selectedPhoto.id)}
                className="w-full max-h-64 object-contain bg-black cursor-zoom-in"
                onClick={() => setFullscreenOpen(true)}
              />
              {/* 前後の移動。閉じずに見比べられるようにする */}
              {photoList.length > 1 && (
                <>
                  <button
                    onClick={() => goToPhoto(-1)}
                    disabled={!hasPrev}
                    aria-label="前の写真"
                    className="absolute left-2 top-1/2 -translate-y-1/2 p-2 text-white/80 hover:text-white bg-black/50 rounded-full disabled:opacity-20"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => goToPhoto(1)}
                    disabled={!hasNext}
                    aria-label="次の写真"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-white/80 hover:text-white bg-black/50 rounded-full disabled:opacity-20"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <p className="absolute top-2 left-2 px-2 py-0.5 text-xs text-white/80 bg-black/50 rounded-full">
                    {selectedIndex + 1} / {photoList.length}
                  </p>
                </>
              )}
              <button
                onClick={() => setFullscreenOpen(true)}
                aria-label="写真を拡大する"
                className="absolute bottom-2 right-2 flex items-center gap-1.5 px-3 py-1.5 text-xs text-white bg-black/60 rounded-full"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                拡大
              </button>
            </div>

            {/* コンテンツ */}
            <div className="p-4 space-y-3">
              {ocrError && (
                <div className="flex items-start gap-2.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2.5">
                  <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-xs text-red-700 dark:text-red-300">{ocrError}</p>
                    <button onClick={() => setOcrError(null)} className="text-xs text-red-400 hover:text-red-600 mt-0.5">閉じる</button>
                  </div>
                </div>
              )}

              {/* メモ（常時編集可能） */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between h-4">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <MessageSquare className="w-3 h-3" />メモ
                  </p>
                  {captionSaving && <Loader2 className="w-3 h-3 text-slate-400 animate-spin" />}
                  {captionSaved && !captionSaving && (
                    <span className="text-xs text-emerald-500 flex items-center gap-0.5">
                      <Check className="w-3 h-3" />保存済み
                    </span>
                  )}
                </div>
                <AutoResizeTextarea
                  value={captionDraft}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onBlur={() => saveCaption(selectedPhoto.id)}
                  rows={2}
                  aria-label="この写真のメモ"
                  placeholder="この写真のメモを入力..."
                  className="w-full border border-slate-200 dark:border-slate-600 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-indigo-400 dark:focus:border-indigo-500 bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>

              {/* OCR */}
              {selectedPhoto.extractedText ? (
                <div className="bg-slate-50 dark:bg-slate-700 rounded-xl p-3 space-y-2">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <FileText className="w-3 h-3" />抽出テキスト
                  </p>
                  <div className="text-sm text-slate-700 dark:text-slate-300">
                    <ReactMarkdown
                      components={{
                        p: ({ children }) => <p className="leading-relaxed mb-1 last:mb-0">{children}</p>,
                        h1: ({ children }) => <p className="font-bold text-base mb-1">{children}</p>,
                        h2: ({ children }) => <p className="font-bold mb-1">{children}</p>,
                        h3: ({ children }) => <p className="font-semibold mb-0.5">{children}</p>,
                        ul: ({ children }) => <ul className="list-disc list-inside space-y-0.5 mb-1">{children}</ul>,
                        ol: ({ children }) => <ol className="list-decimal list-inside space-y-0.5 mb-1">{children}</ol>,
                        strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
                        hr: () => <hr className="my-1 border-slate-200 dark:border-slate-600" />,
                      }}
                    >{selectedPhoto.extractedText}</ReactMarkdown>
                  </div>
                  {onOcrToQuote && (
                    <button
                      onClick={() => { onOcrToQuote(selectedPhoto.extractedText!); setSelectedPhoto(null); }}
                      className="w-full flex items-center justify-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-700 rounded-lg py-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors"
                    >
                      <Quote className="w-3 h-3" />
                      引用として追加
                    </button>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => handleOcr(selectedPhoto)}
                  disabled={ocrLoading === selectedPhoto.id}
                  className="w-full flex items-center justify-center gap-2 border border-indigo-200 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400 py-2.5 rounded-xl text-sm font-medium hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors disabled:opacity-50"
                >
                  {ocrLoading === selectedPhoto.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                  AIでテキスト抽出
                </button>
              )}
            </div>
            </div>{/* /overflow-y-auto */}
          </div>
        </div>
      )}
    </div>
  );
}
