"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

/**
 * 削除を少し待ってから実行し、その間は取り消せるようにする。
 *
 * 先に消してから復元する方式は、写真のようにストレージから実体が
 * 消えるものでは戻せない。そのため「すぐ消さずに待つ」方式を取る。
 *
 * 待っている間に画面を離れた場合は、その場で実行して消し忘れを防ぐ。
 */
export const UNDO_WINDOW_MS = 6000;

type Pending = { timer: ReturnType<typeof setTimeout>; commit: () => void };

export function usePendingDelete() {
  const pending = useRef(new Map<string, Pending>());

  const flushAll = useCallback(() => {
    pending.current.forEach(({ timer, commit }) => {
      clearTimeout(timer);
      commit();
    });
    pending.current.clear();
  }, []);

  useEffect(() => {
    // タブを閉じる・リロードする場合も実行しておく
    const onHide = () => flushAll();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      // 画面から離れるときに残っていれば実行する
      flushAll();
    };
  }, [flushAll]);

  /** 取り消されなければ delay 後に commit を実行する */
  const schedule = useCallback((key: string, commit: () => void, delay = UNDO_WINDOW_MS) => {
    const existing = pending.current.get(key);
    if (existing) clearTimeout(existing.timer);

    const timer = setTimeout(() => {
      pending.current.delete(key);
      commit();
    }, delay);
    pending.current.set(key, { timer, commit });
  }, []);

  /** 取り消す。実際の削除は行われない */
  const cancel = useCallback((key: string) => {
    const existing = pending.current.get(key);
    if (!existing) return false;
    clearTimeout(existing.timer);
    pending.current.delete(key);
    return true;
  }, []);

  return useMemo(() => ({ schedule, cancel }), [schedule, cancel]);
}
