// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderApp } from "./test-utils";
import BookDetail from "@/components/books/BookDetail";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("browser-image-compression", () => ({ default: async (f: File) => f }));

const book = {
  id: "b1", title: "本", author: "著者", coverUrl: null, genre: null, status: "reading",
  rating: null, memo: null, preMemo: null, postMemo: null, aiRecord: null, aiSummary: null,
  currentPage: null, startedAt: null, finishedAt: null, updatedAt: new Date(),
  publisher: null, publishedDate: null, description: null, pageCount: null,
};

function setup(props: Partial<React.ComponentProps<typeof BookDetail>> = {}) {
  return renderApp(
    <BookDetail
      book={book}
      initialQuotes={[]}
      initialPhotos={[]}
      initialChat={[]}
      initialTags={[]}
      prevId="prev-book"
      nextId="next-book"
      {...props}
    />
  );
}

const touch = (x: number, y = 0) => ({ clientX: x, clientY: y });

beforeEach(() => {
  push.mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { headers: { "content-type": "application/json" } })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** タブの中身を包むスワイプ領域（コンポーネント直下の最後の div） */
function tabArea(container: HTMLElement): HTMLElement {
  const root = container.firstElementChild as HTMLElement;
  return root.lastElementChild as HTMLElement;
}

describe("タブのスワイプ切り替え", () => {
  it("横に大きくスワイプするとタブが切り替わる", async () => {
    const { container } = setup();
    const area = tabArea(container);
    fireEvent.touchStart(area, { touches: [touch(300, 100)] });
    fireEvent.touchEnd(area, { touches: [], changedTouches: [touch(180, 105)] });
    // 写真タブは遅延読み込みなので、読み込み完了を待つ
    await waitFor(() => expect(screen.queryByText("写真がありません")).toBeTruthy());
  });

  it("ピンチ（2本指）ではタブが切り替わらない", () => {
    const { container } = setup();
    const area = tabArea(container);
    const before = screen.queryByText("写真がありません");
    // 2本指で開始 → 離れていく → 離す
    fireEvent.touchStart(area, { touches: [touch(200, 100), touch(210, 100)] });
    fireEvent.touchMove(area, { touches: [touch(120, 100), touch(300, 100)] });
    fireEvent.touchEnd(area, { touches: [touch(300, 100)], changedTouches: [touch(120, 100)] });
    expect(screen.queryByText("写真がありません")).toBe(before);
  });

  it("途中から2本指になった場合もタブは切り替わらない", () => {
    const { container } = setup();
    const area = tabArea(container);
    const before = screen.queryByText("写真がありません");
    fireEvent.touchStart(area, { touches: [touch(300, 100)] });
    fireEvent.touchMove(area, { touches: [touch(260, 100), touch(340, 100)] });
    fireEvent.touchEnd(area, { touches: [], changedTouches: [touch(150, 100)] });
    expect(screen.queryByText("写真がありません")).toBe(before);
  });

  it("縦方向が優勢な動き（スクロール）ではタブが切り替わらない", () => {
    const { container } = setup();
    const area = tabArea(container);
    const before = screen.queryByText("写真がありません");
    fireEvent.touchStart(area, { touches: [touch(300, 100)] });
    fireEvent.touchEnd(area, { touches: [], changedTouches: [touch(230, 400)] });
    expect(screen.queryByText("写真がありません")).toBe(before);
  });

  it("短い動き（タップ）ではタブが切り替わらない", () => {
    const { container } = setup();
    const area = tabArea(container);
    const before = screen.queryByText("写真がありません");
    fireEvent.touchStart(area, { touches: [touch(300, 100)] });
    fireEvent.touchEnd(area, { touches: [], changedTouches: [touch(290, 102)] });
    expect(screen.queryByText("写真がありません")).toBe(before);
  });
});
