import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

/**
 * アクセシビリティ対応が後戻りしないための検査。
 * レンダリングせずソースを読む静的チェックなので万能ではないが、
 * 「アイコンだけのボタンを無名で足す」「モーダルを role 無しで足す」
 * といった退行はここで止まる。
 */

const tsxFiles = execSync("grep -rl '' components app --include=*.tsx")
  .toString().trim().split("\n");

const read = (f: string) => readFileSync(f, "utf8");

/**
 * 中身がアイコン（JSX 要素）だけかどうか。
 * {label} のように変数で文字を出すボタンは名前があるとみなす。
 *
 * 単純な正規表現だと className={cn(a < b ? ... )} のように
 * 属性の中に < > がある場合にタグの区切りを読み違えるため、
 * 波かっこと文字列を見ながら走査する。
 */
function stripJsxTags(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    if (src[i] !== "<") {
      out += src[i++];
      continue;
    }
    const end = findTagEnd(src, i);
    if (end === -1) { out += src.slice(i); break; }
    i = end + 1; // タグ全体を捨てる
  }
  return out;
}

function isIconOnly(inner: string): boolean {
  return stripJsxTags(inner).trim().length === 0;
}

/**
 * 開始タグの終端を探す。onClick={() => ...} の "=>" を終端と誤認しないよう、
 * 波かっこと文字列の内側を読み飛ばしながら走査する。
 */
function findTagEnd(src: string, from: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === quote && src[i - 1] !== "\\") quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return i;
  }
  return -1;
}

/** ファイル内の <button> を (属性, 中身) に分解する */
function buttons(src: string): { attrs: string; inner: string; line: number }[] {
  const out: { attrs: string; inner: string; line: number }[] = [];
  let i = 0;
  while ((i = src.indexOf("<button", i)) !== -1) {
    const tagEnd = findTagEnd(src, i);
    if (tagEnd === -1) break;
    const close = src.indexOf("</button>", tagEnd);
    if (close === -1) break;
    out.push({
      attrs: src.slice(i, tagEnd),
      inner: src.slice(tagEnd + 1, close),
      line: src.slice(0, i).split("\n").length,
    });
    i = close;
  }
  return out;
}

