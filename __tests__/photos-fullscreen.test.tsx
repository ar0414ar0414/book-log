// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { renderApp } from "./test-utils";
import userEvent from "@testing-library/user-event";
import PhotosTab from "@/components/photos/PhotosTab";

// next/navigation はテスト環境に無いので差し替える
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
// 画像圧縮はブラウザ API に依存するので使わない
vi.mock("browser-image-compression", () => ({ default: async (f: File) => f }));

const photo = {
  id: "11111111-1111-4111-8111-111111111111",
  url: "https://x.supabase.co/storage/v1/object/sign/book-photos/u/b/p.jpg?token=T",
  caption: "表紙のメモ",
  extractedText: null,
  createdAt: new Date("2026-01-01"),
};

beforeEach(() => {
  // マウント時の再取得
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([photo]), {
    headers: { "content-type": "application/json" },
  })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("写真の拡大表示", () => {
  it("一覧の写真をクリックすると詳細モーダルが開く", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);

    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));

    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "写真の詳細" })).toBeTruthy();
    });
  });

  it("モーダル内の画像をクリックすると拡大表示が開く", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);

    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    const dialog = await screen.findByRole("dialog", { name: "写真の詳細" });

    // モーダル内の画像（拡大のトリガー）
    const inner = dialog.querySelector("img.cursor-zoom-in") as HTMLElement;
    expect(inner, "モーダル内に拡大用の画像が無い").toBeTruthy();

    await user.click(inner);

    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "写真を拡大表示" })).toBeTruthy();
    });
  });
});

describe("撮影して保存した直後の写真", () => {
  it("アップロード直後の写真をクリック→拡大まで辿れる", async () => {
    const uploaded = {
      id: "22222222-2222-4222-8222-222222222222",
      url: "https://x.supabase.co/storage/v1/object/sign/book-photos/u/b/new.jpg?token=NEW",
      caption: null,
      extractedText: null,
      createdAt: new Date("2026-02-01"),
    };

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "POST" && url.includes("/api/photos")) {
        return new Response(JSON.stringify(uploaded), { headers: { "content-type": "application/json" } });
      }
      // マウント時の再取得は空
      return new Response(JSON.stringify([]), { headers: { "content-type": "application/json" } });
    }));

    const user = userEvent.setup();
    const { container } = renderApp(<PhotosTab bookId="b" initialPhotos={[]} onOcrToQuote={() => {}} />);

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput, "ファイル入力が無い").toBeTruthy();

    const file = new File(["dummy"], "photo.jpg", { type: "image/jpeg" });
    await user.upload(fileInput, file);

    // 一覧に追加される（キャプション無しなので既定の名前になる）
    await user.click(await screen.findByRole("button", { name: "本の写真を開く" }));

    const dialog = await screen.findByRole("dialog", { name: "写真の詳細" });
    const inner = dialog.querySelector("img.cursor-zoom-in") as HTMLElement;
    expect(inner, "モーダル内に拡大用の画像が無い").toBeTruthy();

    await user.click(inner);
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "写真を拡大表示" })).toBeTruthy();
    });
  });
});

describe("拡大表示の倍率", () => {
  it("拡大ボタンから拡大表示を開ける（モバイルでは cursor が見えないため）", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    await screen.findByRole("dialog", { name: "写真の詳細" });

    await user.click(screen.getByRole("button", { name: "写真を拡大する" }));
    expect(await screen.findByRole("dialog", { name: "写真を拡大表示" })).toBeTruthy();
  });

  it("最初は画面に合わせ、拡大するとはみ出すサイズになる", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    const dialog = await screen.findByRole("dialog", { name: "写真の詳細" });
    await user.click(dialog.querySelector("img.cursor-zoom-in") as HTMLElement);

    const viewer = await screen.findByRole("dialog", { name: "写真を拡大表示" });
    const big = viewer.querySelector("img") as HTMLImageElement;
    expect(big.className).toContain("max-w-full");

    await user.click(screen.getByRole("button", { name: "もっと拡大する" }));
    expect(big.className).toContain("max-w-none");
    expect(big.className).toContain("w-[250vw]");
  });

  it("画像をタップするたびに拡大と等倍が切り替わる（閉じてしまわない）", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    const dialog = await screen.findByRole("dialog", { name: "写真の詳細" });
    await user.click(dialog.querySelector("img.cursor-zoom-in") as HTMLElement);

    const viewer = await screen.findByRole("dialog", { name: "写真を拡大表示" });
    const big = viewer.querySelector("img") as HTMLImageElement;
    await user.click(big);
    expect(big.className).toContain("max-w-none");
    // 拡大表示は開いたまま
    expect(screen.getByRole("dialog", { name: "写真を拡大表示" })).toBeTruthy();

    await user.click(big);
    expect(big.className).toContain("max-w-full");
  });

  it("背景をタップすると閉じる", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    const dialog = await screen.findByRole("dialog", { name: "写真の詳細" });
    await user.click(dialog.querySelector("img.cursor-zoom-in") as HTMLElement);

    const viewer = await screen.findByRole("dialog", { name: "写真を拡大表示" });
    await user.click(viewer);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "写真を拡大表示" })).toBeNull();
    });
  });

  it("閉じると倍率は等倍に戻る", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    const dialog = await screen.findByRole("dialog", { name: "写真の詳細" });
    const trigger = dialog.querySelector("img.cursor-zoom-in") as HTMLElement;

    await user.click(trigger);
    await user.click(await screen.findByRole("button", { name: "もっと拡大する" }));
    await user.click(screen.getByRole("button", { name: "拡大表示を閉じる" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "写真を拡大表示" })).toBeNull();
    });

    await user.click(trigger);
    const reopened = await screen.findByRole("dialog", { name: "写真を拡大表示" });
    expect((reopened.querySelector("img") as HTMLImageElement).className).toContain("max-w-full");
  });
});

