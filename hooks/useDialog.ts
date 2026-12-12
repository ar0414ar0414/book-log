"use client";

import { useEffect, useId, useRef } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/**
 * 開いているモーダルの重なり順。
 * 写真の詳細の上に拡大表示を開く、のように重なるため、
 * Escape と Tab は一番手前のものだけが扱う。
 * （以前は全てのモーダルが Escape に反応し、一度に閉じてしまっていた）
 */
const openStack: string[] = [];

/**
 * モーダルの作法をまとめる。
 * - Escape で閉じる（一番手前のものだけ）
 * - Tab のフォーカスをモーダル内で循環させる
 * - 開いている間は背面をスクロールさせない
 * - 閉じたら元のフォーカス位置へ戻す
 * - 開いたらモーダル自身にフォーカスを移す（読み上げの起点になる）
 */
export function useDialog<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T>(null);
  const id = useId();
  // onClose は毎レンダリング変わり得るので、購読し直さないよう ref 経由で読む。
  // 描画中に ref を書き換えてはいけないため、更新は effect で行う
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    openStack.push(id);
    const isTopmost = () => openStack[openStack.length - 1] === id;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    function focusableItems(): HTMLElement[] {
      const el = ref.current;
      if (!el) return [];
      return Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (n) => !n.hasAttribute("hidden") && n.getAttribute("aria-hidden") !== "true"
      );
    }

    function trapTab(e: KeyboardEvent) {
      const el = ref.current;
      if (!el) return;
      const items = focusableItems();
      const active = document.activeElement as HTMLElement | null;

      // 操作できる要素が無い場合はモーダル自身に留める
      if (items.length === 0) {
        e.preventDefault();
        el.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];

      // モーダル自身（tabIndex="-1"）にフォーカスがある場合も含め、
      // 循環対象の外にいるときは端へ寄せる
      if (!active || !el.contains(active) || !items.includes(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if (!isTopmost()) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab") trapTab(e);
    }

    document.addEventListener("keydown", onKeyDown);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    ref.current?.focus();

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const i = openStack.lastIndexOf(id);
      if (i !== -1) openStack.splice(i, 1);

      // 背面のモーダルがまだ開いているならスクロール固定は維持する
      if (openStack.length === 0) document.body.style.overflow = prevOverflow;

      // 閉じた後に元の場所へ戻す。要素が消えている場合もあるので握りつぶす
      try {
        previouslyFocused?.focus?.();
      } catch {
        /* noop */
      }
    };
  }, [open, id]);

  return ref;
}
