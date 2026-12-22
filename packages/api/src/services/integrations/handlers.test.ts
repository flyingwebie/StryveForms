import { STANDARD_EMAIL_SUBJECT } from "@StryveForms/forms/email-translations";
import type { FormField } from "@StryveForms/forms/types";
import { describe, expect, it } from "bun:test";

import type { AppConfig } from "../../context";
import type { FormRow } from "../../lib/serialize";
import { composeEmail, emailBody } from "./handlers";
import type { SubmissionRow } from "./payload";

const CONFIG: AppConfig = {
	appName: "StryveForms",
	appUrl: "https://forms.example.com",
	captcha: {},
	importRateLimitPerMinute: 60,
	serverUrl: "https://api.example.com",
	signingSecret: "test-signing-secret-xxxxxxxxxxxx",
};

const FIELDS: FormField[] = [
	{ id: "email", name: "Email", type: "email" },
	{ id: "name", name: "Name", type: "text" },
];

function buildForm(overrides: Partial<FormRow> = {}): FormRow {
	return {
		color: "#111827",
		computedVariables: [],
		customDomain: null,
		editableSubmissions: false,
		editableSubmissionsButtonText: "Edit submission",
		id: "form-1",
		noBranding: false,
		properties: FIELDS,
		removedProperties: [],
		slug: "contact-us",
		title: "Contact us",
		...overrides,
	} as unknown as FormRow;
}

function buildSubmission(data: Record<string, unknown>): SubmissionRow {
	const now = new Date("2026-01-01T00:00:00Z");
	return {
		completionTime: null,
		createdAt: now,
		data,
		formId: "form-1",
		id: "sub-1",
		idempotencyKey: null,
		legacyOpnformId: null,
		meta: {},
		publicId: "pub-1",
		status: "completed",
		updatedAt: now,
	};
}

const mention = (fieldId: string, label: string) =>
	`<span mention="true" mention-field-id="${fieldId}" mention-field-name="${label}">${label}</span>`;

