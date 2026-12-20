import { cn } from "@/lib/utils";

/**
 * 読み込み中の場所取り。
 * 実際の要素とおおよそ同じ大きさにしておくと、
 * 中身が入ったときに画面が飛び跳ねない。
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("animate-pulse rounded bg-slate-200/70 dark:bg-slate-700/50", className)}
    />
  );
}

/** 画面全体の読み込み中であることを支援技術に伝える */
export function LoadingRegion({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      {children}
    </div>
  );
}