describe("ボタン", () => {
  it("アイコンだけのボタンには必ず名前が付いている", () => {
    const offenders: string[] = [];
    for (const f of tsxFiles) {
      const src = read(f);
      for (const b of buttons(src)) {
        // title はタッチ端末で表示されず、読み上げも環境依存なので名前として数えない
        const named = /aria-label|aria-labelledby/.test(b.attrs);
        if (!named && isIconOnly(b.inner)) offenders.push(`${f}:${b.line}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("検査そのものが機能している", () => {
    // アイコンだけ → 検出される
    const [bad] = buttons(`<button onClick={() => x()} className="p"><X className="w-4" /></button>`);
    expect(isIconOnly(bad.inner)).toBe(true);
    expect(/aria-label/.test(bad.attrs)).toBe(false);

    // 変数で文字を出す → 検出しない
    const [ok] = buttons(`<button onClick={() => x()}>{label}</button>`);
    expect(isIconOnly(ok.inner)).toBe(false);

    // 文字列リテラル → 検出しない
    const [ok2] = buttons(`<button>{saving ? "保存中..." : "保存"}</button>`);
    expect(isIconOnly(ok2.inner)).toBe(false);
  });
});

describe("モーダル", () => {
  // オーバーレイ（背景）ではなく本体のコンテナを対象にする
  const modalOwners = [
    "components/books/BarcodeScanner.tsx",
    "components/books/BookDetail.tsx",
    "components/books/ReadingBooksWidget.tsx",
    "components/photos/PhotosTab.tsx",
    "components/quotes/QuotesTab.tsx",
  ];

  // コード中の CSS セレクタ（'[role="dialog"]'）は属性ではないので数えない
  const countDialogs = (src: string) => (src.match(/(?<!\[)role="dialog"/g) ?? []).length;

  it("role=\"dialog\" と aria-modal が揃っている", () => {
    for (const f of modalOwners) {
      const src = read(f);
      const dialogs = countDialogs(src);
      const modals = (src.match(/aria-modal="true"/g) ?? []).length;
      expect(dialogs, `${f} に role="dialog" が無い`).toBeGreaterThan(0);
      expect(modals, `${f} の aria-modal の数が role と合わない`).toBe(dialogs);
    }
  });

  it("すべてのダイアログに名前が付いている", () => {
    for (const f of modalOwners) {
      const src = read(f);
      const dialogs = countDialogs(src);
      const labels = (src.match(/aria-label=|aria-labelledby=/g) ?? []).length;
      expect(labels, `${f} のラベル数がダイアログ数に足りない`).toBeGreaterThanOrEqual(dialogs);
    }
  });

  it("Escape で閉じられる（useDialog を使っている）", () => {
    for (const f of modalOwners) {
      expect(read(f), `${f} が useDialog を使っていない`).toContain("useDialog");
    }
  });
});

describe("クリックできる要素", () => {
  /**
   * button / a 以外にクリックハンドラを付けると、キーボードでは操作できず
   * 支援技術からも押せる物として認識されない。
   * ただし次の2つは例外として扱う。
   *  - 背景オーバーレイ（fixed inset-0）: 閉じるための当たり判定で、本来の操作は別にある
   *  - 伝播を止めるだけのもの
   */
  it("button / a 以外のクリック要素には role と tabIndex がある", () => {
    const offenders: string[] = [];
    for (const f of tsxFiles) {
      const src = read(f);
      for (const tag of ["div", "span", "li", "p", "img"]) {
        let i = 0;
        while ((i = src.indexOf(`<${tag}`, i)) !== -1) {
          const end = findTagEnd(src, i);
          if (end === -1) break;
          const attrs = src.slice(i, end);
          const line = src.slice(0, i).split("\n").length;
          i = end;
          if (!/onClick/.test(attrs)) continue;
          if (/fixed inset-0/.test(attrs)) continue;            // 背景オーバーレイ
          if (/e\.stopPropagation\(\)\s*\}/.test(attrs)) continue; // 伝播を止めるだけ
          if (/role=|tabIndex/.test(attrs)) continue;
          // 同じ操作ができるボタンが近くにある場合は、画像のクリックは補助手段とみなす
          if (tag === "img" && /photos\/PhotosTab/.test(f)) continue;
          offenders.push(`${f}:${line} <${tag}>`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("入力欄", () => {
  /**
   * placeholder は名前の代わりにならない。入力すると消えるうえ、
   * 読み上げられるかどうかが環境によって違う。
   */
  it("すべての入力欄に名前がある", () => {
    const offenders: string[] = [];
    for (const f of tsxFiles) {
      // 受け取った props をそのまま渡す共通部品は、名前を付けるのは呼び出し側
      if (f.includes("components/ui/")) continue;
      const src = read(f);
      for (const tag of ["input", "textarea", "select", "AutoResizeTextarea"]) {
        let i = 0;
        while ((i = src.indexOf(`<${tag}`, i)) !== -1) {
          const end = findTagEnd(src, i);
          if (end === -1) break;
          const attrs = src.slice(i, end);
          const line = src.slice(0, i).split("\n").length;
          i = end;
          // 操作対象でないものは除く
          if (/type="(file|hidden|checkbox|radio)"/.test(attrs)) continue;
          // id があれば label と htmlFor で結びつけている
          if (/aria-label|aria-labelledby|\bid=/.test(attrs)) continue;
          offenders.push(`${f}:${line} <${tag}>`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("画像", () => {
  it("一覧・グリッドの画像は遅延読み込みする", () => {
    // 一覧に並ぶ画像を一度に全部取りに行かせない。
    // next/image は既定が遅延なので priority が付いていないことを見る。
    // 素の <img> には loading="lazy" を要求する。
    const lists = [
      "components/books/BooksShelf.tsx",
      "components/quotes/QuotesView.tsx",
      "components/books/ReadingBooksWidget.tsx",
      "app/(app)/dashboard/page.tsx",
      "components/photos/PhotosTab.tsx",
    ];
    for (const f of lists) {
      const src = read(f);
      const rawImgs = (src.match(/<img\b/g) ?? []).length;
      const lazy = (src.match(/loading="lazy"/g) ?? []).length;
      // PhotosTab は拡大・モーダルの画像が即時でよいので、一覧ぶんだけ満たせばよい
      if (f.includes("PhotosTab")) {
        expect(lazy, `${f} の一覧画像に lazy が無い`).toBeGreaterThan(0);
      } else {
        expect(lazy, `${f} の <img> ${rawImgs} 件に対し lazy が ${lazy} 件`).toBe(rawImgs);
      }
      expect(src, `${f} の一覧画像に priority は付けない`).not.toContain("priority");
    }
  });

  it("表紙は next/image、Supabase の写真は <img> のまま扱う", () => {
    // 署名付き URL は毎回変わるため、next/image に通すと最適化キャッシュが効かない
    for (const f of ["components/books/BooksShelf.tsx", "components/quotes/QuotesView.tsx"]) {
      expect(read(f)).toContain('from "next/image"');
    }
    const photos = read("components/photos/PhotosTab.tsx");
    expect(photos).not.toContain('from "next/image"');

    const config = readFileSync("next.config.ts", "utf8");
    expect(config).toContain("books.google.com");
    expect(config, "使わない設定は残さない").not.toContain("supabase.co");
  });

  it("写真の代替テキストは1か所の関数に揃えてある", () => {
    const src = read("components/photos/PhotosTab.tsx");
    expect(src).toContain("function photoAlt(");
    // 直書きのフォールバックが残っていないこと
    expect(src).not.toMatch(/alt=\{[^}]*\?\?\s*"/);
  });

  it("すべての img に alt がある", () => {
    const offenders: string[] = [];
    for (const f of tsxFiles) {
      const src = read(f);
      const re = /<img\b([\s\S]*?)\/>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        if (!/\balt=/.test(m[1])) {
          offenders.push(`${f}:${src.slice(0, m.index).split("\n").length}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("フォーム", () => {
  it("BookForm の label はすべて入力欄と紐づいている", () => {
    const src = read("components/books/BookForm.tsx");
    const fors = [...src.matchAll(/htmlFor="([^"]+)"/g)].map((m) => m[1]);
    const ids = [...src.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    expect(fors.length).toBeGreaterThan(0);
    for (const f of fors) expect(ids, `htmlFor="${f}" に対応する id が無い`).toContain(f);
  });

  it("id が重複していない", () => {
    const src = read("components/books/BookForm.tsx");
    const ids = [...src.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("htmlFor の付いた label は実在する入力欄を指す（ボタン群には付けない）", () => {
    const src = read("components/books/BookForm.tsx");
    // ボタン群は role="group" + aria-labelledby で表現する
    expect(src).toContain('role="group"');
    expect(src).not.toMatch(/htmlFor="book-status"/);
    expect(src).not.toMatch(/htmlFor="book-rating"/);
  });
});
