/**
 * 写真の上限。
 * Supabase 無料プランのストレージは 1GB。圧縮後でも 1 枚あたり
 * 1MB 近くになるため、気づかないうちに使い切らないよう歯止めを置く。
 */

/** 1ファイルの上限 */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** 1冊あたりの枚数 */
export const MAX_PHOTOS_PER_BOOK = 50;

/** 1ユーザーの合計容量。無料枠 1GB に対して余裕を残す */
export const MAX_TOTAL_BYTES = 500 * 1024 * 1024;

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Math.round(bytes / 1024 / 1024)}MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${bytes}B`;
}
