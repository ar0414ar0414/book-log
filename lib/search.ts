/**
 * 日本語の絞り込み用に文字列をそろえる。
 *
 * 素の toLowerCase().includes() では、英字の大小しか吸収できない。
 * 日本語では次が一致せず、探しているものが出てこない:
 *   「ホン」と「ほん」 / 「ＡＢＣ」と「ABC」 / 「ﾊﾞ」と「バ」
 */
export function normalizeForSearch(input: string): string {
  return (
    input
      // 全角英数・半角カナ・濁点の合成をそろえる
      .normalize("NFKC")
      .toLowerCase()
      // カタカナをひらがなへ寄せる（長音「ー」はそのまま）
      .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
      .trim()
  );
}

/** 正規化済みの候補のどれかに、正規化した検索語が含まれるか */
export function matchesNormalized(normalizedHaystacks: string[], normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  return normalizedHaystacks.some((h) => h.includes(normalizedQuery));
}
