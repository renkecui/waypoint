import { expect, test } from "vitest";
import { keepTabs } from "../src/ui";

test("changing tabs keeps a hidden banner hidden, and otherwise goes to the top of the content", () => {
  expect(keepTabs(0, 480, 68)).toBe(68); // banner showing: just past it
  expect(keepTabs(300, 480, 68)).toBe(68);
  expect(keepTabs(0, 68, 480)).toBe(480);
  expect(keepTabs(900, 480, 68)).toBe(488); // hidden: same distance into the tab
  expect(keepTabs(488, 68, 480)).toBe(900); // and back again
});
