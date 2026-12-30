import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { parseNdlResponse, parseExtent, normalizeSubject, fetchNdlByIsbn } from "@/lib/ndl/search";

/**
 * 実際に NDL が返した XML を保存して検証する。
 * 自分で作った XML だと、実レスポンスの癖（同じタグ名で
 * xsi:type だけが違う dc:subject など）を取りこぼす。
 */
const real = (isbn: string) => readFileSync(`__tests__/fixtures/ndl-${isbn}.xml`, "utf8");

afterEach(() => vi.unstubAllGlobals());

describe("parseNdlResponse（実レスポンス）", () => {
  it("日本語の件名を取り出す（Google Books は英語か空）", () => {
    expect(parseNdlResponse(real("9784478117743"))?.subject).toBe("経営組織");
    expect(parseNdlResponse(real("9784479797937"))?.subject).toBe("人生訓"); // 原文は「人生訓--サラリーマン」
  });

  it("NDC 分類を取り出す", () => {
    expect(parseNdlResponse(real("9784478117743"))?.ndc).toBe("336.3");
  });

  it("件名と NDC を取り違えない（同じ dc:subject タグで属性だけが違う）", () => {
    const r = parseNdlResponse(real("9784478117743"))!;
    expect(r.subject).not.toMatch(/^\d/);       // 件名に分類番号が入っていない
    expect(r.ndc).toMatch(/^\d/);               // NDC は数字から始まる
    expect(r.subject).not.toBe("DH226");        // NDLC を拾っていない
  });

  it("ページ数と出版社を取り出す", () => {
    const r = parseNdlResponse(real("9784478117743"))!;
    expect(r.pageCount).toBe(319);
    expect(r.publisher).toBe("ダイヤモンド社");
  });

  it("見つからないときは null", () => {
    expect(parseNdlResponse(real("notfound"))).toBeNull();
  });

  it("壊れた入力でも落ちない", () => {
    for (const x of ["", "<rss>", "not xml at all"]) {
      expect(() => parseNdlResponse(x)).not.toThrow();
    }
  });
});

describe("normalizeSubject", () => {
  it.each([
    // 細目つきの標目は先頭だけ使う
    ["人生訓--サラリーマン", "人生訓"],
    // 同名の件名と区別するための限定語は落とす
    ["思考 (経営管理)", "思考"],
    ["思考（経営管理）", "思考"],
    // 普通の件名はそのまま
    ["経営組織", "経営組織"],
    ["問題解決", "問題解決"],
    // 括弧が途中にある場合は残す（限定語ではない）
    ["ＣＯＢＯＬ (コンピュータ言語) 入門", "ＣＯＢＯＬ (コンピュータ言語) 入門"],
    [null, null],
    ["", null],
    ["--", null],
  ])("%s → %s", (input, expected) => {
    expect(normalizeSubject(input)).toBe(expected);
  });
});

describe("parseExtent", () => {
  it.each([
    ["319p", 319],
    ["248p ; 19cm", 248],
    ["1,024p", 1024],
    ["", null],
    [null, null],
    ["19cm", null],
  ])("%s → %s", (input, expected) => {
    expect(parseExtent(input)).toBe(expected);
  });
});

describe("fetchNdlByIsbn", () => {
  it("取得して解釈する", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(real("9784478117743"))));
    expect((await fetchNdlByIsbn("9784478117743"))?.subject).toBe("経営組織");
  });

  it("通信が失敗しても例外を投げない（登録を止めない）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await fetchNdlByIsbn("9784478117743")).toBeNull();
  });

  it("エラー応答でも null", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    expect(await fetchNdlByIsbn("9784478117743")).toBeNull();
  });

  it("ISBN が空なら問い合わせない", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await fetchNdlByIsbn("")).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
