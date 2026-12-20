// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderApp } from "./test-utils";
import QuotesTab from "@/components/quotes/QuotesTab";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const quote = {
  id: "aaaaaaaa-1111-4111-8111-111111111111",
  text: "引用の本文", pageNumber: null, chapter: null, memo: null,
  isFavorite: false, createdAt: new Date("2026-01-01"), tags: [],
};

/** 応答を保留できる fetch。押した直後の画面を観察するために使う */
function deferredFetch() {
  let release!: (ok: boolean) => void;
  const pending = new Promise<boolean>((r) => { release = r; });
  const fn = vi.fn(async () => {
    const ok = await pending;
    return new Response(ok ? "{}" : "", { status: ok ? 200 : 500 });
  });
  return { fn, release };
}

const favButton = () => screen.getByRole("button", { name: "お気に入り" });

beforeEach(() => { sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("お気に入りの切り替え", () => {
  it("応答を待たずに見た目が変わる", async () => {
    const { fn, release } = deferredFetch();
    vi.stubGlobal("fetch", fn);
    const user = userEvent.setup();
    renderApp(<QuotesTab bookId="b" initialQuotes={[quote]} initialTags={[]} />);

    expect(favButton().getAttribute("aria-pressed")).toBe("false");
    await user.click(favButton());
    // サーバーはまだ返していない
    expect(favButton().getAttribute("aria-pressed"), "応答待ちで止まっている").toBe("true");

    release(true);
  });

  it("失敗したら元に戻して知らせる", async () => {
    const { fn, release } = deferredFetch();
    vi.stubGlobal("fetch", fn);
    const user = userEvent.setup();
    renderApp(<QuotesTab bookId="b" initialQuotes={[quote]} initialTags={[]} />);

    await user.click(favButton());
    expect(favButton().getAttribute("aria-pressed")).toBe("true");

    release(false);
    await waitFor(() => expect(favButton().getAttribute("aria-pressed")).toBe("false"));
    expect((await screen.findByRole("alert")).textContent).toContain("お気に入り");
  });

  it("成功したらそのまま残る", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const user = userEvent.setup();
    renderApp(<QuotesTab bookId="b" initialQuotes={[quote]} initialTags={[]} />);

    await user.click(favButton());
    await new Promise((r) => setTimeout(r, 30));
    expect(favButton().getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("引用の編集", () => {
  it("保存を待たずに閉じて反映される", async () => {
    const { fn, release } = deferredFetch();
    vi.stubGlobal("fetch", fn);
    const user = userEvent.setup();
    renderApp(<QuotesTab bookId="b" initialQuotes={[quote]} initialTags={[]} />);

    await user.click(screen.getByRole("button", { name: "引用を編集" }));
    const field = await screen.findByRole("textbox", { name: "引用する本文" });
    await user.clear(field);
    await user.type(field, "直した本文");
    await user.click(screen.getByRole("button", { name: "保存" }));

    // 応答前にシートが閉じ、一覧に反映されている
    expect(screen.queryByRole("dialog", { name: "引用を編集" })).toBeNull();
    expect(screen.getByText("直した本文")).toBeTruthy();

    release(true);
  });

  it("失敗したら編集に戻して内容を残す", async () => {
    const { fn, release } = deferredFetch();
    vi.stubGlobal("fetch", fn);
    const user = userEvent.setup();
    renderApp(<QuotesTab bookId="b" initialQuotes={[quote]} initialTags={[]} />);

    await user.click(screen.getByRole("button", { name: "引用を編集" }));
    const field = await screen.findByRole("textbox", { name: "引用する本文" });
    await user.clear(field);
    await user.type(field, "直した本文");
    await user.click(screen.getByRole("button", { name: "保存" }));

    release(false);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "引用を編集" }), "編集に戻っていない").not.toBeNull();
    });
    expect(screen.getByText("引用の本文"), "元の内容に戻っていない").toBeTruthy();
    expect((await screen.findByRole("alert")).textContent).toContain("保存できませんでした");
  });
});
