import { expect, test } from "bun:test";
import { effectiveFieldWidth } from "./blocks";

test("two columns halves inputs without their own width", () => {
	expect(effectiveFieldWidth({ type: "text" }, "two-columns")).toBe("1/2");
	expect(effectiveFieldWidth({ type: "text" }, "stacked")).toBeUndefined();
});

test("explicit widths and layout blocks keep their own width", () => {
	expect(
		effectiveFieldWidth({ type: "text", width: "full" }, "two-columns")
	).toBe("full");
	expect(
		effectiveFieldWidth({ type: "nf-text" }, "two-columns")
	).toBeUndefined();
});
