// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderApp } from "./test-utils";
import PhotosTab from "@/components/photos/PhotosTab";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("browser-image-compression", () => ({ default: async (f: File) => f }));

const photos = [
  { id: "aaaaaaaa-1111-4111-8111-111111111111", url: "https://x/1.jpg", caption: "1枚目", extractedText: null, createdAt: new Date("2026-01-01") },
  { id: "bbbbbbbb-2222-4222-8222-222222222222", url: "https://x/2.jpg", caption: "2枚目", extractedText: null, createdAt: new Date("2026-01-02") },
  { id: "cccccccc-3333-4333-8333-333333333333", url: "https://x/3.jpg", caption: "3枚目", extractedText: null, createdAt: new Date("2026-01-03") },
];

let patched: { url: string; body: unknown }[] = [];
beforeEach(() => {
  patched = [];
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "PATCH") {
      patched.push({ url: String(input), body: JSON.parse(String(init.body)) });
      return new Response("{}", { status: 200 });
    }
    return new Response(JSON.stringify(photos), { headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function openFirst() {
  const user = userEvent.setup();
  renderApp(<PhotosTab bookId="b" initialPhotos={photos} onOcrToQuote={() => {}} />);
  await user.click(screen.getByRole("button", { name: "1枚目を開く" }));
  await screen.findByRole("dialog", { name: "写真の詳細" });
  return user;
}
const shown = () => (screen.getByRole("dialog", { name: "写真の詳細" })
  .querySelector("img.cursor-zoom-in") as HTMLImageElement).getAttribute("alt");

describe("写真を閉じずに次へ進める", () => {
  it("次の写真へ移動できる", async () => {
    const user = await openFirst();
    expect(shown()).toBe("1枚目");
    await user.click(screen.getByRole("button", { name: "次の写真" }));
    expect(shown()).toBe("2枚目");
  });

  it("前の写真へ戻れる", async () => {
    const user = await openFirst();
    await user.click(screen.getByRole("button", { name: "次の写真" }));
    await user.click(screen.getByRole("button", { name: "前の写真" }));
    expect(shown()).toBe("1枚目");
  });

  it("移動してもモーダルは開いたまま", async () => {
    const user = await openFirst();
    await user.click(screen.getByRole("button", { name: "次の写真" }));
    expect(screen.getByRole("dialog", { name: "写真の詳細" })).toBeTruthy();
  });

  it("端では移動できない", async () => {
    const user = await openFirst();
    expect(screen.getByRole("button", { name: "前の写真" })).toHaveProperty("disabled", true);
    await user.click(screen.getByRole("button", { name: "次の写真" }));
    await user.click(screen.getByRole("button", { name: "次の写真" }));
    expect(shown()).toBe("3枚目");
    expect(screen.getByRole("button", { name: "次の写真" })).toHaveProperty("disabled", true);
  });

  it("何枚目か分かる", async () => {
    const user = await openFirst();
    const dialog = screen.getByRole("dialog", { name: "写真の詳細" });
    expect(dialog.textContent).toContain("1 / 3");
    await user.click(screen.getByRole("button", { name: "次の写真" }));
    expect(dialog.textContent).toContain("2 / 3");
  });

  it("左右キーでも移動できる", async () => {
    const user = await openFirst();
    await user.keyboard("{ArrowRight}");
    expect(shown()).toBe("2枚目");
    await user.keyboard("{ArrowLeft}");
    expect(shown()).toBe("1枚目");
  });

  it("写真が1枚だけなら移動を出さない", async () => {
    // マウント時にサーバーから取り直すので、そちらも1枚にそろえる
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify([photos[0]]), { headers: { "content-type": "application/json" } })));
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photos[0]]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "1枚目を開く" }));
    await screen.findByRole("dialog", { name: "写真の詳細" });
    expect(screen.queryByRole("button", { name: "次の写真" })).toBeNull();
    expect(screen.queryByRole("button", { name: "前の写真" })).toBeNull();
  });
});

describe("移動したときのキャプション", () => {
  it("書きかけのキャプションを保存してから移動する", async () => {
    const user = await openFirst();
    const field = screen.getByRole("textbox", { name: "この写真のメモ" }) as HTMLTextAreaElement;
    await user.clear(field);
    await user.type(field, "書きかけ");
    await user.click(screen.getByRole("button", { name: "次の写真" }));

    await waitFor(() => {
      expect(patched.some((p) => p.url.includes(photos[0].id)), "移動前の内容が保存されていない").toBe(true);
    });
    expect((patched.find((p) => p.url.includes(photos[0].id))!.body as { caption: string }).caption).toBe("書きかけ");
  });

  it("移動先のキャプションが表示される", async () => {
    const user = await openFirst();
    await user.click(screen.getByRole("button", { name: "次の写真" }));
    const field = screen.getByRole("textbox", { name: "この写真のメモ" }) as HTMLTextAreaElement;
    expect(field.value).toBe("2枚目");
  });
});
