// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, act, screen, fireEvent } from "@testing-library/react";
import { usePendingDelete } from "@/hooks/usePendingDelete";

/**
 * 「少し待ってから実際に削除する」部分はここで検証する。
 * 画面側のテストで実時間を待つと遅くなるため、
 * タイミングの責務はフック単体で確かめる。
 */
type Props = { commit: () => void; delay: number; keys?: string[] };

/**
 * フックを DOM 越しに操作する。外側の変数へ代入すると
 * 「コンポーネント外の変数を書き換えている」と検査に弾かれるため。
 */
function Harness({ commit, delay, keys = ["a"] }: Props) {
  const { schedule, cancel } = usePendingDelete();
  return (
    <>
      {keys.map((k) => (
        <span key={k}>
          <button onClick={() => schedule(k, commit, delay)}>schedule-{k}</button>
          <button onClick={() => cancel(k)}>cancel-{k}</button>
        </span>
      ))}
    </>
  );
}

const click = (label: string) => fireEvent.click(screen.getByText(label));
/** 実時間を少しだけ進める（猶予は数十ミリ秒に縮めてある） */
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

afterEach(cleanup);

describe("usePendingDelete", () => {
  it("猶予のあいだは実行しない", async () => {
    const commit = vi.fn();
    render(<Harness commit={commit} delay={60} />);
    click("schedule-a");
    await wait(20);
    expect(commit).not.toHaveBeenCalled();
  });

  it("猶予を過ぎたら実行する", async () => {
    const commit = vi.fn();
    render(<Harness commit={commit} delay={40} />);
    click("schedule-a");
    await wait(90);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("取り消すと実行されない", async () => {
    const commit = vi.fn();
    render(<Harness commit={commit} delay={40} />);
    click("schedule-a");
    click("cancel-a");
    await wait(90);
    expect(commit, "取り消したのに実行された").not.toHaveBeenCalled();
  });

  it("猶予を過ぎた後の取り消しは効かない（すでに実行済み）", async () => {
    const commit = vi.fn();
    render(<Harness commit={commit} delay={30} />);
    click("schedule-a");
    await wait(80);
    click("cancel-a");          // すでに実行済みなので効かない
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("画面を離れるときは待たずに実行する（消し忘れない）", async () => {
    const commit = vi.fn();
    const { unmount } = render(<Harness commit={commit} delay={10_000} />);
    click("schedule-a");
    unmount();
    expect(commit, "離脱時に実行されていない").toHaveBeenCalledTimes(1);
  });

  it("複数の削除をそれぞれ扱える", async () => {
    const commit = vi.fn();
    render(<Harness commit={commit} delay={40} keys={["a", "b"]} />);
    click("schedule-a");
    click("schedule-b");
    click("cancel-a");
    await wait(90);
    expect(commit, "b のぶんだけ実行されるはず").toHaveBeenCalledTimes(1);
  });

  it("同じ対象を二重に予約しても一度だけ実行する", async () => {
    const commit = vi.fn();
    render(<Harness commit={commit} delay={40} />);
    click("schedule-a");
    click("schedule-a");
    await wait(90);
    expect(commit).toHaveBeenCalledTimes(1);
  });
});
