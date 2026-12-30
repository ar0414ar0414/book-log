/**
 * 日本十進分類法（NDC）の第1桁を、画面に出せる名前に変える。
 *
 * NDL の件名は「経営組織」「人生訓」のように粒度が細かく、蔵書が
 * 数十冊あると統計のジャンル内訳が一冊ずつに散ってしまう。NDC なら
 * 10 分類に機械的にまとめられるので、内訳はこちらで数える。
 * 細かい件名は本の詳細に残しておく。
 */

const NDC_CLASSES: Record<string, string> = {
  "0": "総記",
  "1": "哲学・心理",
  "2": "歴史・地理",
  "3": "社会科学",
  "4": "自然科学",
  "5": "技術・工学",
  "6": "産業",
  "7": "芸術・スポーツ",
  "8": "言語",
  "9": "文学",
};

/** 「336.3」→「社会科学」。分類できないときは null */
export function ndcCategory(ndc: string | null | undefined): string | null {
  if (!ndc) return null;
  const head = ndc.trim().match(/^(\d)/);
  return head ? (NDC_CLASSES[head[1]] ?? null) : null;
}