describe("composeEmail", () => {
	it("plain-text format sends the message and answers as text, with no design", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: {
				email_content: `<p>New enquiry from <strong>${mention("name", "Name")}</strong></p>`,
				email_format: "text",
				send_to: "owner@example.com",
			},
			form: buildForm(),
			submission: buildSubmission({ email: "ada@example.com", name: "Ada" }),
		});
		expect(composed.format).toBe("text");
		expect(composed.text).toBe(
			"New enquiry from Ada\n\n----\n\nEmail: ada@example.com\n\nName: Ada"
		);
		expect(emailBody(composed)).toEqual({ text: composed.text });
	});

	it("the designed format is the default and sends the design", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { send_to: "owner@example.com" },
			form: buildForm(),
			submission: buildSubmission({ name: "Ada" }),
		});
		expect(composed.format).toBe("html");
		expect(composed.text).toBeUndefined();
		expect(emailBody(composed).react).toBe(composed.react);
	});

	it("resolves mentions in send_to and subject (used for respondent confirmations)", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: {
				send_to: mention("email", "Email"),
				subject: `New reply from ${mention("name", "Name")}`,
			},
			form: buildForm(),
			submission: buildSubmission({
				email: "respondent@example.com",
				name: "Ada",
			}),
		});
		expect(composed.recipients).toEqual(["respondent@example.com"]);
		expect(composed.subject).toBe("New reply from Ada");
	});

	it("splits recipients on commas, newlines and semicolons, dropping invalid ones", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: {
				send_to: "a@example.com, not-an-email\nb@example.com;c@example.com",
			},
			form: buildForm(),
			submission: buildSubmission({}),
		});
		expect(composed.recipients).toEqual([
			"a@example.com",
			"b@example.com",
			"c@example.com",
		]);
	});

	it("has no recipients when send_to is empty, rather than throwing", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: {},
			form: buildForm(),
			submission: buildSubmission({}),
		});
		expect(composed.recipients).toEqual([]);
	});

	it("falls back to the form title when no subject is set", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: {},
			form: buildForm({ title: "Contact us" }),
			submission: buildSubmission({}),
		});
		expect(composed.subject).toBe("New submission: Contact us");
	});

	it("drops an invalid reply-to override", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { reply_to: "not-an-email" },
			form: buildForm(),
			submission: buildSubmission({}),
		});
		expect(composed.replyTo).toBeUndefined();
	});

	it("keeps a valid reply-to override", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { reply_to: "owner@example.com" },
			form: buildForm(),
			submission: buildSubmission({}),
		});
		expect(composed.replyTo).toBe("owner@example.com");
	});

	it("prefers the workspace SMTP sender address over the legacy sender_email field", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { sender_email: "legacy@example.com" },
			form: buildForm(),
			senderAddress: "workspace@example.com",
			submission: buildSubmission({}),
		});
		expect(composed.fromAddress).toBe("workspace@example.com");
	});

	it("prefers the picked sender's address over the SMTP sender address", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { senderId: "cork" },
			form: buildForm(),
			senderAddress: "smtp@example.com",
			submission: buildSubmission({}),
			workspaceSettings: {
				senders: [
					{ address: "main@example.com", id: "main", name: "Main" },
					{ address: "cork@example.com", id: "cork", name: "Cork" },
				],
			},
		});
		expect(composed.fromAddress).toBe("cork@example.com");
		expect(composed.senderName).toBe("Cork");
	});

	it("falls back to the legacy sender_email field when there's no workspace sender", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { sender_email: "legacy@example.com" },
			form: buildForm(),
			submission: buildSubmission({}),
		});
		expect(composed.fromAddress).toBe("legacy@example.com");
	});

	it("ignores an invalid legacy sender_email value", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { sender_email: "not-an-email" },
			form: buildForm(),
			submission: buildSubmission({}),
		});
		expect(composed.fromAddress).toBeUndefined();
	});

	it("uses the app name as the sender name when nothing overrides it", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: {},
			form: buildForm(),
			submission: buildSubmission({}),
		});
		expect(composed.senderName).toBe("StryveForms");
	});

	it("an explicit sender name override wins", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { sender_name: "Acme Support" },
			form: buildForm(),
			submission: buildSubmission({}),
		});
		expect(composed.senderName).toBe("Acme Support");
	});

	describe("nf-text blocks (include_in_email)", () => {
		const properties: FormField[] = [
			{ id: "email", name: "Email", type: "email" },
			{
				id: "note",
				name: "Note",
				type: "nf-text",
				content: "<p>Please arrive early.</p>",
				include_in_email: true,
			},
			{
				id: "unflagged",
				name: "Unflagged note",
				type: "nf-text",
				content: "<p>Not shown</p>",
			},
			{ id: "name", name: "Name", type: "text" },
		];

		it("rides the answers table, in field order, as HTML (design format)", () => {
			const composed = composeEmail({
				config: CONFIG,
				data: { send_to: "owner@example.com" },
				form: buildForm({ properties }),
				submission: buildSubmission({
					email: "ada@example.com",
					name: "Ada",
				}),
			});
			const fields = (composed.react.props as { fields: unknown }).fields as {
				name: string;
				value: unknown;
				valueIsHtml?: boolean;
			}[];
			expect(fields.map((f) => f.name)).toEqual(["Email", "Note", "Name"]);
			const note = fields.find((f) => f.name === "Note");
			expect(note?.value).toBe("<p>Please arrive early.</p>");
			expect(note?.valueIsHtml).toBe(true);
		});

		it("resolves @mentions inside the block against the real answers", () => {
			const withMention = properties.map((field) =>
				field.id === "note"
					? { ...field, content: `<p>Hi ${mention("name", "Name")}</p>` }
					: field
			);
			const composed = composeEmail({
				config: CONFIG,
				data: {},
				form: buildForm({ properties: withMention }),
				submission: buildSubmission({ name: "Ada" }),
			});
			const fields = (composed.react.props as { fields: unknown }).fields as {
				name: string;
				value: unknown;
			}[];
			expect(fields.find((f) => f.name === "Note")?.value).toBe(
				"<p>Hi Ada</p>"
			);
		});

		it("shows as stripped plain text in the plain-text format, in field order", () => {
			const composed = composeEmail({
				config: CONFIG,
				data: {
					email_content: "<p>Thanks for submitting.</p>",
					email_format: "text",
					send_to: "owner@example.com",
				},
				form: buildForm({ properties }),
				submission: buildSubmission({
					email: "ada@example.com",
					name: "Ada",
				}),
			});
			expect(composed.text).toBe(
				"Thanks for submitting.\n\n----\n\nEmail: ada@example.com\n\nNote: Please arrive early.\n\nName: Ada"
			);
		});
	});
});

