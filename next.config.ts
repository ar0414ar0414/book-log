import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // 表紙画像のみ next/image で最適化する。
    // Supabase の写真は署名付き URL でリクエストのたびにクエリが変わり、
    // 最適化結果のキャッシュが毎回外れるため、素の <img> のまま扱う。
    remotePatterns: [
      { protocol: "https", hostname: "books.google.com" },
    ],
  },
  experimental: {
    staleTimes: {
      dynamic: 0,   // 動的ページを Router Cache に保持しない
      static: 300,  // 静的ページはデフォルトのまま
    },
  },
};

export default nextConfig;
