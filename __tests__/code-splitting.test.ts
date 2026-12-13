import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * 何を遅延させ、何をさせないかの取り決め。
 * 「使うまで読み込まない」が基本だが、最初の描画に必要なものを
 * 遅らせると画面が空で出てしまうため、そこは静的のまま残す。
 */
const bookDetail = readFileSync("components/books/BookDetail.tsx", "utf8");
const photosTab = readFileSync("components/photos/PhotosTab.tsx", "utf8");
const bookForm = readFileSync("components/books/BookForm.tsx", "utf8");
const quotesView = readFileSync("components/quotes/QuotesView.tsx", "utf8");

describe("開くまで読み込まないもの", () => {
  it("写真タブと AI タブは遅延読み込み", () => {
    expect(bookDetail).toMatch(/dynamic\(\(\) => import\("@\/components\/photos\/PhotosTab"\)/);
    expect(bookDetail).toMatch(/dynamic\(\(\) => import\("@\/components\/ai\/AiChatTab"\)/);
  });

  it("タブ読み込み中の表示がある（空白にしない）", () => {
    expect(bookDetail).toContain("loading:");
    expect(bookDetail).toContain("TabLoading");
  });

  it("バーコード読取は遅延のまま", () => {
    expect(bookForm).toMatch(/dynamic\(\s*\(\) => import\("@\/components\/books\/BarcodeScanner"\)/);
  });

  it("画像圧縮はアップロードする瞬間に読み込む", () => {
    expect(photosTab).not.toMatch(/^import imageCompression/m);
    expect(photosTab).toContain('await import("browser-image-compression")');
  });
});

describe("最初の描画に必要なので遅延させないもの", () => {
  it("引用タブは既定のタブなので静的のまま", () => {
    // 遅延にすると本を開いた直後に中身が空になる
    expect(bookDetail).toMatch(/^import QuotesTab from/m);
  });

  it("react-markdown は引用本文そのものを描画するので静的のまま", () => {
    // 遅延にすると引用一覧が一瞬空になる
    expect(quotesView).toMatch(/^import ReactMarkdown from "react-markdown"/m);
  });
});
