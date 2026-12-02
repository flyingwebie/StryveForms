import { describe, expect, test } from "bun:test";

import { emailFormatOf, htmlToPlainText, plainTextEmail } from "./plain-email";

describe("htmlToPlainText", () => {
	test("drops formatting but keeps link addresses", () => {
		expect(
			htmlToPlainText(
				'<p>Hi <strong>there</strong>, see <a href="https://a.ie/x">our site</a>.</p>'
			)
		).toBe("Hi there, see our site (https://a.ie/x).");
	});

	test("a link whose text is its address isn't repeated", () => {
		expect(htmlToPlainText('<a href="https://a.ie">https://a.ie</a>')).toBe(
			"https://a.ie"
		);
	});

	test("list items become dashed lines", () => {
		expect(htmlToPlainText("<ul><li>One</li><li>Two</li></ul>")).toBe(
			"- One\n- Two"
		);
	});
});

describe("plainTextEmail", () => {
	const fields = [
		{ display: "Ada", name: "Name" },
		{ display: ["Pricing", "Support"], name: "Topics" },
		{ display: "Line one\nLine two", name: "Message" },
		{ display: null, name: "Phone" },
	];

	test("message, then every answer, then the edit link", () => {
		expect(
			plainTextEmail({
				contentHtml: "<p>New enquiry</p>",
				editButtonText: "Edit submission",
				editUrl: "https://f.ie/forms/x?submission_id=1",
				fields,
				includeSubmissionData: true,
			})
		).toBe(
			[
				"New enquiry",
				"----",
				"Name: Ada\n\nTopics: Pricing, Support\n\nMessage:\nLine one\nLine two\n\nPhone: -",
				"Edit submission: https://f.ie/forms/x?submission_id=1",
			].join("\n\n")
		);
	});

	test("answers can be left out", () => {
		expect(
			plainTextEmail({
				contentHtml: "<p>Thanks!</p>",
				editButtonText: "Edit",
				editUrl: null,
				fields,
				includeSubmissionData: false,
			})
		).toBe("Thanks!");
	});
});

describe("emailFormatOf", () => {
	test("only an explicit text choice is plain text", () => {
		expect(emailFormatOf("text")).toBe("text");
		expect(emailFormatOf(undefined)).toBe("html");
		expect(emailFormatOf("markdown")).toBe("html");
	});
});
