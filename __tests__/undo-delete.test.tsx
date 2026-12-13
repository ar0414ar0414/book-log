// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderApp } from "./test-utils";
import PhotosTab from "@/components/photos/PhotosTab";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("browser-image-compression", () => ({ default: async (f: File) => f }));

const photo = {
  id: "11111111-1111-4111-8111-111111111111",
  url: "https://x.supabase.co/a.jpg?t=1",
  caption: "メモ", extractedText: null, createdAt: new Date("2026-01-01"),
};

let deleteCalls: string[] = [];
beforeEach(() => {
  deleteCalls = [];
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "DELETE") {
      deleteCalls.push(String(input));
      return new Response("{}", { status: 200 });
    }
    return new Response(JSON.stringify([photo]), { headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/**
 * 猶予時間そのものは pending-delete.test.tsx で検証している。
 * ここでは画面の見え方だけを確かめる。
 */
async function deletePhoto() {
  const user = userEvent.setup();
  renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
  await user.click(screen.getByRole("button", { name: "メモを開く" }));
  await screen.findByRole("dialog", { name: "写真の詳細" });
  await user.click(screen.getByRole("button", { name: "写真を削除" }));
  await user.click(await screen.findByRole("button", { name: "削除する" }));
  return user;
}

describe("写真の削除と取り消し", () => {
  it("削除すると一覧から消える", async () => {
    await deletePhoto();
    expect(screen.queryByRole("button", { name: "メモを開く" })).toBeNull();
  });

  it("取り消しを選べる", async () => {
    await deletePhoto();
    expect(await screen.findByRole("button", { name: "元に戻す" })).toBeTruthy();
  });

  it("押した直後はまだ消していない（猶予中）", async () => {
    await deletePhoto();
    expect(deleteCalls, "すぐ削除すると取り消せない").toEqual([]);
  });

  it("取り消すと一覧に戻る", async () => {
    const user = await deletePhoto();
    await user.click(await screen.findByRole("button", { name: "元に戻す" }));
    expect(await screen.findByRole("button", { name: "メモを開く" })).toBeTruthy();
  });

  it("取り消した写真は削除済みの印を外す（次に開いたとき消えないように）", async () => {
    const user = await deletePhoto();
    expect(JSON.parse(sessionStorage.getItem("folio_deleted_photos") ?? "[]")).toContain(photo.id);

    await user.click(await screen.findByRole("button", { name: "元に戻す" }));
    expect(JSON.parse(sessionStorage.getItem("folio_deleted_photos") ?? "[]")).not.toContain(photo.id);
  });
});
