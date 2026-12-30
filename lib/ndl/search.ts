/**
 * 国立国会図書館サーチ（キー不要・無料）から書誌情報を引く。
 *
 * Google Books は日本語書籍のジャンルが英語で、空のことも多い
 * （手元の蔵書 14 冊中 5 冊が未設定だった）。NDL は日本語の件名と
 * NDC 分類を持っており、同じ 5 冊すべてで取得できた。
 *
 * 補助的な情報源なので、落ちてもアプリの動作は止めない。
 */

export interface NdlBookInfo {
  /** 日本語の件名。「経営組織」「問題解決」など */
  subject: string | null;
  /** 日本十進分類法。「336.3」など。将来の分類に使える */
  ndc: string | null;
  /** ページ数。NDL は「319p」の形で返す */
  pageCount: number | null;
  publisher: string | null;
}

const ENDPOINT = "https://ndlsearch.ndl.go.jp/api/opensearch";
const TIMEOUT_MS = 4000;

/** XML から最初の <item> を取り出す（複数版がある場合は先頭を使う） */
function firstItem(xml: string): string | null {
  const m = xml.match(/<item>([\s\S]*?)<\/item>/);
  return m ? m[1] : null;
}

/** 属性なしの要素だけを拾う。dc:subject は NDC 等と同じタグ名で属性だけが違う */
function plainValues(item: string, tag: string): string[] {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g");
  return [...item.matchAll(re)].map((m) => decode(m[1].trim())).filter(Boolean);
}

/** xsi:type で種別が指定されている値を拾う */
function typedValue(item: string, tag: string, type: string): string | null {
  const re = new RegExp(`<${tag}[^>]*xsi:type="${type}"[^>]*>([\\s\\S]*?)</${tag}>`);
  const m = item.match(re);
  return m ? decode(m[1].trim()) || null : null;
}

function decode(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/** 「319p」「319,5p」のような表記から数値を取り出す */
export function parseExtent(extent: string | null | undefined): number | null {
  if (!extent) return null;
  const m = extent.match(/(\d[\d,]*)\s*p/i);
  if (!m) return null;
  const n = parseInt(m[1].replace(/,/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * NDL の件名標目を、ジャンル表示に使える形にそろえる。
 *
 * 「人生訓--サラリーマン」は細目つきの標目、「思考 (経営管理)」の括弧は
 * 同名の件名と区別するための限定語で、どちらも蔵書のジャンルとしては
 * 冗長。先頭の標目だけ残す。
 */
export function normalizeSubject(subject: string | null): string | null {
  if (!subject) return null;
  const head = subject.split("--")[0].replace(/[（(][^）)]*[）)]\s*$/, "").trim();
  return head || null;
}

/** XML を NdlBookInfo に変換する。純粋関数なので単体で検証できる */
export function parseNdlResponse(xml: string): NdlBookInfo | null {
  const item = firstItem(xml);
  if (!item) return null;

  return {
    subject: normalizeSubject(plainValues(item, "dc:subject")[0] ?? null),
    ndc: typedValue(item, "dc:subject", "dcndl:NDC10") ?? typedValue(item, "dc:subject", "dcndl:NDC9"),
    pageCount: parseExtent(plainValues(item, "dc:extent")[0]),
    publisher: plainValues(item, "dc:publisher")[0] ?? null,
  };
}

/**
 * ISBN で引く。見つからない・失敗した場合は null。
 * 書籍登録を止めないよう、例外は投げない。
 */
export async function fetchNdlByIsbn(isbn: string): Promise<NdlBookInfo | null> {
  if (!isbn) return null;
  try {
    const res = await fetch(`${ENDPOINT}?isbn=${encodeURIComponent(isbn)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return parseNdlResponse(await res.text());
  } catch {
    // 補助的な情報源なので、落ちても登録は続行する
    return null;
  }
}
