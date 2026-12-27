"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { SESSION_EXPIRED_MESSAGE } from "@/lib/api-client";

/**
 * セッション切れを拾ってログインへ送る。
 *
 * 個々の操作ごとに判定を書くと漏れるため、fetch を一度だけ包んで
 * 401 を一括で検知する。案内を読む間を置いてから遷移する。
 */
export default function SessionWatcher() {
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    const original = window.fetch;
    let notified = false;

    window.fetch = async (...args) => {
      const res = await original(...args);
      // 自分のアプリの API だけを見る（外部への通信は対象外）
      const url = typeof args[0] === "string" ? args[0] : (args[0] as Request).url ?? "";
      const isOwnApi = url.startsWith("/api/") || url.includes(`${window.location.origin}/api/`);

      if (res.status === 401 && isOwnApi && !notified) {
        notified = true;
        toast.error(SESSION_EXPIRED_MESSAGE);
        setTimeout(() => router.push("/login"), 2000);
      }
      return res;
    };

    return () => { window.fetch = original; };
  }, [router, toast]);

  return null;
}
