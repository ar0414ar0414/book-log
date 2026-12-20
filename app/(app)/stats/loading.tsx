import { Skeleton, LoadingRegion } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <LoadingRegion label="統計を読み込み中">
      <div className="space-y-4">
        <Skeleton className="h-6 w-24" />

        {/* 年の切り替え */}
        <div className="flex items-center gap-2">
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-7 w-16 rounded-full" />
          <Skeleton className="h-7 w-16 rounded-full" />
        </div>

        {/* サマリー */}
        <div className="grid grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="bg-white dark:bg-slate-800 rounded-xl p-4 border border-slate-100 dark:border-slate-700 space-y-2">
              <Skeleton className="h-4 w-4 rounded" />
              <Skeleton className="h-7 w-10" />
              <Skeleton className="h-3 w-12" />
            </div>
          ))}
        </div>

        {/* 月別の棒グラフ */}
        <div className="bg-white dark:bg-slate-800 rounded-xl p-4 border border-slate-100 dark:border-slate-700 space-y-3">
          <Skeleton className="h-4 w-24" />
          {/* 月ごとに高さを変えて、棒グラフらしい形にしておく */}
          <div className="flex items-end gap-1.5 h-28">
            {[
              "h-[40%]", "h-[70%]", "h-[25%]", "h-[90%]", "h-[55%]", "h-[35%]",
              "h-[80%]", "h-[45%]", "h-[60%]", "h-[30%]", "h-[75%]", "h-[50%]",
            ].map((h, i) => (
              <Skeleton key={i} className={`flex-1 rounded-t ${h}`} />
            ))}
          </div>
        </div>

        {/* ジャンル・著者 */}
        {[0, 1].map((i) => (
          <div key={i} className="bg-white dark:bg-slate-800 rounded-xl p-4 border border-slate-100 dark:border-slate-700 space-y-3">
            <Skeleton className="h-4 w-20" />
            {[0, 1, 2].map((j) => (
              <div key={j} className="flex items-center gap-3">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-3 flex-1" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
