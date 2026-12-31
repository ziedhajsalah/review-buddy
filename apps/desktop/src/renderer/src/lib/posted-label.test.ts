import { expect, test } from "bun:test";
import { postedLabel } from "./posted-label.ts";

test("postedLabel names each verdict", () => {
  expect(postedLabel("approve")).toBe("Approved");
  expect(postedLabel("request_changes")).toBe("Changes requested");
  expect(postedLabel("comment")).toBe("Commented");
});
