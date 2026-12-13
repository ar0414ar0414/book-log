/**
 * ISBN の表記ゆれを吸収する。
 *
 * 同じ本でも ISBN-10（4479797939）と ISBN-13（9784479797939）の
 * 両方が流通しており、Google Books もどちらを返すか一定しない。
 * 文字列のまま比べると同じ本を二重登録できてしまうため、
 * ISBN-13 に揃えてから扱う。
 */

/** 数字と X 以外（ハイフン・空白など）を落とす */
function strip(raw: string): string {
  return raw.replace(/[^0-9Xx]/g, "").toUpperCase();
}

function isbn13CheckDigit(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return String((10 - (sum % 10)) % 10);
}

/**
 * ISBN-13 に正規化する。ISBN として解釈できない場合は null。
 * チェックディジットの検証まではしない（入力を弾きすぎないため）。
 */
export function normalizeIsbn(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = strip(raw);

  if (s.length === 13 && /^\d{13}$/.test(s)) return s;

  if (s.length === 10 && /^\d{9}[\dX]$/.test(s)) {
    const body = "978" + s.slice(0, 9);
    return body + isbn13CheckDigit(body);
  }

  return null;
}

/**
 * 保存する値。正規化できればそれを、できなければ入力をそのまま残す
 * （ISBN でない文字列を勝手に捨てない）。
 */
export function isbnForStorage(raw: string | null | undefined): string | null {
  const normalized = normalizeIsbn(raw);
  if (normalized) return normalized;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}
