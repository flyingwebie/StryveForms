import type { Database } from "@StryveForms/db";
import { pdfTemplate } from "@StryveForms/db/schema/features";
import type { EmailBranding } from "@StryveForms/emails/components/layout";
import type { Mailer, SendEmailInput } from "@StryveForms/emails/mailer";

import { emails } from "@StryveForms/emails/messages";
import { resolveTemplateContent } from "@StryveForms/emails/template-content";
import {
	type ChatElement,
	chatLink,
	escapeChat,
	parseChatHtml,
	renderChat,
} from "@StryveForms/forms/chat-markup";
import { evaluateComputedVariables } from "@StryveForms/forms/computed";
import { getDictionary } from "@StryveForms/forms/dictionaries";
import type { FormDictionary } from "@StryveForms/forms/dictionary";
import { emailTranslations } from "@StryveForms/forms/email-translations";
import {
	displayAnswers,
	isRtlLanguage,
	localizeForm,
} from "@StryveForms/forms/localization";
import { escapeHtml, resolveMentions } from "@StryveForms/forms/mentions";
import { SYSTEM_VARIABLE_IDS } from "@StryveForms/forms/system-variables";
import type { ComputedVariable, FormField } from "@StryveForms/forms/types";
import { displayValueToText } from "@StryveForms/forms/values";
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import type { AppConfig, Services } from "../../context";
import { shareUrl } from "../../lib/files";
import { rowLanguages } from "../../lib/public-language";
import type { FormRow } from "../../lib/serialize";
import { deliverToSharePoint } from "../microsoft/deliver";
import { renderTemplatePdfForSubmission } from "../pdf/generate";
import { sanitizeRichText } from "../sanitize";
import { resolveSender } from "../senders";
import type { StorageDriver } from "../storage";
import {
	editSubmissionUrl,
	type FormattedField,
	formatSubmissionFields,
	mentionValues,
	type SubmissionRow,
	systemVariables,
	webhookPayload,
	withTextBlocks,
} from "./payload";
import { type EmailFormat, emailFormatOf, plainTextEmail } from "./plain-email";
import {
	parseDiscordSettings,
	parseSlackSettings,
	parseTelegramSettings,
	parseWebhookLikeSettings,
	type WebhookLikeSettings,
} from "./settings";
import { assertPublicUrl } from "./ssrf";

export interface IntegrationRun {
	/** Branding of this installation (name, logo, colour). */
	branding?: EmailBranding;
	config: AppConfig;
	data: Record<string, unknown>;
	/** Needed only to look up a PDF template for the "attach PDF" email option. */
	db?: Database;
	form: FormRow;
	/** e.g. "webhook", "n8n", "slack"… — which catalogue entry this is. Only
	 * read by the webhook-like/slack/discord/telegram handlers. */
	integrationId?: string;
	mailer: Mailer;
	/** From address for this workspace (custom SMTP sender), if any. */
	senderAddress?: string | undefined;
	/** Mailer, storage and config together: needed by integrations that sign in somewhere (SharePoint). */
	services?: Services;
	/** The integration's "Security"/"Payload"/"Advanced" settings jsonb. */
	settings?: Record<string, unknown>;
	/** Needed only to render a PDF template's uploaded base file/zone images. */
	storage?: StorageDriver;
	submission: SubmissionRow;
	/** Marks a "Send test" run, so senders can flag the payload/message as a test. */
	test?: boolean;
	/** The owning workspace's settings jsonb, for `resolveSender` (new sender picker). */
	workspaceSettings?: Record<string, unknown> | null;
}

export type IntegrationHandler = (
	run: IntegrationRun
) => Promise<Record<string, unknown> | undefined>;

const WEBHOOK_TIMEOUT_MS = 10_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp)$/i;
const RECIPIENT_SPLIT = /[\n,;]+/;
const BLOCKED_HEADERS = new Set([
	"authorization",
	"x-webhook-signature",
	"content-type",
	"content-length",
	"host",
	"cookie",
	"x-forwarded-for",
	"x-forwarded-proto",
	"x-real-ip",
	"transfer-encoding",
]);

const str = (value: unknown, fallback = "") =>
	typeof value === "string" ? value : fallback;
const bool = (value: unknown, fallback = false) =>
	typeof value === "boolean" ? value : fallback;

