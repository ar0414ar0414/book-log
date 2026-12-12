import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import { fileURLToPath } from "node:url";

// Babel を使わない SWC 版を使う。@vitejs/plugin-react は @babel/core 8 を
// 要求し、依存ツリーの 7 系と衝突する。
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  test: {
    // 既定は node（純粋なロジック）。描画を伴うテストは各ファイル先頭の
    // "@vitest-environment jsdom" で切り替える
    environment: "node",
    include: ["__tests__/**/*.test.ts", "__tests__/**/*.test.tsx"],
  },
});
