import { expect, test } from "vitest";
import { keepTabs } from "../src/ui";

test("changing tabs keeps the tab bar where it was", () => {
  expect(keepTabs(0, 480, 68)).toBe(0); // at the top, stay at the top
  expect(keepTabs(300, 480, 68)).toBe(68); // partway down the poster: the bar moves as little as it can
  expect(keepTabs(900, 480, 68)).toBe(488); // stuck: same distance into the tab
  expect(keepTabs(488, 68, 480)).toBe(900); // and back again
  expect(keepTabs(500, 68, 68)).toBe(500);
});
