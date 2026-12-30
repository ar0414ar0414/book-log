import { describe, it, expect } from "vitest";
import { ndcCategory } from "@/lib/ndc";

describe("ndcCategory", () => {
  it.each([
    ["336.3", "社会科学"],   // 経営組織
    ["159", "哲学・心理"],   // 人生訓
    ["007.6", "総記"],
    ["913.6", "文学"],
    ["780", "芸術・スポーツ"],
    ["0", "総記"],
    ["9", "文学"],
    [" 336.3 ", "社会科学"],
  ])("%s → %s", (input, expected) => {
    expect(ndcCategory(input)).toBe(expected);
  });

  it.each([null, undefined, "", "K913", "分類なし"])("分類できないものは null: %s", (input) => {
    expect(ndcCategory(input)).toBeNull();
  });
});
