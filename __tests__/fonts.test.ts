import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";

/**
 * 書体を同梱している理由と、その前提を守るための検査。
 *
 * next/font/google はビルドのたびに Google Fonts から 124 個の
 * woff2 を取りに行き、失敗するとビルドごと落ちていた
 * （ローカルで 6 回に 1 回）。同梱に切り替えて外部依存を無くした。
 */
const css = readFileSync("app/fonts.css", "utf8");
const layout = readFileSync("app/layout.tsx", "utf8");
const globals = readFileSync("app/globals.css", "utf8");
const proxy = readFileSync("proxy.ts", "utf8");
const FONT_DIR = "public/fonts/noto-sans-jp";

describe("書体の同梱", () => {
  it("ビルド時に外部へ取りに行かない", () => {
    expect(layout, "next/font/google が残っている").not.toContain("next/font/google");
    expect(css.match(/src:\s*url\(https?:/g), "外部 URL を参照している").toBeNull();
  });

  it("参照しているファイルがすべて存在する", () => {
    const referenced = [...css.matchAll(/url\(\/fonts\/noto-sans-jp\/([^)]+)\)/g)].map((m) => m[1]);
    expect(referenced.length).toBeGreaterThan(100);

    const onDisk = new Set(readdirSync(FONT_DIR));
    const missing = [...new Set(referenced)].filter((f) => !onDisk.has(f));
    expect(missing, `同梱されていないファイル: ${missing.slice(0, 3).join(", ")}`).toEqual([]);
  });

  it("ファイルが壊れていない（woff2 の署名）", () => {
    const files = readdirSync(FONT_DIR);
    expect(files.length).toBeGreaterThan(100);
    const broken = files.filter((f) => {
      const buf = readFileSync(`${FONT_DIR}/${f}`);
      return buf.subarray(0, 4).toString() !== "wOF2" || statSync(`${FONT_DIR}/${f}`).size === 0;
    });
    expect(broken).toEqual([]);
  });

  it("必要なウェイトが揃っている", () => {
    for (const w of [400, 500, 700]) {
      expect(css, `weight ${w} が無い`).toContain(`font-weight: ${w}`);
    }
  });

  it("unicode-range を残している（必要な範囲だけ取得させるため）", () => {
    // 外すと日本語ページで全ファイルを落とすことになる
    expect((css.match(/unicode-range:/g) ?? []).length).toBeGreaterThan(100);
  });

  it("読み込み中も文字が見えるようにする", () => {
    expect(css).toContain("font-display: swap");
  });
});

describe("書体の結線", () => {
  it("既定の書体として設定されている", () => {
    expect(globals).toContain("--font-sans");
    expect(globals).toContain("Noto Sans JP");
  });

  it("日本語の代替書体を用意している", () => {
    // 取得前やファイル欠損時に豆腐にならないように
    expect(globals).toMatch(/Hiragino|Yu Gothic|Meiryo/);
  });

  it("認証の対象から外してある（ログイン画面でも使うため）", () => {
    // 外し忘れると未ログイン時に /login へリダイレクトされて書体が落ちる
    expect(proxy).toContain("fonts");
    expect(proxy).toContain("woff2");
  });
});
