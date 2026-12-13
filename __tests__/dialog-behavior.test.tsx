// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderApp } from "./test-utils";
import userEvent from "@testing-library/user-event";
import PhotosTab from "@/components/photos/PhotosTab";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("browser-image-compression", () => ({ default: async (f: File) => f }));

const photo = {
  id: "11111111-1111-4111-8111-111111111111",
  url: "https://x.supabase.co/storage/v1/object/sign/book-photos/u/b/p.jpg?token=T",
  caption: "メモ", extractedText: null, createdAt: new Date("2026-01-01"),
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () =>
    new Response(JSON.stringify([photo]), { headers: { "content-type": "application/json" } })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function openModal(user: ReturnType<typeof userEvent.setup>) {
  renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
  await user.click(screen.getByRole("button", { name: "メモを開く" }));
  return screen.findByRole("dialog", { name: "写真の詳細" });
}

async function openFullscreen(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await openModal(user);
  await user.click(dialog.querySelector("img.cursor-zoom-in") as HTMLElement);
  return screen.findByRole("dialog", { name: "写真を拡大表示" });
}

describe("Escape の扱い", () => {
  it("単独のモーダルは Escape で閉じる", async () => {
    const user = userEvent.setup();
    await openModal(user);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "写真の詳細" })).toBeNull();
  });

  it("重なっているときは一番手前だけが閉じる", async () => {
    const user = userEvent.setup();
    await openFullscreen(user);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "写真を拡大表示" })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "写真の詳細" }), "背面まで閉じている").not.toBeNull();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "写真の詳細" })).toBeNull();
  });
});

describe("フォーカスの扱い", () => {
  it("開いたらモーダルにフォーカスが移る", async () => {
    const user = userEvent.setup();
    const dialog = await openModal(user);
    expect(document.activeElement).toBe(dialog);
  });

  it("Tab はモーダルの中で循環し、外へ出ない", async () => {
    const user = userEvent.setup();
    const dialog = await openModal(user);

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('button, a[href], input, textarea, [tabindex]:not([tabindex="-1"])')
    );
    expect(focusables.length).toBeGreaterThan(1);

    // 一周ぶん Tab を押しても、常にモーダルの内側に留まる
    for (let i = 0; i < focusables.length + 2; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement), `${i + 1}回目でモーダルの外に出た`).toBe(true);
    }
  });

  it("Shift+Tab でも外に出ない", async () => {
    const user = userEvent.setup();
    const dialog = await openModal(user);
    for (let i = 0; i < 3; i++) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it("閉じると元のフォーカス位置へ戻る", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    const trigger = screen.getByRole("button", { name: "メモを開く" });
    trigger.focus();
    await user.click(trigger);
    await screen.findByRole("dialog", { name: "写真の詳細" });

    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
  });
});

describe("背面のスクロール固定", () => {
  it("開いている間は固定し、すべて閉じたら戻す", async () => {
    const user = userEvent.setup();
    await openFullscreen(user);
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(document, { key: "Escape" }); // 拡大を閉じる
    expect(document.body.style.overflow, "背面がまだ開いているのに解除されている").toBe("hidden");

    fireEvent.keyDown(document, { key: "Escape" }); // 詳細も閉じる
    expect(document.body.style.overflow).toBe("");
  });
});