function mentionContext(
	run: Pick<IntegrationRun, "form" | "submission">,
	fields: FormattedField[]
) {
	const values = mentionValues(fields);
	const computed = evaluateComputedVariables(
		run.form.computedVariables as ComputedVariable[],
		run.submission.data
	);
	return { computed, values };
}

/** The exact HTTP request an integration makes, before it is sent. */
export interface OutgoingRequest {
	body: unknown;
	headers?: Record<string, string>;
	/** Set for chat apps: what the message says. */
	message?: ChatMessage;
	timeoutMs?: number;
	url: string;
}

async function sendRequest({
	body,
	headers = {},
	timeoutMs = WEBHOOK_TIMEOUT_MS,
	url,
}: OutgoingRequest) {
	const target = await assertPublicUrl(url);
	const json = JSON.stringify(body);
	const response = await fetch(target, {
		body: json,
		headers: { "Content-Type": "application/json", ...headers },
		method: "POST",
		redirect: "manual",
		signal: AbortSignal.timeout(timeoutMs),
	});
	const text = await response.text().catch(() => "");
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}: ${text.slice(0, 500)}`);
	}
	return { response: text.slice(0, 1000), status: response.status };
}

/**
 * Builds the headers a "webhook-like" sender (webhook, n8n, Zapier, Make,
 * Pabbly, Activepieces, Albato) adds for its configured auth type. HMAC
 * signing (based on the legacy `webhook_secret` field, kept for existing
 * integrations) is handled separately, since it needs the request body.
 */
function authHeaders(settings: WebhookLikeSettings): Record<string, string> {
	switch (settings.authType) {
		case "bearer":
			return settings.authToken
				? { Authorization: `Bearer ${settings.authToken}` }
				: {};
		case "basic":
			return settings.authUsername || settings.authPassword
				? {
						Authorization: `Basic ${Buffer.from(
							`${settings.authUsername}:${settings.authPassword}`
						).toString("base64")}`,
					}
				: {};
		case "api_key":
			return settings.authHeaderName && settings.authHeaderValue
				? { [settings.authHeaderName]: settings.authHeaderValue }
				: {};
		default:
			return {};
	}
}

function hmacHeaders(
	settings: WebhookLikeSettings,
	secret: string,
	body: unknown
): Record<string, string> {
	if (!secret) {
		return {};
	}
	const timestamp = Math.floor(Date.now() / 1000);
	const signedPayload = settings.hmacIncludeTimestamp
		? `${timestamp}.${JSON.stringify(body)}`
		: JSON.stringify(body);
	const signature = createHmac(settings.hmacAlgorithm, secret)
		.update(signedPayload)
		.digest("hex");
	const headerName = settings.hmacHeaderName || "X-Webhook-Signature";
	const headers: Record<string, string> = {
		[headerName]: `${settings.hmacAlgorithm}=${signature}`,
	};
	if (settings.hmacIncludeTimestamp) {
		headers["X-Webhook-Timestamp"] = String(timestamp);
	}
	return headers;
}

/* --------------------------------- Email --------------------------------- */

/**
 * Renders the configured PDF template for this submission, to attach to the
 * email. Silent no-op if unset/unavailable. `language`: the translation the
 * email goes out in, so its PDF follows; unset, the PDF is the original.
 */
export async function pdfAttachment(
	run: IntegrationRun,
	language?: string
): Promise<SendEmailInput["attachments"]> {
	const templateId = str(run.data.attach_pdf_template_id);
	if (!(templateId && run.db && run.storage)) {
		return;
	}
	const [template] = await run.db
		.select()
		.from(pdfTemplate)
		.where(eq(pdfTemplate.id, templateId));
	if (!(template && template.formId === run.form.id)) {
		return;
	}
	const { bytes, filename } = await renderTemplatePdfForSubmission(
		{ config: run.config, mailer: run.mailer, storage: run.storage },
		template,
		run.form,
		run.submission,
		{ db: run.db, language }
	);
	return [
		{ content: Buffer.from(bytes), contentType: "application/pdf", filename },
	];
}

export interface ComposedEmail {
	/** "text": send `text` only, no designed HTML part. */
	format: EmailFormat;
	fromAddress?: string;
	/** The translation this email goes out in; unset for the original. */
	language?: string | undefined;
	react: ReturnType<typeof emails.submissionNotification>;
	recipients: string[];
	replyTo?: string;
	senderName: string;
	subject: string;
	/** The plain-text body, set when `format` is "text". */
	text?: string;
}

type ComposeEmailInput = Pick<
	IntegrationRun,
	| "branding"
	| "config"
	| "data"
	| "form"
	| "senderAddress"
	| "submission"
	| "workspaceSettings"
>;

/** The email as its respondent should read it. */
interface EmailVersion {
	data: Record<string, unknown>;
	/** Set when the email goes out in a translation. */
	dictionary?: FormDictionary;
	form: FormRow;
	language?: string;
}

/**
 * The respondent's language when this email was translated to it: its own
 * texts, and the questions, options and buttons it quotes from the form. An
 * email without a translation (say, the one to the form's owner) stays
 * entirely in the original, so the two never mix.
 */
function emailVersion({
	data,
	form,
	submission,
}: Pick<ComposeEmailInput, "data" | "form" | "submission">): EmailVersion {
	const { language } = submission.meta;
	if (typeof language !== "string" || language === form.language) {
		return { data, form };
	}
	const locale = emailTranslations(data)[language];
	if (!locale) {
		return { data, form };
	}
	const localized = localizeForm(
		{
			...form,
			...rowLanguages(form),
			properties: form.properties as unknown[],
		},
		language
	);
	return {
		data: {
			...data,
			email_content: locale.email_content?.text ?? data.email_content,
			subject: locale.subject?.text ?? data.subject,
		},
		dictionary: getDictionary(language),
		form: { ...form, ...localized } as FormRow,
		language,
	};
}

/** `language`: the translation the email is in. The footer credit also follows an untranslated form. */
function languageProps(form: FormRow, language: string | undefined) {
	return {
		direction:
			language && isRtlLanguage(language) ? ("rtl" as const) : undefined,
		language,
		sentWith: getDictionary(language ?? form.language).sentWith,
	};
}

/** The form's own "edit answers" wording, then the workspace's, then the email's language. */
function editButtonLabel(
	form: FormRow,
	content: { buttonLabel?: string | undefined } | undefined,
	dictionary: FormDictionary | undefined
): string | null | undefined {
	return (
		form.editableSubmissionsButtonText ||
		(content?.buttonLabel ? null : dictionary?.edit)
	);
}

/**
 * Builds the subject, sender/reply-to, recipients and rendered body for the
 * email integration. Shared by the real send below and the notifications
 * tab's live preview / "send test" (routers/writer.ts), so both always agree
 * on what an email will look like.
 */
export function composeEmail(run: ComposeEmailInput): ComposedEmail {
	const { config, submission } = run;
	const { data, dictionary, form, language } = emailVersion(run);
	const fields = formatSubmissionFields(form, submission, config, {
		dictionary,
		includeHidden: bool(data.include_hidden_fields_submission_data),
		keepHtml: true,
	});
	const context = mentionContext(run, fields);
	const { values: answers } = context;
	const computed: Record<string, unknown> = {
		...context.computed,
		[SYSTEM_VARIABLE_IDS.formTitle]: form.title,
	};
	const values = dictionary
		? displayAnswers(form.properties as FormField[], answers, dictionary)
		: answers;
	const text = (template: unknown) =>
		resolveMentions(str(template), values, { computed, mode: "text" });
	// Addresses come from the stored answers, never from a translated option.
	const address = (template: unknown) =>
		resolveMentions(str(template), answers, { computed, mode: "text" });
	// `nf-text` blocks flagged "Show in emails" (see `textBlockFields`) ride
	// along the same answers table, in field order — resolved against the
	// real answers above, since a text block can itself carry @mentions.
	const includeHidden = bool(data.include_hidden_fields_submission_data);
	const fieldsWithTextBlocks = withTextBlocks(
		form,
		fields,
		"email",
		values,
		computed,
		{ includeHidden, keepHtml: true }
	);

	const recipients = address(data.send_to)
		.split(RECIPIENT_SPLIT)
		.map((r) => r.trim())
		.filter((r) => EMAIL_PATTERN.test(r));
	// `senderId` picks one of the workspace's sender addresses (settings ->
	// sender-select); free-text name/reply-to on the notification itself are
	// explicit overrides and win over whatever that pick resolves to.
	const resolvedSender = resolveSender(
		run.workspaceSettings ?? null,
		str(data.senderId) || null
	);
	const replyToCandidate =
		address(data.reply_to) || resolvedSender?.replyTo || "";
	const replyTo = EMAIL_PATTERN.test(replyToCandidate)
		? replyToCandidate
		: undefined;
	const senderEmail = str(data.sender_email);
	const senderName =
		text(data.sender_name) ||
		resolvedSender?.name ||
		run.branding?.appName ||
		config.appName;
	// The sender picked for this notification (or the workspace default)
	// wins; the SMTP server's own "Sender address" is the fallback.
	const fromAddress =
		resolvedSender?.address ??
		run.senderAddress ??
		(EMAIL_PATTERN.test(senderEmail) ? senderEmail : undefined);
	const editUrl =
		bool(data.link_edit_submission) && form.editableSubmissions
			? editSubmissionUrl(form, submission, config)
			: null;
	// Empty (rather than a hardcoded default) so an unset notification body
	// falls through to the instance/workspace content override — see
	// `content`/`resolved` below and `SubmissionNotificationEmail`'s own
	// fallback.
	const html = sanitizeRichText(
		resolveMentions(str(data.email_content, ""), values, { computed })
	);
	const content =
		run.branding?.templateContentOverrides?.["submission-notification"];
	// Resolved once so the plain-text send path (below) honours the same
	// instance/workspace content override as the HTML/react path.
	const resolved = resolveTemplateContent("submission-notification", content, {
		formTitle: form.title,
	});

	const editButtonText = editButtonLabel(form, content, dictionary);
	const react = emails.submissionNotification({
		branding: {
			...run.branding,
			accentColor: form.color,
			appName: run.branding?.appName ?? config.appName,
			appUrl: config.appUrl,
			logoUrl: str(data.logo_url) || run.branding?.logoUrl || null,
			// A notification's own logo replaces the dark-mode one too.
			...(str(data.logo_url) ? { logoDarkUrl: null } : {}),
			showPoweredBy: !form.noBranding,
		},
		content: resolved,
		editButtonText,
		editUrl,
		...languageProps(form, language),
		emailContentHtml: html,
		fields: fieldsWithTextBlocks.map((f) => ({
			files: Array.isArray(f.display)
				? f.display.flatMap((d) =>
						typeof d === "string"
							? []
							: [
									{
										isImage: IMAGE_FILE.test(d.name),
										label: d.name,
										url: d.url,
									},
								]
					)
				: undefined,
			name: f.name,
			value:
				Array.isArray(f.display) && f.display.some((d) => typeof d !== "string")
					? null
					: (f.display as string | string[] | null),
			valueIsHtml: f.type === "rich_text" || f.type === "nf-text",
		})),
		includeSubmissionData: bool(data.include_submission_data, true),
		preview: text(data.subject) || "New form submission",
	});
	const subject = text(data.subject) || `New submission: ${form.title}`;
	const format = emailFormatOf(data.email_format);
	return {
		format,
		fromAddress,
		language,
		react,
		recipients,
		replyTo,
		senderName,
		subject,
		...(format === "text"
			? {
					text: plainTextEmail({
						contentHtml:
							resolveMentions(str(data.email_content, ""), values, {
								computed,
							}) || resolved.body,
						editButtonText: editButtonText || resolved.buttonLabel,
						editUrl,
						fields: withTextBlocks(
							form,
							formatSubmissionFields(form, submission, config, {
								dictionary,
								includeHidden,
							}),
							"email",
							values,
							computed,
							{ includeHidden }
						),
						includeSubmissionData: bool(data.include_submission_data, true),
					}),
				}
			: {}),
	};
}

/** The body to hand the mailer: the design, or the plain text alone. */
export function emailBody(
	composed: ComposedEmail
): Pick<SendEmailInput, "react" | "text"> {
	return composed.format === "text"
		? { text: composed.text ?? "" }
		: { react: composed.react };
}

export const emailHandler: IntegrationHandler = async (run) => {
	const composed = composeEmail(run);
	if (composed.recipients.length === 0) {
		throw new Error("No valid recipient email address");
	}
	const attachments = await pdfAttachment(run, composed.language).catch(
		(error: unknown): undefined => {
			console.error("[pdf] attach to email failed", error);
		}
	);
	await Promise.all(
		composed.recipients.map((to) =>
			run.mailer.send({
				attachments,
				from: composed.fromAddress
					? `${composed.senderName} <${composed.fromAddress}>`
					: undefined,
				...emailBody(composed),
				replyTo: composed.replyTo,
				subject: composed.subject,
				to,
			})
		)
	);
	return { recipients: composed.recipients };
};

/* -------------------------------- Webhooks ------------------------------- */

/** Custom header text area ("Name: value" per line) -> a plain object. */
function parseHeaderLines(raw: unknown): Record<string, string> {
	if (typeof raw !== "string") {
		return raw && typeof raw === "object"
			? (raw as Record<string, string>)
			: {};
	}
	const headers: Record<string, string> = {};
	for (const line of raw.split("\n")) {
		const index = line.indexOf(":");
		if (index === -1) {
			continue;
		}
		const name = line.slice(0, index).trim();
		const value = line.slice(index + 1).trim();
		if (name && value) {
			headers[name] = value;
		}
	}
	return headers;
}

/**
 * webhook, n8n, Zapier, Make, Pabbly, Activepieces, Albato and Power
 * Automate all receive a plain JSON POST — this one handler builds the body
 * and headers for all of them, from the shared "Security"/"Payload"/"Advanced" settings.
 */
function buildWebhookLike(
	run: Pick<
		IntegrationRun,
		| "config"
		| "data"
		| "form"
		| "integrationId"
		| "settings"
		| "submission"
		| "test"
	>
): OutgoingRequest {
	const { config, data, form, submission } = run;
	const settings = parseWebhookLikeSettings(
		run.integrationId ?? "webhook",
		run.settings
	);
	const url = str(data.webhook_url) || str(data.hook_url);
	const body = webhookPayload(form, submission, config, {
		flat: settings.payloadStyle === "flat",
		includeMetadata: settings.includeMetadata,
		legacy: settings.payloadStyle === "classic",
		named: settings.payloadStyle === "named",
		test: run.test,
	});
	const headers: Record<string, string> = { ...authHeaders(settings) };
	for (const [name, value] of Object.entries(
		parseHeaderLines(data.webhook_headers)
	)) {
		if (!BLOCKED_HEADERS.has(name.toLowerCase())) {
			headers[name] = value;
		}
	}
	const secret = str(data.webhook_secret);
	Object.assign(headers, hmacHeaders(settings, secret, body));
	return { body, headers, timeoutMs: settings.timeoutSeconds * 1000, url };
}

/** webhook, n8n, Make, Zapier, Pabbly, Albato, Activepieces: plain JSON POST. */
export const webhookHandler: IntegrationHandler = (run) =>
	sendRequest(buildWebhookLike(run));
export const automationHandler: IntegrationHandler = webhookHandler;

/* ------------------------------ Chat messages ---------------------------- */

export interface ChatMessage {
	/** The message as a tree of formatting, for the preview and each app's markup. */
	content: ChatElement;
	fields: { name: string; value: string }[];
	links: { label: string; url: string }[];
}

const DEFAULT_CHAT_MESSAGE = "<p><strong>New form submission</strong></p>";

/** The same words with no formatting, for "plain text" settings. */
function plainContent(content: ChatElement): ChatElement {
	return { children: [renderChat(content, "plain")], tag: "root" };
}

function chatMessage(run: IntegrationRun, plain: boolean): ChatMessage {
	const { config, data, form, submission } = run;
	const fields = formatSubmissionFields(form, submission, config, {
		includeHidden: bool(data.include_hidden_fields_submission_data),
	});
	// The message may mention any field, including hidden ones that aren't listed.
	const { computed, values } = mentionContext(
		run,
		formatSubmissionFields(form, submission, config, { includeHidden: true })
	);
	const links: ChatMessage["links"] = [];
	if (bool(data.link_open_form, true)) {
		links.push({
			label: "Open form",
			url: shareUrl(config, form.slug, form.customDomain),
		});
	}
	if (bool(data.link_edit_form, true)) {
		links.push({
			label: "View submissions",
			url: `${config.appUrl}/dashboard/forms/${form.id}`,
		});
	}
	if (bool(data.link_edit_submission, true) && form.editableSubmissions) {
		links.push({
			label: "Edit submission",
			url: editSubmissionUrl(form, submission, config),
		});
	}
	const html = resolveMentions(
		str(data.message) || DEFAULT_CHAT_MESSAGE,
		values,
		{ computed: { ...systemVariables(run), ...computed }, mode: "html" }
	);
	const parsed = parseChatHtml(html);
	const content = renderChat(parsed, "plain")
		? parsed
		: parseChatHtml(`<p>${escapeHtml(`New submission for ${form.title}`)}</p>`);
	return {
		content: plain ? plainContent(content) : content,
		fields: bool(data.include_submission_data, true)
			? fields
					.filter((f) => f.display !== null)
					.map((f) => ({ name: f.name, value: displayValueToText(f.display) }))
			: [],
		links,
	};
}

function buildSlack(run: IntegrationRun): OutgoingRequest {
	const url = str(run.data.slack_webhook_url);
	const plain = parseSlackSettings(run.settings).format === "simple";
	const message = chatMessage(run, plain);
	const esc = (text: string) => escapeChat(text, "slack");
	if (plain) {
		// One line each, no formatting. Slack still reads <…> as links and
		// mentions with mrkdwn off, so the text is escaped all the same.
		const lines = [
			`${run.test ? "🧪 Test send — " : ""}${renderChat(message.content, "slack")}`,
			...message.fields.map((f) => `${esc(f.name)}: ${esc(f.value)}`),
			...message.links.map((l) => `${l.label}: ${esc(l.url)}`),
		];
		return { body: { mrkdwn: false, text: lines.join("\n") }, message, url };
	}
	const section = (text: string) => ({
		text: { text, type: "mrkdwn" },
		type: "section",
	});
	const prefix = run.test ? "🧪 *Test send* — " : "";
	const blocks = [section(`${prefix}${renderChat(message.content, "slack")}`)];
	if (message.fields.length > 0) {
		blocks.push(
			section(
				message.fields
					.map((f) => `*${esc(f.name)}*: ${esc(f.value)}`)
					.join("\n")
			)
		);
	}
	if (message.links.length > 0) {
		blocks.push(
			section(
				message.links
					.map((l) => `*${chatLink(l.label, l.url, "slack")}*`)
					.join("     ")
			)
		);
	}
	return { body: { blocks }, message, url };
}

export const slackHandler: IntegrationHandler = (run) => {
	if (!str(run.data.slack_webhook_url).startsWith("https://hooks.slack.com/")) {
		throw new Error(
			"Slack webhook URL must start with https://hooks.slack.com/"
		);
	}
	return sendRequest(buildSlack(run));
};

const escapeDiscord = (s: string) => escapeChat(s, "discord");
/** Answers must never ping anyone. */
const NO_PINGS = { allowed_mentions: { parse: [] } };

function buildDiscord(run: IntegrationRun): OutgoingRequest {
	const baseUrl = str(run.data.discord_webhook_url);
	const settings = parseDiscordSettings(run.settings);
	// Posting into a specific thread under the webhook's channel.
	const url = settings.threadId
		? `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}thread_id=${encodeURIComponent(settings.threadId)}`
		: baseUrl;
	const plain = settings.format === "simple";
	const message = chatMessage(run, plain);
	const content = renderChat(message.content, "discord");
	const testPrefix = run.test ? "🧪 **Test send** — " : "";
	const username =
		settings.username || run.branding?.appName || run.config.appName;
	if (plain) {
		const lines = [
			`${run.test ? "🧪 Test send — " : ""}${content}`,
			...message.fields.map(
				(f) => `${escapeDiscord(f.name)}: ${escapeDiscord(f.value)}`
			),
			...message.links.map((l) => `${l.label}: ${l.url}`),
		];
		return {
			message,
			url,
			body: {
				...NO_PINGS,
				avatar_url: settings.avatarUrl || undefined,
				content: lines.join("\n"),
				username,
			},
		};
	}
	const description = [
		...message.fields.map(
			(f) => `**${escapeDiscord(f.name)}**: ${escapeDiscord(f.value)}`
		),
		message.links.map((l) => `[${l.label}](${l.url})`).join(" • "),
	]
		.filter(Boolean)
		.join("\n");
	return {
		message,
		url,
		body: {
			...NO_PINGS,
			avatar_url: settings.avatarUrl || undefined,
			content: `${testPrefix}${content}`,
			embeds: description
				? [
						{
							color: Number.parseInt(run.form.color.replace("#", ""), 16) || 0,
							description,
							type: "rich",
						},
					]
				: [],
			tts: false,
			username,
		},
	};
}

export const discordHandler: IntegrationHandler = (run) => {
	if (
		!str(run.data.discord_webhook_url).startsWith(
			"https://discord.com/api/webhooks"
		)
	) {
		throw new Error(
			"Discord webhook URL must start with https://discord.com/api/webhooks"
		);
	}
	return sendRequest(buildDiscord(run));
};

const TELEGRAM_FORMATS = {
	HTML: "telegram-html",
	MarkdownV2: "telegram-markdown",
	None: "plain",
} as const;

function buildTelegram(run: IntegrationRun): OutgoingRequest {
	const token = process.env.TELEGRAM_BOT_TOKEN ?? "";
	const chatId = str(run.data.chat_id);
	const settings = parseTelegramSettings(run.settings);
	const format = TELEGRAM_FORMATS[settings.parseMode];
	const plain = format === "plain";
	const message = chatMessage(run, plain);
	const esc = (value: string) => escapeChat(value, format);
	const label = (name: string) => {
		if (plain) {
			return name;
		}
		return format === "telegram-html"
			? `<b>${esc(name)}</b>`
			: `*${esc(name)}*`;
	};
	const links = message.links.map((l) =>
		plain ? `${l.label}: ${l.url}` : chatLink(l.label, l.url, format)
	);
	const text = [
		`${run.test ? esc("🧪 TEST — ") : ""}${renderChat(message.content, format)}`,
		...message.fields.map((f) => `${label(f.name)}: ${esc(f.value)}`),
		links.join(plain ? "\n" : "  "),
	]
		.filter(Boolean)
		.join("\n");
	return {
		message,
		url: `https://api.telegram.org/bot${token}/sendMessage`,
		body: {
			chat_id: chatId,
			disable_notification: settings.silent,
			...(settings.parseMode === "None"
				? {}
				: { parse_mode: settings.parseMode }),
			text,
		},
	};
}

