// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import BookForm from "@/components/books/BookForm";
import { ToastProvider } from "@/components/ui/Toast";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); push.mockClear(); });

async function submitWith(response: Response) {
  vi.stubGlobal("fetch", vi.fn(async () => response));
  const user = userEvent.setup();
  // BookForm は検索の失敗を Toast で知らせるので Provider が要る
  render(<ToastProvider><BookForm /></ToastProvider>);
  await user.type(screen.getByLabelText("タイトル *"), "メタ思考");
  await user.click(screen.getByRole("button", { name: "登録する" }));
  return user;
}

describe("重複登録の案内", () => {
  it("すでに登録済みならその旨を表示する", async () => {
    await submitWith(new Response(
      JSON.stringify({ error: "duplicate_book", message: "「メタ思考」はすでに登録されています。", bookId: "abc" }),
      { status: 409, headers: { "content-type": "application/json" } }
    ));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("すでに登録されています");
  });

  it("登録済みの本へ移動できる", async () => {
    await submitWith(new Response(
      JSON.stringify({ error: "duplicate_book", message: "すでに登録されています。", bookId: "abc123" }),
      { status: 409, headers: { "content-type": "application/json" } }
    ));
    const link = await screen.findByRole("link", { name: "登録済みの本を開く" });
    expect(link.getAttribute("href")).toBe("/books/abc123");
  });

  it("重複では画面遷移しない", async () => {
    await submitWith(new Response(
      JSON.stringify({ error: "duplicate_book", message: "x", bookId: "abc" }),
      { status: 409, headers: { "content-type": "application/json" } }
    ));
    await screen.findByRole("alert");
    expect(push).not.toHaveBeenCalled();
  });

  it("理由が分からない失敗でも黙って終わらせない", async () => {
    await submitWith(new Response("", { status: 500 }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("登録できませんでした");
  });

  it("成功したら本の画面へ移動する", async () => {
    await submitWith(new Response(JSON.stringify({ id: "new-book" }), {
      status: 200, headers: { "content-type": "application/json" },
    }));
    expect(push).toHaveBeenCalledWith("/books/new-book");
  });
});

describe("サーバー側の取り決め", () => {
  const route = readFileSync("app/api/books/route.ts", "utf8");

  it("保存前に ISBN を正規化する（10桁と13桁を同一視するため）", () => {
    expect(route).toContain("isbnForStorage");
    expect(route).not.toContain("isbn: body.isbn");
  });

  it("同時登録でぶつかった場合も 409 で返す", () => {
    // 事前チェックと挿入の間に入り込まれても 500 にしない
    expect(route).toContain("isUniqueViolation");
    expect(route).toContain("23505");
  });

  it("ISBN が無い本は重複判定の対象にしない", () => {
    const sql = readFileSync("supabase/migrations/006_books_unique_isbn.sql", "utf8");
    expect(sql).toContain("WHERE isbn IS NOT NULL");
  });
});
