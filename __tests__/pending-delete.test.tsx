// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, act } from "@testing-library/react";
import { usePendingDelete } from "@/hooks/usePendingDelete";

/**
 * 「少し待ってから実際に削除する」部分はここで検証する。
 * 画面側のテストで実時間を待つと遅くなるため、
 * タイミングの責務はフック単体で確かめる。
 */
let api: ReturnType<typeof usePendingDelete>;
function Harness() {
  api = usePendingDelete();
  return null;
}
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

afterEach(cleanup);

describe("usePendingDelete", () => {
  it("猶予のあいだは実行しない", async () => {
    const commit = vi.fn();
    render(<Harness />);
    act(() => api.schedule("a", commit, 60));
    await wait(20);
    expect(commit).not.toHaveBeenCalled();
  });

  it("猶予を過ぎたら実行する", async () => {
    const commit = vi.fn();
    render(<Harness />);
    act(() => api.schedule("a", commit, 40));
    await wait(90);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("取り消すと実行されない", async () => {
    const commit = vi.fn();
    render(<Harness />);
    act(() => api.schedule("a", commit, 40));
    let cancelled = false;
    act(() => { cancelled = api.cancel("a"); });
    expect(cancelled).toBe(true);
    await wait(90);
    expect(commit, "取り消したのに実行された").not.toHaveBeenCalled();
  });

  it("猶予を過ぎた後の取り消しは効かない（すでに実行済み）", async () => {
    const commit = vi.fn();
    render(<Harness />);
    act(() => api.schedule("a", commit, 30));
    await wait(80);
    let cancelled = true;
    act(() => { cancelled = api.cancel("a"); });
    expect(cancelled).toBe(false);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("画面を離れるときは待たずに実行する（消し忘れない）", async () => {
    const commit = vi.fn();
    const { unmount } = render(<Harness />);
    act(() => api.schedule("a", commit, 10_000));
    unmount();
    expect(commit, "離脱時に実行されていない").toHaveBeenCalledTimes(1);
  });

  it("複数の削除をそれぞれ扱える", async () => {
    const a = vi.fn(); const b = vi.fn();
    render(<Harness />);
    act(() => { api.schedule("a", a, 40); api.schedule("b", b, 40); });
    act(() => { api.cancel("a"); });
    await wait(90);
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("同じ対象を二重に予約しても一度だけ実行する", async () => {
    const commit = vi.fn();
    render(<Harness />);
    act(() => { api.schedule("a", commit, 40); api.schedule("a", commit, 40); });
    await wait(90);
    expect(commit).toHaveBeenCalledTimes(1);
  });
});