describe("composeEmail in the respondent's language", () => {
	const fields: FormField[] = [
		{ id: "email", name: "Email", type: "email" },
		{
			id: "topic",
			name: "Topic",
			select: {
				options: [
					{ id: "sales", name: "Sales" },
					{ id: "help", name: "Help" },
				],
			},
			type: "select",
		},
		{ id: "news", name: "Newsletter", type: "checkbox" },
	];
	const form = buildForm({
		language: "en",
		properties: fields,
		translations: {
			locales: {
				it: {
					enabled: true,
					strings: {
						"field/news/name": { source: "", text: "Novità" },
						"field/topic/name": { source: "", text: "Argomento" },
						"field/topic/option/sales": { source: "", text: "Vendite" },
						title: { source: "", text: "Contattaci" },
					},
				},
			},
		},
	} as Partial<FormRow>);
	const data = {
		email_content: `<p>You asked about ${mention("topic", "Topic")}</p>`,
		email_format: "text",
		send_to: mention("email", "Email"),
		subject: "Thanks!",
		translations: {
			it: {
				email_content: `<p>Hai chiesto di ${mention("topic", "Topic")}</p>`,
				subject: "Grazie!",
			},
		},
	};
	const answers = { email: "ada@example.com", news: true, topic: "Sales" };
	const submission = (language?: string): SubmissionRow => ({
		...buildSubmission(answers),
		meta: language ? { language } : {},
	});

	it("sends the translation with translated questions and answers", () => {
		const composed = composeEmail({
			config: CONFIG,
			data,
			form,
			submission: submission("it"),
		});
		expect(composed.subject).toBe("Grazie!");
		expect(composed.recipients).toEqual(["ada@example.com"]);
		expect(composed.text).toBe(
			"Hai chiesto di Vendite\n\n----\n\nEmail: ada@example.com\n\nArgomento: Vendite\n\nNovità: Sì"
		);
		expect(composed.react.props).toMatchObject({ language: "it" });
	});

	it("sends the original to everyone else", () => {
		for (const language of [undefined, "en", "fr"]) {
			const composed = composeEmail({
				config: CONFIG,
				data,
				form,
				submission: submission(language),
			});
			expect(composed.subject).toBe("Thanks!");
			expect(composed.text).toBe(
				"You asked about Sales\n\n----\n\nEmail: ada@example.com\n\nTopic: Sales\n\nNewsletter: Yes"
			);
		}
	});

	it("keeps an email without a translation entirely in the original", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { ...data, translations: {} },
			form,
			submission: submission("it"),
		});
		expect(composed.subject).toBe("Thanks!");
		expect(composed.text).toContain("Topic: Sales");
	});

	it("falls back to the original for a text that isn't translated", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { ...data, translations: { it: { subject: "Grazie!" } } },
			form,
			submission: submission("it"),
		});
		expect(composed.subject).toBe("Grazie!");
		expect(composed.text).toContain("You asked about Vendite");
	});

	it("takes addresses from the stored answer, not the translated option", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { ...data, send_to: mention("topic", "Topic") },
			form: buildForm({
				language: "en",
				properties: [
					{
						id: "topic",
						name: "Topic",
						select: { options: [{ id: "a", name: "sales@example.com" }] },
						type: "select",
					},
				],
				translations: {
					locales: {
						it: {
							enabled: true,
							strings: {
								"field/topic/option/a": { source: "", text: "Vendite" },
							},
						},
					},
				},
			} as Partial<FormRow>),
			submission: {
				...buildSubmission({ topic: "sales@example.com" }),
				meta: { language: "it" },
			},
		});
		expect(composed.recipients).toEqual(["sales@example.com"]);
	});

	it("marks a right-to-left email", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: { ...data, translations: { ar: { subject: "شكرا" } } },
			form,
			submission: submission("ar"),
		});
		expect(composed.react.props).toMatchObject({ direction: "rtl" });
	});

	it("sends a translation of the standard texts when the email has none of its own", () => {
		const composed = composeEmail({
			config: CONFIG,
			data: {
				send_to: "owner@example.com",
				translations: {
					it: {
						email_content: "<p>Nuovo invio</p>",
						subject: STANDARD_EMAIL_SUBJECT.replace(
							"New submission",
							"Nuovo invio"
						),
					},
				},
			},
			form,
			submission: submission("it"),
		});
		expect(composed.subject).toBe("Nuovo invio: Contattaci");
		expect(composed.react.props).toMatchObject({
			emailContentHtml: "<p>Nuovo invio</p>",
		});
		expect(composed.language).toBe("it");
	});

	it("credits StryveForms in the email's language", () => {
		const sentWith = (language: string, formLanguage = "en") =>
			composeEmail({
				config: CONFIG,
				data,
				form: { ...form, language: formLanguage },
				submission: submission(language),
			}).react.props;
		expect(sentWith("it")).toMatchObject({
			sentWith: "Inviato con {app}, il creatore di moduli open source.",
		});
		expect(sentWith("en")).toMatchObject({
			sentWith: "Sent with {app}, the open-source form builder.",
		});
		expect(sentWith("de", "de")).toMatchObject({
			sentWith: "Gesendet mit {app}, dem Open-Source-Formular-Baukasten.",
		});
	});

	it("fills in the form's title in the workspace's standard message", () => {
		const composed = composeEmail({
			branding: {
				templateContentOverrides: {
					"submission-notification": { body: "News from {{formTitle}}" },
				},
			},
			config: CONFIG,
			data: { email_format: "text", include_submission_data: false },
			form,
			submission: submission(),
		});
		expect(composed.text).toBe("News from Contact us");
	});
});
