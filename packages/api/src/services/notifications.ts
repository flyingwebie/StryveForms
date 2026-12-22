/**
 * Email notifications are a `formIntegration` row with `integrationId:
 * "email"`. This file is the shared service layer behind:
 *  - routers/writer.ts's `notificationPreview`/`sendTest` (the web UI's
 *    "Email notifications" tab), and
 *  - services/agent/tools.ts's `previewEmailNotification`/
 *    `sendTestEmailNotification` (the MCP server + CLI).
 * Both front-ends render/send through the exact same `composeEmail` call,
 * so a preview always matches what a real send (or a test send) produces.
 */
import type { Database } from "@StryveForms/db";
import { formSubmission, workspace } from "@StryveForms/db/schema/forms";
import { isRichText } from "@StryveForms/emails/components/rich-text";
import {
	asDarkPreviewBranding,
	renderCustomEmailPreview,
} from "@StryveForms/emails/preview";
import {
	hasContent,
	resolveTemplateContent,
	substitutePlaceholders,
} from "@StryveForms/emails/template-content";
import {
	type EmailTextKey,
	STANDARD_EMAIL_SUBJECT,
} from "@StryveForms/forms/email-translations";
import { escapeHtml, mentionHtml } from "@StryveForms/forms/mentions";
import { LANGUAGES } from "@StryveForms/forms/settings";
import { SYSTEM_VARIABLE_IDS } from "@StryveForms/forms/system-variables";
import type { FormField } from "@StryveForms/forms/types";
import { answerFields } from "@StryveForms/forms/values";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import type { AppConfig, Services } from "../context";
import type { FormRow } from "../lib/serialize";
import { emailBranding } from "./instance";
import type { IntegrationRun } from "./integrations/handlers";
import {
	composeEmail,
	emailBody,
	pdfAttachment,
} from "./integrations/handlers";
import type { SubmissionRow } from "./integrations/payload";
import { EMAIL_FORMATS, type EmailFormat } from "./integrations/plain-email";
import { workspaceMailer } from "./mail";
import { sampleValueForField } from "./pdf/model";

/** Draft data for an email notification — a subset of the `formIntegration.data`
 * jsonb shape; every field is optional so a half filled-in draft can still be
 * previewed, and an agent can patch just one field at a time. Fields may be
 * `null` too: forms imported from OpnForm store unset values that way. */
export const notificationDataSchema = z
	.object({
		attach_pdf_template_id: z.string().nullish(),
		email_content: z.string().nullish(),
		/** "html" (designed, the default) or "text" (plain text, no design). */
		email_format: z.enum(EMAIL_FORMATS).nullish(),
		include_hidden_fields_submission_data: z.boolean().nullish(),
		include_submission_data: z.boolean().nullish(),
		link_edit_submission: z.boolean().nullish(),
		reply_to: z.string().nullish(),
		send_to: z.string().nullish(),
		sender_name: z.string().nullish(),
		senderId: z.string().nullish(),
		subject: z.string().nullish(),
		/** Subject and message per language; checked by `emailTranslations`. */
		translations: z.record(z.string(), z.unknown()).nullish(),
	})
	.passthrough();

/** The language to preview or test an email in. Unset: the form's own. */
export const notificationLanguageSchema = z.enum(LANGUAGES).optional();

export type NotificationData = z.infer<typeof notificationDataSchema>;

/** Picks a real submission to preview with, or falls back to sample values
 * for every field (same values the PDF "preview with sample data" uses), so
 * a brand-new form with zero submissions still shows a realistic preview. */
export async function previewSubmission(
	db: Database,
	form: FormRow,
	language?: string
): Promise<SubmissionRow> {
	const submission = await latestOrSampleSubmission(db, form);
	// The email under review decides the language, not whoever answered last.
	return {
		...submission,
		meta: { ...submission.meta, language: language ?? form.language },
	};
}

async function latestOrSampleSubmission(
	db: Database,
	form: FormRow
): Promise<SubmissionRow> {
	const [latest] = await db
		.select()
		.from(formSubmission)
		.where(
			and(
				eq(formSubmission.formId, form.id),
				eq(formSubmission.status, "completed")
			)
		)
		.orderBy(desc(formSubmission.createdAt))
		.limit(1);
	if (latest) {
		return latest;
	}
	const fields = answerFields(form.properties as FormField[]);
	const now = new Date();
	return {
		completionTime: null,
		createdAt: now,
		data: Object.fromEntries(
			fields.map((field) => [field.id, sampleValueForField(field)])
		),
		formId: form.id,
		id: "sample",
		idempotencyKey: null,
		legacyOpnformId: null,
		meta: {},
		publicId: "sample",
		status: "completed",
		updatedAt: now,
	} satisfies SubmissionRow;
}

/** Everything a preview/test send needs about the form's workspace. */
export async function loadWorkspaceContext(db: Database, form: FormRow) {
	const [ws] = await db
		.select()
		.from(workspace)
		.where(eq(workspace.id, form.workspaceId));
	return ws ?? null;
}