describe("拡大後の移動（パン）", () => {
  async function openViewer(user: ReturnType<typeof userEvent.setup>) {
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    const dialog = await screen.findByRole("dialog", { name: "写真の詳細" });
    await user.click(dialog.querySelector("img.cursor-zoom-in") as HTMLElement);
    return screen.findByRole("dialog", { name: "写真を拡大表示" });
  }

  it("指でのスクロール（パン）を禁止していない", async () => {
    const user = userEvent.setup();
    const viewer = await openViewer(user);
    const touchAction = (viewer as HTMLElement).style.touchAction;

    // touch-action: pinch-zoom だけだとパンが禁止され、拡大しても動かせなくなる
    expect(touchAction).not.toBe("pinch-zoom");
    expect(touchAction).not.toBe("none");
    expect(touchAction).toContain("pan-x");
    expect(touchAction).toContain("pan-y");
  });

  it("ピンチも引き続き許可されている", async () => {
    const user = userEvent.setup();
    const viewer = await openViewer(user);
    expect((viewer as HTMLElement).style.touchAction).toContain("pinch-zoom");
  });

  it("はみ出した部分へスクロールできる器になっている", async () => {
    const user = userEvent.setup();
    const viewer = await openViewer(user);
    expect(viewer.className).toContain("overflow-auto");
  });

  it("拡大すると画像が器より大きくなる（スクロールの余地ができる）", async () => {
    const user = userEvent.setup();
    const viewer = await openViewer(user);
    const big = viewer.querySelector("img") as HTMLImageElement;
    expect(big.className).toContain("max-w-full"); // 等倍では収まる

    await user.click(screen.getByRole("button", { name: "もっと拡大する" }));
    expect(big.className).toContain("w-[250vw]"); // 画面幅を超える
    expect(big.className).toContain("max-w-none");
  });
});

describe("一覧のキーボード操作", () => {
  it("写真はボタンとして認識され、名前が付いている", async () => {
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    expect(screen.getByRole("button", { name: "表紙のメモを開く" })).toBeTruthy();
  });

  it("キャプションが無い写真にも名前が付く", async () => {
    renderApp(<PhotosTab bookId="b" initialPhotos={[{ ...photo, caption: null }]} onOcrToQuote={() => {}} />);
    expect(screen.getByRole("button", { name: "本の写真を開く" })).toBeTruthy();
  });

  it("Tab でフォーカスでき、Enter で開ける", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);

    const item = screen.getByRole("button", { name: "表紙のメモを開く" });
    item.focus();
    expect(document.activeElement).toBe(item);

    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "写真の詳細" })).toBeTruthy();
  });

  it("スペースキーでも開ける", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    screen.getByRole("button", { name: "表紙のメモを開く" }).focus();
    await user.keyboard(" ");
    expect(await screen.findByRole("dialog", { name: "写真の詳細" })).toBeTruthy();
  });

  it("一覧の画像は装飾扱い（ボタン名と二重に読み上げられない）", () => {
    const { container } = renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    const img = container.querySelector("button img") as HTMLImageElement;
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("loading")).toBe("lazy");
  });
});

