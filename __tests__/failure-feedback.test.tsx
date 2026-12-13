// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import BookDetail from "@/components/books/BookDetail";
import { ToastProvider } from "@/components/ui/Toast";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("browser-image-compression", () => ({ default: async (f: File) => f }));

const book = {
  id: "b1", title: "本", author: null, coverUrl: null, genre: null, status: "reading",
  rating: 3, memo: null, preMemo: null, postMemo: null, aiRecord: null, aiSummary: null,
  currentPage: null, startedAt: null, finishedAt: null, updatedAt: new Date(),
  publisher: null, publishedDate: null, description: null, pageCount: null,
};

function setup() {
  return render(
    <ToastProvider>
      <BookDetail book={book} initialQuotes={[]} initialPhotos={[]} initialChat={[]}
        initialTags={[]} prevId={null} nextId={null} />
    </ToastProvider>
  );
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("保存に失敗したとき", () => {
  it("失敗を知らせる", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "星5つ" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("保存できませんでした");
  });

  it("画面を元の値に戻す（保存できたように見せない）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    const user = userEvent.setup();
    setup();
    const five = screen.getByRole("button", { name: "星5つ" });
    await user.click(five);
    await screen.findByRole("alert");
    // 元の評価は 3。5 のまま残っていてはいけない
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "星4つ" }).getAttribute("aria-pressed")).toBe("false");
    });
  });

  it("成功したときは何も知らせない（邪魔をしない）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "星5つ" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("通信そのものが失敗しても知らせる", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "星5つ" }));
    expect((await screen.findByRole("alert")).textContent).toContain("保存できませんでした");
  });
});

describe("結果を見ない書き込みが残っていないこと", () => {
  it("すべての更新系 fetch が応答を確認している", () => {
    const files = execSync("grep -rl 'fetch(' components app --include=*.tsx")
      .toString().trim().split("\n");
    const offenders: string[] = [];
    for (const f of files) {
      const lines = readFileSync(f, "utf8").split("\n");
      lines.forEach((ln, i) => {
        if (!/\bfetch\(/.test(ln)) return;
        const ctx = lines.slice(i, i + 6).join("\n");
        if (!/method:\s*"(POST|PATCH|DELETE|PUT)"/.test(ctx)) return;
        // 応答を受け取っているか、共通ヘルパー経由か
        if (/const\s+res\s*=/.test(ln) || /patchBook\(/.test(ctx)) return;
        offenders.push(`${f}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
