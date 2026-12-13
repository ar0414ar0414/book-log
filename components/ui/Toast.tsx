"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AlertCircle, Check, X } from "lucide-react";

type Kind = "error" | "success";
type Action = { label: string; onClick: () => void };
type Item = { id: number; kind: Kind; message: string; action?: Action };

const ToastContext = createContext<{
  error: (message: string) => void;
  success: (message: string) => void;
  /** 取り消しなど、その場で選べる操作を添えて出す */
  action: (message: string, action: Action, durationMs?: number) => void;
} | null>(null);

/**
 * 画面の端に短く出る通知。
 *
 * 保存や削除の失敗がこれまで黙って捨てられており、利用者からは
 * 成功したように見えていた。操作のたびにアラート枠を置くのは
 * 現実的でないため、共通の出口を用意する。
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);

  const remove = useCallback((id: number) => {
    setItems((list) => list.filter((i) => i.id !== id));
  }, []);

  const push = useCallback((kind: Kind, message: string, action?: Action, durationMs?: number) => {
    const id = Date.now() + Math.random();
    setItems((list) => [...list, { id, kind, message, action }]);
    // 失敗は読む時間が要るので長めに出す
    const ms = durationMs ?? (kind === "error" ? 6000 : 2500);
    setTimeout(() => remove(id), ms);
    return id;
  }, [remove]);

  const api = useMemo(() => ({
    error: (m: string) => { push("error", m); },
    success: (m: string) => { push("success", m); },
    action: (m: string, a: Action, durationMs?: number) => {
      push("success", m, a, durationMs ?? 6000);
    },
  }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {items.length > 0 && (
        <div
          // 失敗は即座に、成功は邪魔しない強さで読み上げる
          className="fixed left-1/2 -translate-x-1/2 bottom-20 sm:bottom-6 z-[70] w-[min(22rem,calc(100vw-2rem))] space-y-2"
        >
          {items.map((item) => (
            <div
              key={item.id}
              role={item.kind === "error" ? "alert" : "status"}
              aria-live={item.kind === "error" ? "assertive" : "polite"}
              className={
                "flex items-start gap-2.5 rounded-xl px-3.5 py-3 shadow-lg border text-sm " +
                (item.kind === "error"
                  ? "bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200"
                  : "bg-slate-900 dark:bg-slate-700 border-slate-800 dark:border-slate-600 text-white")
              }
            >
              {item.kind === "error"
                ? <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-500" aria-hidden />
                : <Check className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-400" aria-hidden />}
              <p className="flex-1 leading-relaxed">{item.message}</p>
              {item.action && (
                <button
                  onClick={() => { item.action!.onClick(); remove(item.id); }}
                  className="flex-shrink-0 font-medium underline underline-offset-2 hover:no-underline"
                >
                  {item.action.label}
                </button>
              )}
              <button
                onClick={() => remove(item.id)}
                aria-label="通知を閉じる"
                className="flex-shrink-0 opacity-60 hover:opacity-100 transition-opacity"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