export interface NotificationPreviewResult {
	format: EmailFormat;
	fromAddress?: string;
	html: string;
	preheader: string;
	recipients: string[];
	replyTo?: string;
	senderName: string;
	subject: string;
}

const PREHEADER_LENGTH = 150;

/** A plain-text email shown as a mail client would: monospace-free, wrapped, no design. */
function plainTextPreviewHtml(text: string): string {
	return `<!doctype html><html><body style="margin:0;padding:24px;background:#ffffff;color:#18181b;font:14px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;white-space:pre-wrap;word-break:break-word">${escapeHtml(text)}</body></html>`;
}

/**
 * Renders the real email template with a draft's current data — the
 * "Email notifications" tab's live preview, and the `preview_email_notification`
 * agent tool, both call this.
 */
export async function previewEmailNotification(
	db: Database,
	services: Services,
	form: FormRow,
	data: NotificationData,
	{
		colorScheme,
		language,
	}: { colorScheme?: "light" | "dark"; language?: string } = {}
): Promise<NotificationPreviewResult> {
	const ws = await loadWorkspaceContext(db, form);
	const { senderAddress } = workspaceMailer(services, ws?.settings ?? {});
	const baseBranding = await emailBranding(db, services.config, {
		workspaceId: form.workspaceId,
	});
	const branding =
		colorScheme === "dark" ? asDarkPreviewBranding(baseBranding) : baseBranding;
	const submission = await previewSubmission(db, form, language);
	const composed = composeEmail({
		branding,
		config: services.config,
		data,
		form,
		senderAddress,
		submission,
		workspaceSettings: ws?.settings ?? null,
	});
	const { html, text } =
		composed.format === "text"
			? {
					html: plainTextPreviewHtml(composed.text ?? ""),
					text: composed.text ?? "",
				}
			: await renderCustomEmailPreview(composed.react, { colorScheme });
	const preheader =
		text
			.split("\n")
			.map((line) => line.trim())
			.find(Boolean) ?? composed.subject;
	return {
		format: composed.format,
		fromAddress: composed.fromAddress,
		html,
		preheader: preheader.slice(0, PREHEADER_LENGTH),
		recipients: composed.recipients,
		replyTo: composed.replyTo,
		senderName: composed.senderName,
		subject: composed.subject,
	};
}

const PARAGRAPH_BREAK = /\n\s*\n/;
const LINE_BREAK = /\n/g;

/** Standard copy may be plain text; the notification editor works with HTML. */
function standardBodyHtml(body: string): string {
	const html = isRichText(body)
		? body
		: body
				.split(PARAGRAPH_BREAK)
				.filter(hasContent)
				.map(
					(p) => `<p>${escapeHtml(p.trim()).replace(LINE_BREAK, "<br>")}</p>`
				)
				.join("");
	return substitutePlaceholders(html, {
		formTitle: mentionHtml({
			id: SYSTEM_VARIABLE_IDS.formTitle,
			name: "Form title",
		}),
	});
}

/**
 * What this form's emails say where their own subject or message is blank,
 * with the workspace's own wording (Settings → Email design → Content). The
 * editor shows these as the original to translate.
 */
export async function standardEmailTexts(
	db: Database,
	config: AppConfig,
	workspaceId: string
): Promise<Record<EmailTextKey, string>> {
	const branding = await emailBranding(db, config, { workspaceId });
	const { body } = resolveTemplateContent(
		"submission-notification",
		branding.templateContentOverrides?.["submission-notification"],
		{}
	);
	return {
		email_content: standardBodyHtml(body),
		subject: STANDARD_EMAIL_SUBJECT,
	};
}

export interface SendTestEmailResult {
	loggedOnly: boolean;
	ok: true;
	to: string;
}

/** Sends a draft email notification to `to` (the calling user's own email in the
 * web UI; any address an agent chooses), so it can be checked in a real inbox
 * before saving. */
export async function sendTestEmailNotification(
	db: Database,
	services: Services,
	form: FormRow,
	data: NotificationData,
	to: string,
	language?: string
): Promise<SendTestEmailResult> {
	const ws = await loadWorkspaceContext(db, form);
	const { mailer, senderAddress } = workspaceMailer(
		services,
		ws?.settings ?? {}
	);
	const branding = await emailBranding(db, services.config, {
		workspaceId: form.workspaceId,
	});
	const submission = await previewSubmission(db, form, language);
	const run: IntegrationRun = {
		branding,
		config: services.config,
		data,
		db,
		form,
		mailer,
		senderAddress,
		storage: services.storage,
		submission,
		workspaceSettings: ws?.settings ?? null,
	};
	const composed = composeEmail(run);
	const attachments = await pdfAttachment(run, composed.language).catch(
		(error: unknown): undefined => {
			console.error("[notifications] test email PDF attach failed", error);
		}
	);
	await mailer.send({
		attachments,
		from: composed.fromAddress
			? `${composed.senderName} <${composed.fromAddress}>`
			: undefined,
		...emailBody(composed),
		replyTo: composed.replyTo,
		subject: `[Test] ${composed.subject}`,
		to,
	});
	return { loggedOnly: mailer.logOnly, ok: true, to };
}
