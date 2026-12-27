// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, act } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/Toast";
import SessionWatcher from "@/components/ui/SessionWatcher";
import { failureMessage, isSessionExpired, SESSION_EXPIRED_MESSAGE } from "@/lib/api-client";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

let base: ReturnType<typeof vi.fn>;
beforeEach(() => {
  push.mockClear();
  base = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", base);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function mount() {
  render(<ToastProvider><SessionWatcher /></ToastProvider>);
}

describe("セッション切れの案内", () => {
  it("401 を他の失敗と区別して知らせる", async () => {
    mount();
    base.mockResolvedValueOnce(new Response("", { status: 401 }));
    await act(async () => { await fetch("/api/quotes", { method: "POST" }); });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("ログイン");
  });

  it("案内のあとログイン画面へ送る", async () => {
    vi.useFakeTimers();
    mount();
    base.mockResolvedValueOnce(new Response("", { status: 401 }));
    await act(async () => { await fetch("/api/quotes", { method: "POST" }); });

    expect(push, "読む間もなく飛ばしている").not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(2500); });
    expect(push).toHaveBeenCalledWith("/login");
    vi.useRealTimers();
  });

  it("何度 401 が出ても案内は一度だけ", async () => {
    mount();
    base.mockResolvedValue(new Response("", { status: 401 }));
    await act(async () => {
      await fetch("/api/quotes", { method: "POST" });
      await fetch("/api/books", { method: "POST" });
      await fetch("/api/tags", { method: "POST" });
    });
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBe(1));
  });

  it("他の失敗（500）には反応しない", async () => {
    mount();
    base.mockResolvedValueOnce(new Response("", { status: 500 }));
    await act(async () => { await fetch("/api/quotes", { method: "POST" }); });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("外部への通信の 401 には反応しない", async () => {
    mount();
    base.mockResolvedValueOnce(new Response("", { status: 401 }));
    await act(async () => { await fetch("https://example.com/x"); });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("後片付けで元の fetch に戻す", () => {
    const original = window.fetch;
    const { unmount } = render(<ToastProvider><SessionWatcher /></ToastProvider>);
    expect(window.fetch).not.toBe(original);
    unmount();
    expect(window.fetch).toBe(original);
  });
});

describe("failureMessage", () => {
  it("401 はセッション切れの文言にする", async () => {
    expect(await failureMessage(new Response("", { status: 401 }), "既定")).toBe(SESSION_EXPIRED_MESSAGE);
  });

  it("サーバーからの文言があればそれを使う", async () => {
    const res = new Response(JSON.stringify({ message: "上限に達しました。" }), {
      status: 409, headers: { "content-type": "application/json" },
    });
    expect(await failureMessage(res, "既定")).toBe("上限に達しました。");
  });

  it("本文が無ければ既定の文言", async () => {
    expect(await failureMessage(new Response("", { status: 500 }), "既定")).toBe("既定");
  });

  it("isSessionExpired は 401 のみ", () => {
    expect(isSessionExpired(new Response("", { status: 401 }))).toBe(true);
    expect(isSessionExpired(new Response("", { status: 403 }))).toBe(false);
  });
});
