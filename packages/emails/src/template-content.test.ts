import { describe, expect, test } from "bun:test";

import {
	authLinkContentSchema,
	DEFAULT_AUTH_LINK_CONTENT,
	DEFAULT_TEMPLATE_CONTENT,
	formCreatedContentSchema,
	mergeFlatContent,
	mergeTemplateContentOverrides,
	resolveAuthLinkContent,
	resolveTemplateContent,
	substitutePlaceholders,
	templateContentOverridesSchema,
} from "./template-content";

describe("substitutePlaceholders", () => {
	test("replaces a known token", () => {
		expect(substitutePlaceholders("Hello {{name}}", { name: "Ada" })).toBe(
			"Hello Ada"
		);
	});

	test("leaves an unknown token untouched", () => {
		expect(substitutePlaceholders("Hello {{name}}", {})).toBe("Hello {{name}}");
	});

	test("replaces every occurrence", () => {
		expect(substitutePlaceholders("{{x}} and {{x}}", { x: "a" })).toBe(
			"a and a"
		);
	});
});

describe("resolveTemplateContent", () => {
	test("falls back to today's exact copy when no override is set", () => {
		const resolved = resolveTemplateContent("form-created", undefined, {
			formTitle: "Contact us",
		});
		expect(resolved).toEqual({
			body: 'Your form "Contact us" was created. Share it with this link:',
			buttonLabel: "Open your form",
			heading: "Your form is live 🎉",
			subject: 'Your form "Contact us" is ready',
		});
	});

	test("an override wins over the default, field by field", () => {
		const resolved = resolveTemplateContent(
			"form-created",
			{ heading: "Custom heading" },
			{ formTitle: "Contact us" }
		);
		expect(resolved.heading).toBe("Custom heading");
		// Untouched fields still fall back to the default.
		expect(resolved.buttonLabel).toBe("Open your form");
	});

	test("an empty-string override is treated as unset", () => {
		const resolved = resolveTemplateContent(
			"form-created",
			{ heading: "" },
			{ formTitle: "Contact us" }
		);
		expect(resolved.heading).toBe(
			DEFAULT_TEMPLATE_CONTENT["form-created"].heading
		);
	});

	test("substitutes placeholders inside an override too", () => {
		const resolved = resolveTemplateContent(
			"import-finished",
			{ heading: "Import of {{sourceName}} is {{statusWord}}!" },
			{
				files: "1",
				forms: "2",
				integrations: "0",
				sourceName: "JotForm",
				statusWord: "done",
				submissions: "3",
			}
		);
		expect(resolved.heading).toBe("Import of JotForm is done!");
	});
});

describe("resolveAuthLinkContent", () => {
	test("defaults to today's verify-email copy", () => {
		const resolved = resolveAuthLinkContent("verify-email", undefined, {});
		expect(resolved).toEqual(DEFAULT_AUTH_LINK_CONTENT.verifyEmail);
	});

	test("defaults to today's reset-password copy", () => {
		const resolved = resolveAuthLinkContent("reset-password", undefined, {});
		expect(resolved).toEqual(DEFAULT_AUTH_LINK_CONTENT.resetPassword);
	});

	test("a reset-password override never touches verify-email", () => {
		const overrides = authLinkContentSchema.parse({
			resetPassword: { heading: "Pick a new password" },
		});
		const verify = resolveAuthLinkContent("verify-email", overrides, {});
		const reset = resolveAuthLinkContent("reset-password", overrides, {});
		expect(verify.heading).toBe(DEFAULT_AUTH_LINK_CONTENT.verifyEmail.heading);
		expect(reset.heading).toBe("Pick a new password");
	});
});

describe("mergeFlatContent", () => {
	test("workspace fields win over instance fields, field by field", () => {
		const merged = mergeFlatContent(
			{ body: "instance body", heading: "instance heading" },
			{ heading: "workspace heading" }
		);
		expect(merged).toEqual({
			body: "instance body",
			heading: "workspace heading",
		});
	});

	test("a missing workspace override keeps the instance one", () => {
		expect(mergeFlatContent({ body: "instance" }, null)).toEqual({
			body: "instance",
		});
	});
});

describe("mergeTemplateContentOverrides", () => {
	test("merges each workspace-editable template independently", () => {
		const merged = mergeTemplateContentOverrides(
			{
				"form-created": { heading: "Instance heading" },
				"workspace-invite": { body: "Instance body" },
			},
			{
				"form-created": { body: "Workspace body" },
			}
		);
		expect(merged["form-created"]).toEqual({
			body: "Workspace body",
			heading: "Instance heading",
		});
		expect(merged["workspace-invite"]).toEqual({ body: "Instance body" });
	});

	test("auth-link only ever takes the instance override", () => {
		const merged = mergeTemplateContentOverrides(
			{ "auth-link": { verifyEmail: { heading: "Instance" } } },
			null
		);
		expect(merged["auth-link"]).toEqual({
			verifyEmail: { heading: "Instance" },
		});
	});
});

describe("schemas", () => {
	test("formCreatedContentSchema strips an unknown field", () => {
		expect(formCreatedContentSchema.parse({ notAField: "x" })).toEqual({});
	});

	test("formCreatedContentSchema rejects a too-long heading", () => {
		expect(() =>
			formCreatedContentSchema.parse({ heading: "x".repeat(201) })
		).toThrow();
	});

	test("templateContentOverridesSchema accepts a partial map", () => {
		const parsed = templateContentOverridesSchema.parse({
			"form-created": { heading: "Hi" },
		});
		expect(parsed["form-created"]).toEqual({ heading: "Hi" });
	});
});
