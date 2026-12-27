import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  // 認証リダイレクトの対象から外すもの:
  //  - offline.html … Service Worker がオフライン時に出す静的ページ
  //    （/login に飛ぶとキャッシュできない）
  //  - fonts … 自前ホストした書体。ログイン画面でも使うため
  //    認証の有無にかかわらず配信する必要がある
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons|fonts|manifest.json|sw.js|offline.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)"],
};