describe("OCR の送信内容", () => {
  it("保存済みの写真では画像を送らず photoId だけ送る", async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.body && typeof init.body === "string") {
        calls.push({ url, body: JSON.parse(init.body) });
      }
      if (url.includes("/api/ai/ocr")) {
        return new Response(JSON.stringify({ text: "抽出結果" }), { headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify([photo]), { headers: { "content-type": "application/json" } });
    }));

    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    await screen.findByRole("dialog", { name: "写真の詳細" });

    await user.click(screen.getByRole("button", { name: "AIでテキスト抽出" }));

    await waitFor(() => {
      expect(calls.some((c) => c.url.includes("/api/ai/ocr"))).toBe(true);
    });
    const ocr = calls.find((c) => c.url.includes("/api/ai/ocr"))!;
    const body = ocr.body as Record<string, unknown>;

    expect(body.photoId).toBe(photo.id);
    // 画像を往復させないのがこの変更の目的
    expect(body.imageBase64, "画像を送ってはいけない").toBeUndefined();
    expect(body.mimeType).toBeUndefined();
  });

  it("写真そのものを取得しにいかない", async () => {
    const fetched: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      fetched.push(url);
      if (url.includes("/api/ai/ocr")) {
        return new Response(JSON.stringify({ text: "x" }), { headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify([photo]), { headers: { "content-type": "application/json" } });
    }));

    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    await screen.findByRole("dialog", { name: "写真の詳細" });
    await user.click(screen.getByRole("button", { name: "AIでテキスト抽出" }));

    await waitFor(() => expect(fetched.some((u) => u.includes("/api/ai/ocr"))).toBe(true));
    expect(fetched.some((u) => u.includes("supabase.co")), "画像をダウンロードしている").toBe(false);
  });
});

describe("署名付き URL の期限切れ", () => {
  it("画像の読み込みに失敗したら URL を取り直す", async () => {
    const refreshed = { ...photo, url: `${photo.url}&fresh=1` };
    let listCalls = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/photos")) {
        listCalls++;
        return new Response(JSON.stringify([listCalls === 1 ? photo : refreshed]), {
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("[]", { headers: { "content-type": "application/json" } });
    }));

    const { container } = renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await waitFor(() => expect(listCalls).toBe(1)); // マウント時の取得

    const img = container.querySelector("button img") as HTMLImageElement;
    fireEvent.error(img); // 署名切れで 400 になった状況

    await waitFor(() => expect(listCalls).toBe(2));
    await waitFor(() => {
      const after = container.querySelector("button img") as HTMLImageElement;
      expect(after.getAttribute("src")).toContain("fresh=1");
    });
  });

  it("同じ写真で何度も取り直さない", async () => {
    let listCalls = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/photos")) {
        listCalls++;
        return new Response(JSON.stringify([photo]), { headers: { "content-type": "application/json" } });
      }
      return new Response("[]", { headers: { "content-type": "application/json" } });
    }));

    const { container } = renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await waitFor(() => expect(listCalls).toBe(1));

    const img = container.querySelector("button img") as HTMLImageElement;
    fireEvent.error(img);
    await waitFor(() => expect(listCalls).toBe(2));
    fireEvent.error(img);
    fireEvent.error(img);
    await new Promise((r) => setTimeout(r, 30));
    expect(listCalls, "再取得が繰り返されている").toBe(2);
  });

  it("拡大表示は selectedPhoto の URL を見る（差し替えが反映される）", async () => {
    const user = userEvent.setup();
    renderApp(<PhotosTab bookId="b" initialPhotos={[photo]} onOcrToQuote={() => {}} />);
    await user.click(screen.getByRole("button", { name: "表紙のメモを開く" }));
    const dialog = await screen.findByRole("dialog", { name: "写真の詳細" });
    await user.click(dialog.querySelector("img.cursor-zoom-in") as HTMLElement);

    const viewer = await screen.findByRole("dialog", { name: "写真を拡大表示" });
    const big = viewer.querySelector("img") as HTMLImageElement;
    const inModal = dialog.querySelector("img.cursor-zoom-in") as HTMLImageElement;
    expect(big.getAttribute("src")).toBe(inModal.getAttribute("src"));
  });
});

describe("アップロードの失敗表示", () => {
  async function uploadWith(response: Response) {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") return response;
      return new Response("[]", { headers: { "content-type": "application/json" } });
    }));
    const user = userEvent.setup();
    const { container } = renderApp(<PhotosTab bookId="b" initialPhotos={[]} onOcrToQuote={() => {}} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(["x"], "p.jpg", { type: "image/jpeg" }));
    return user;
  }

  it("枚数の上限に達したらその理由を表示する", async () => {
    await uploadWith(new Response(
      JSON.stringify({ error: "limit_reached", message: "1冊につき写真は50枚までです。" }),
      { status: 409, headers: { "content-type": "application/json" } }
    ));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("50枚"));
  });

  it("容量の上限に達したらその理由を表示する", async () => {
    await uploadWith(new Response(
      JSON.stringify({ error: "storage_full", message: "保存容量の上限（500MB）に達しました。不要な写真を削除してください。" }),
      { status: 507, headers: { "content-type": "application/json" } }
    ));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("500MB");
  });

  it("理由が分からない失敗でも黙って終わらせない", async () => {
    await uploadWith(new Response("", { status: 500 }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("アップロードできませんでした");
  });
});
