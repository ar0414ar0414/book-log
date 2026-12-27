/**
 * セッション切れ（401）を他の失敗と区別する。
 *
 * これまでは 401 も「保存できませんでした」で終わっており、
 * 何度やり直しても直らないのにログインし直せば良いことに
 * 気づけなかった。
 */
export const SESSION_EXPIRED_MESSAGE =
  "ログインの有効期限が切れました。ログインし直してください。";

export function isSessionExpired(res: Response): boolean {
  return res.status === 401;
}

/** 失敗したレスポンスから、利用者に出す文言を決める */
export async function failureMessage(res: Response, fallback: string): Promise<string> {
  if (isSessionExpired(res)) return SESSION_EXPIRED_MESSAGE;
  const data = await res.json().catch(() => null);
  return data?.message ?? fallback;
}
