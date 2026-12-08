import { describe, expect, it } from "bun:test";

import { type FieldLogic, resolveFieldState } from "./logic";
import type { FormField } from "./types";
import { validateSubmission } from "./validation";

const share: FormField = {
	id: "share",
	name: "Do you want to share any photos or videos?",
	required: true,
	select: {
		options: [
			{ id: "o1", name: "Yes" },
			{ id: "o2", name: "No" },
		],
	},
	type: "select",
	without_dropdown: true,
};

const sharesYes = {
	operatorIdentifier: "and",
	children: [
		{
			identifier: "share",
			value: {
				operator: "equals",
				property_meta: { id: "share", type: "select" },
				value: "Yes",
			},
		},
	],
} as FieldLogic["conditions"];

/** "Show only when share = Yes": starts hidden, revealed by the rule. */
const picture: FormField = {
	hidden: true,
	id: "picture",
	logic: { actions: ["show-block"], conditions: sharesYes },
	multiple: true,
	name: "Picture (if any)",
	required: true,
	type: "files",
};

describe("show only when another answer matches", () => {
	it("stays hidden until the radio answer is Yes", () => {
		expect(resolveFieldState(picture, {}).hidden).toBe(true);
		expect(resolveFieldState(picture, { share: "No" }).hidden).toBe(true);
		expect(resolveFieldState(picture, { share: "Yes" }).hidden).toBe(false);
	});

	it("only requires the upload while it is shown", () => {
		expect(
			validateSubmission([share, picture], { share: "No" }).errors.picture
		).toBeUndefined();
		expect(
			validateSubmission([share, picture], { share: "Yes" }).errors.picture
		).toBeDefined();
	});

	it("hides with the hide-when rule", () => {
		const hideWhen: FormField = {
			...picture,
			hidden: false,
			logic: { actions: ["hide-block"], conditions: sharesYes },
		};
		expect(resolveFieldState(hideWhen, { share: "Yes" }).hidden).toBe(true);
		expect(resolveFieldState(hideWhen, { share: "No" }).hidden).toBe(false);
	});
});
