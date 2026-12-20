// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderApp } from "./test-utils";
import ReadingBooksWidget from "@/components/books/ReadingBooksWidget";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const book = {
  id: "bbbbbbbb-1111-4111-8111-111111111111",
  title: "メタ思考", author: "著者", coverUrl: null,
  currentPage: 120, pageCount: 300,
};

let posted: { url: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  posted = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") {
      posted.push({ url: String(input), body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ id: "new" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("{}", { status: 200 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function openSheet() {
  const user = userEvent.setup();
  renderApp(<ReadingBooksWidget books={[book]} />);
  await user.click(screen.getByRole("button", { name: "引用を追加" }));
  await screen.findByRole("dialog", { name: "メタ思考 に引用を追加" });
  return user;
}

describe("読中の本から引用を追加する", () => {
  it("ダッシュボードから直接入力できる", async () => {
    const user = await openSheet();
    await user.type(screen.getByRole("textbox", { name: "引用する本文" }), "心に残った一文");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(posted.length).toBe(1));
    expect(posted[0].url).toContain("/api/quotes");
    expect(posted[0].body.bookId).toBe(book.id);
    expect(posted[0].body.text).toBe("心に残った一文");
  });

  it("いま読んでいるページが初期値に入る（入力の手間を減らす）", async () => {
    await openSheet();
    expect((screen.getByRole("spinbutton", { name: "ページ番号" }) as HTMLInputElement).value).toBe("120");
  });

  it("ページ番号は変更できる", async () => {
    const user = await openSheet();
    const page = screen.getByRole("spinbutton", { name: "ページ番号" });
    await user.clear(page);
    await user.type(page, "135");
    await user.type(screen.getByRole("textbox", { name: "引用する本文" }), "本文");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(posted.length).toBe(1));
    expect(posted[0].body.pageNumber).toBe(135);
  });

  it("本文が空のままでは保存できない", async () => {
    await openSheet();
    expect(screen.getByRole("button", { name: "保存" })).toHaveProperty("disabled", true);
  });

  it("保存できたら閉じて知らせる（この画面には引用が出ないため）", async () => {
    const user = await openSheet();
    await user.type(screen.getByRole("textbox", { name: "引用する本文" }), "本文");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "メタ思考 に引用を追加" })).toBeNull();
    });
    expect((await screen.findByRole("status")).textContent).toContain("引用を保存しました");
  });

  it("失敗したら閉じずに理由を出す", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({ message: "本が見つかりません。" }), {
        status: 404, headers: { "content-type": "application/json" },
      })));
    const user = await openSheet();
    await user.type(screen.getByRole("textbox", { name: "引用する本文" }), "本文");
    await user.click(screen.getByRole("button", { name: "保存" }));

    expect((await screen.findByRole("alert")).textContent).toContain("本が見つかりません");
    expect(screen.getByRole("dialog", { name: "メタ思考 に引用を追加" }), "閉じてしまうと書いた内容を失う").toBeTruthy();
  });
});