/** Needs TELEGRAM_BOT_TOKEN and a chat id (OpnForm linked chats through OAuth). */
export const telegramHandler: IntegrationHandler = (run) => {
	if (!(process.env.TELEGRAM_BOT_TOKEN && str(run.data.chat_id))) {
		throw new Error(
			"Telegram needs TELEGRAM_BOT_TOKEN on the server and a chat id"
		);
	}
	return sendRequest(buildTelegram(run));
};

/** Builds an integration's request without sending it, or null if it makes none (email). */
export function buildRequest(
	integrationId: string,
	run: IntegrationRun
): OutgoingRequest | null {
	switch (integrationId) {
		case "email":
		case "sharepoint":
			return null;
		case "slack":
			return buildSlack(run);
		case "discord":
			return buildDiscord(run);
		case "telegram":
			return buildTelegram(run);
		default:
			return buildWebhookLike(run);
	}
}

export const HANDLERS: Record<string, IntegrationHandler> = {
	activepieces: automationHandler,
	albato: automationHandler,
	discord: discordHandler,
	email: emailHandler,
	make: automationHandler,
	n8n: automationHandler,
	pabbly: automationHandler,
	sharepoint: (run) => deliverToSharePoint(run, (r) => pdfAttachment(r)),
	power_automate: automationHandler,
	slack: slackHandler,
	telegram: telegramHandler,
	webhook: webhookHandler,
	zapier: automationHandler,
};

/** Integration types the UI can configure, with labels. */
export const INTEGRATION_CATALOG = [
	{ id: "email", name: "Email notification", section: "Notifications" },
	{ id: "slack", name: "Slack", section: "Notifications" },
	{ id: "discord", name: "Discord", section: "Notifications" },
	{ id: "telegram", name: "Telegram", section: "Notifications" },
	{ id: "webhook", name: "Webhook", section: "Automation" },
	{ id: "n8n", name: "n8n", section: "Automation" },
	{ id: "zapier", name: "Zapier", section: "Automation" },
	{ id: "make", name: "Make", section: "Automation" },
	{ id: "pabbly", name: "Pabbly Connect", section: "Automation" },
	{ id: "activepieces", name: "Activepieces", section: "Automation" },
	{ id: "albato", name: "Albato", section: "Automation" },
	{ id: "power_automate", name: "Power Automate", section: "Automation" },
	{ id: "sharepoint", name: "SharePoint list", section: "Automation" },
	{ id: "incoming_webhook", name: "Incoming webhook", section: "Incoming" },
] as const;
