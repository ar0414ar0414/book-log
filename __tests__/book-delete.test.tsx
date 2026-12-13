// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderApp } from "./test-utils";
import userEvent from "@testing-library/user-event";
import BookDetail from "@/components/books/BookDetail";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("browser-image-compression", () => ({ default: async (f: File) => f }));

const book = {
  id: "b1", title: "メタ思考", author: null, coverUrl: null, genre: null, status: "done",
  rating: null, memo: null, preMemo: null, postMemo: null, aiRecord: null, aiSummary: null,
  currentPage: null, startedAt: null, finishedAt: null, updatedAt: new Date(),
  publisher: null, publishedDate: null, description: null, pageCount: null,
};
const quote = { id: "q1", text: "引用", pageNumber: null, chapter: null, memo: null, isFavorite: false, createdAt: new Date(), tags: [] };
const photo = { id: "p1", url: "https://x/y.jpg", caption: null, extractedText: null, createdAt: new Date() };

function setup(extra: Partial<React.ComponentProps<typeof BookDetail>> = {}) {
  return renderApp(
    <BookDetail book={book} initialQuotes={[quote]} initialPhotos={[photo]} initialChat={[]}
      initialTags={[]} prevId={null} nextId={null} {...extra} />
  );
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); push.mockClear(); });

async function openConfirm() {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "この本を削除" }));
  await screen.findByRole("dialog", { name: "本の削除" });
  return user;
}

describe("本の削除", () => {
  it("いきなり消さず、確認を挟む", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: "この本を削除" }));
    expect(await screen.findByRole("dialog", { name: "本の削除" })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("一緒に消えるものを具体的に伝える", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const dialog = await openConfirm().then(() => screen.getByRole("dialog", { name: "本の削除" }));
    expect(dialog.textContent).toContain("引用1件");
    expect(dialog.textContent).toContain("写真1枚");
    expect(dialog.textContent).toContain("元に戻せません");
  });

  it("紐づくものが無ければ件数は出さない", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const user = userEvent.setup();
    cleanup();
    renderApp(<BookDetail book={book} initialQuotes={[]} initialPhotos={[]} initialChat={[]}
      initialTags={[]} prevId={null} nextId={null} />);
    await user.click(screen.getByRole("button", { name: "この本を削除" }));
    const dialog = await screen.findByRole("dialog", { name: "本の削除" });
    expect(dialog.textContent).not.toContain("引用");
    expect(dialog.textContent).toContain("元に戻せません");
  });

  it("キャンセルすると何も起きない", async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      void _url;
      void init;
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = await openConfirm();
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByRole("dialog", { name: "本の削除" })).toBeNull();
    expect(fetchMock.mock.calls.some((c) => String(c[1]?.method) === "DELETE")).toBe(false);
  });

  it("削除に成功したら一覧へ戻る", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const user = await openConfirm();
    await user.click(screen.getByRole("button", { name: "削除する" }));
    expect(push).toHaveBeenCalledWith("/books");
  });

  it("削除に失敗したら一覧へ戻さず理由を出す", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    const user = await openConfirm();
    await user.click(screen.getByRole("button", { name: "削除する" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("削除できませんでした");
    // 消えていないのに一覧へ戻すと、消えたように見えてしまう
    expect(push).not.toHaveBeenCalled();
  });

  it("ブラウザ標準の confirm を使わない", async () => {
    const nativeConfirm = vi.fn(() => true);
    vi.stubGlobal("confirm", nativeConfirm);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    await openConfirm();
    expect(nativeConfirm).not.toHaveBeenCalled();
  });
});
