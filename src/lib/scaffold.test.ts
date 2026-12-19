import { expect, test } from "bun:test";
import { getScaffoldCopy } from "./scaffold";

test("scaffold copy is present", () => {
  const copy = getScaffoldCopy();

  expect(copy.heading).toBe("QuickOS");
  expect(copy.tagline.length).toBeGreaterThan(0);
});
