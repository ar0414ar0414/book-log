// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import BooksShelf from "@/components/books/BooksShelf";
import type { BookListItem } from "@/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

function book(p: Partial<BookListItem>): BookListItem {
  return {
    id: p.title ?? "x", title: "本", author: null, coverUrl: null, genre: null,
    status: "done", rating: null, startedAt: null, finishedAt: null,
    currentPage: null, pageCount: null,
    createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-01"), ...p,
  } as BookListItem;
}

const books = [
  book({ id: "1", title: "デザインの本", author: "やまだ" }),
  book({ id: "2", title: "ＴｙｐｅＳｃｒｉｐｔ入門", author: "Tanaka" }),
  book({ id: "3", title: "料理のきほん", author: null }),
];

afterEach(cleanup);

async function search(term: string) {
  const user = userEvent.setup();
  render(<BooksShelf books={books} initialViewMode="list" initialSortKey="createdAt_desc" />);
  await user.click(screen.getByRole("button", { name: "本棚を検索" }));
  await user.type(screen.getByRole("textbox", { name: "タイトル・著者で検索" }), term);
  return user;
}

describe("本棚の検索（日本語でも当たる）", () => {
  it("ひらがなで入力してカタカナの書名に当たる", async () => {
    await search("でざいん");
    expect(screen.getByText("デザインの本")).toBeTruthy();
    expect(screen.queryByText("料理のきほん")).toBeNull();
  });

  it("カタカナで入力してひらがなの書名に当たる", async () => {
    await search("キホン");
    expect(screen.getByText("料理のきほん")).toBeTruthy();
  });

  it("半角で入力して全角の書名に当たる", async () => {
    await search("TypeScript");
    expect(screen.getByText("ＴｙｐｅＳｃｒｉｐｔ入門")).toBeTruthy();
  });

  it("大文字小文字を問わず著者名に当たる", async () => {
    await search("tanaka");
    expect(screen.getByText("ＴｙｐｅＳｃｒｉｐｔ入門")).toBeTruthy();
  });

  it("関係ない語では何も出ない", async () => {
    await search("みつからないはず");
    expect(screen.queryByText("デザインの本")).toBeNull();
    expect(screen.queryByText("料理のきほん")).toBeNull();
  });
});
