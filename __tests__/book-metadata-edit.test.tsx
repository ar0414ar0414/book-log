// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, cleanup, waitFor } from "@testing-library/react";
import { renderApp } from "./test-utils";
import userEvent from "@testing-library/user-event";
import BookDetail from "@/components/books/BookDetail";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("browser-image-compression", () => ({ default: async (f: File) => f }));

const book = {
  id: "b1", title: "メタ思考", author: "澤円", coverUrl: null, genre: null, status: "done",
  rating: null, memo: null, preMemo: null, postMemo: null, aiRecord: null, aiSummary: null,
  currentPage: null, startedAt: null, finishedAt: null, updatedAt: new Date(),
  publisher: null, publishedDate: null, description: null, pageCount: null,
};

function setup() {
  renderApp(
    <BookDetail book={book} initialQuotes={[]} initialPhotos={[]} initialChat={[]}
      initialTags={[]} prevId={null} nextId={null} />
  );
  return userEvent.setup();
}

/** PATCH の本文だけを取り出す（写真などの別リクエストは無視する） */
function patchBodies(fetchFn: ReturnType<typeof vi.fn>) {
  return fetchFn.mock.calls
    .filter((c) => (c[1] as RequestInit | undefined)?.method === "PATCH")
    .map((c) => JSON.parse(String((c[1] as RequestInit).body)));
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("タイトル・著者の編集", () => {
  it("タイトルを直すと保存され、画面にも出る", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    const user = setup();

    await user.click(screen.getByRole("button", { name: "タイトル メタ思考 を変更" }));
    const input = screen.getByLabelText("タイトル");
    await user.clear(input);
    await user.type(input, "メタ思考（改訂版）{Enter}");

    await waitFor(() => expect(patchBodies(fetchFn)).toContainEqual({ title: "メタ思考（改訂版）" }));
    expect(screen.getByRole("button", { name: /メタ思考（改訂版）/ })).toBeTruthy();
  });

  it("タイトルを空にしても保存しない（本が名無しになるため）", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    const user = setup();

    await user.click(screen.getByRole("button", { name: "タイトル メタ思考 を変更" }));
    const input = screen.getByLabelText("タイトル");
    await user.clear(input);
    await user.keyboard("{Enter}");

    expect(patchBodies(fetchFn)).toEqual([]);
    expect(screen.getByLabelText("タイトル"), "編集欄は開いたまま").toBeTruthy();
  });

  it("空のまま外をタップしたら元の題に戻す（編集欄に閉じ込めない）", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    const user = setup();

    await user.click(screen.getByRole("button", { name: "タイトル メタ思考 を変更" }));
    await user.clear(screen.getByLabelText("タイトル"));
    await user.tab();

    await waitFor(() => expect(screen.getByRole("button", { name: "タイトル メタ思考 を変更" })).toBeTruthy());
    expect(patchBodies(fetchFn)).toEqual([]);
  });

  it("著者は空にできる", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    const user = setup();

    await user.click(screen.getByRole("button", { name: "著者 澤円 を変更" }));
    await user.clear(screen.getByLabelText("著者"));
    await user.keyboard("{Enter}");

    await waitFor(() => expect(patchBodies(fetchFn)).toContainEqual({ author: null }));
  });

  it("保存に失敗したら元の値に戻す", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    const user = setup();

    await user.click(screen.getByRole("button", { name: "著者 澤円 を変更" }));
    const input = screen.getByLabelText("著者");
    await user.clear(input);
    await user.type(input, "別人{Enter}");

    await waitFor(() => expect(screen.getByRole("button", { name: "著者 澤円 を変更" })).toBeTruthy());
  });
});

describe("表紙の選択", () => {
  it("タイトルと著者で検索し、候補から選んで保存する", async () => {
    const cover = "https://books.google.com/books/content?id=1";
    const fetchFn = vi.fn(async (url: string) =>
      String(url).includes("/api/books/search")
        ? new Response(JSON.stringify([{ coverUrl: cover }, { coverUrl: "" }]), { status: 200 })
        : new Response("{}", { status: 200 })
    );
    vi.stubGlobal("fetch", fetchFn);
    const user = setup();

    await user.click(screen.getByRole("button", { name: "表紙を設定" }));
    await screen.findByRole("dialog", { name: "表紙を選ぶ" });

    const searchCall = fetchFn.mock.calls.find((c) => String(c[0]).includes("/api/books/search"));
    expect(decodeURIComponent(String(searchCall?.[0]))).toContain("メタ思考 澤円");

    // coverUrl が空の候補は並べない
    const choices = await screen.findAllByRole("button", { name: "この表紙にする" });
    expect(choices).toHaveLength(1);

    await user.click(choices[0]);
    await waitFor(() => expect(patchBodies(fetchFn)).toContainEqual({ coverUrl: cover }));
  });

  it("見つからなければその旨を出す", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).includes("/api/books/search")
        ? new Response("[]", { status: 200 })
        : new Response("{}", { status: 200 })
    ));
    const user = setup();

    await user.click(screen.getByRole("button", { name: "表紙を設定" }));
    expect(await screen.findByText(/表紙が見つかりませんでした/)).toBeTruthy();
  });
});
