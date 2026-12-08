import { describe, expect, test } from "bun:test";
import { BLOCKS, blockForField, getBlock } from "./blocks";

describe("blocks", () => {
	test("the image layout block is listed under Layout, not Media", () => {
		const image = getBlock("nf-image");
		expect(image?.category).toBe("layout");
	});

	test("privacy_policy is a checkbox-typed block, required by default", () => {
		const block = getBlock("privacy_policy");
		expect(block?.type).toBe("checkbox");
		expect(block?.isInput).toBe(true);
		expect(block?.defaultValues.required).toBe(true);
		expect(block?.defaultValues.privacy_policy_url).toBe("");
		expect(block?.defaultValues.privacy_policy_text).toContain("{{link}}");
	});

	test("blockForField tells a privacy policy checkbox apart from a plain one and a toggle switch", () => {
		const plain = { type: "checkbox" };
		const toggle = { type: "checkbox", use_toggle_switch: true };
		const privacy = {
			type: "checkbox",
			privacy_policy_text: "I have read and accept the {{link}}.",
		};
		expect(blockForField(plain)?.id).toBe("checkbox");
		expect(blockForField(toggle)?.id).toBe("toggle_switch");
		expect(blockForField(privacy)?.id).toBe("privacy_policy");
	});

	test("every catalogue entry's id resolves back to itself through its own default field shape", () => {
		for (const block of BLOCKS) {
			const field = { type: block.type, ...block.defaultValues };
			expect(blockForField(field)?.id).toBe(block.id);
		}
	});
});
