import { describe, expect, it } from "bun:test";
import {
	emailOriginals,
	emailTextHash,
	emailTranslationStatus,
	emailTranslations,
	isBlankEmailText,
	STANDARD_EMAIL_SUBJECT,
} from "./email-translations";

describe("emailTextHash", () => {
	it("ignores how the same formatting is written", () => {
		expect(emailTextHash('<p style="color:red">Hi <b>you</b></p>')).toBe(
			emailTextHash('<p style="color: red;">Hi <strong>you</strong></p>')
		);
	});

	it("notices changed words, links and mentioned fields", () => {
		const original = '<p>Hi <a href="https://a.example">you</a></p>';
		expect(emailTextHash(original)).not.toBe(
			emailTextHash(original.replace("Hi", "Hello"))
		);
		expect(emailTextHash(original)).not.toBe(
			emailTextHash(original.replace("a.example", "b.example"))
		);
		const mention = '<span mention="true" mention-field-id="a">Name</span>';
		expect(emailTextHash(mention)).not.toBe(
			emailTextHash(mention.replace('"a"', '"b"'))
		);
	});
});

describe("emailTranslations", () => {
	it("takes a plain string as a translation written by a person", () => {
		const data = {
			subject: "Thanks!",
			translations: { it: { subject: "Grazie!" } },
		};
		const { it: italian = {} } = emailTranslations(data);
		const entry = italian.subject;
		expect(entry).toEqual({
			edited: true,
			source: emailTextHash("Thanks!"),
			text: "Grazie!",
		});
		expect(emailTranslationStatus(entry, "Thanks!")).toBe("edited");
		expect(emailTranslationStatus(entry, "Thank you!")).toBe("outdated");
	});

	it("drops unknown languages, empty texts and malformed values", () => {
		expect(
			emailTranslations({
				translations: {
					de: "nope",
					fr: { email_content: 3, subject: " " },
					it: { other: "x", subject: { source: "1", text: "Ciao" } },
					xx: { subject: "?" },
				},
			})
		).toEqual({ it: { subject: { source: "1", text: "Ciao" } } });
		expect(emailTranslations({ translations: null })).toEqual({});
	});
});

describe("standard texts", () => {
	const standard = {
		email_content: "<p>New form submission</p>",
		subject: STANDARD_EMAIL_SUBJECT,
	};

	it("are the original of an email without its own", () => {
		expect(
			emailOriginals({ email_content: "<p></p>", subject: "Hi" }, standard)
		).toEqual({ email_content: "<p>New form submission</p>", subject: "Hi" });
	});

	it("don't replace a message that is only a picture", () => {
		expect(isBlankEmailText('<p><img src="a.png"></p>')).toBe(false);
	});

	it("notice when the standard text changes or the email gets its own", () => {
		const { subject } = standard;
		const entry = { source: emailTextHash(subject), text: "Nuovo invio" };
		expect(emailTranslationStatus(entry, subject, true)).toBe("translated");
		expect(emailTranslationStatus(entry, "Hi")).toBe("outdated");
		const unaware = { source: emailTextHash(""), text: "Nuovo invio" };
		expect(emailTranslationStatus(unaware, subject, true)).toBe("translated");
		expect(emailTranslationStatus(unaware, "Hi")).toBe("outdated");
	});
});
