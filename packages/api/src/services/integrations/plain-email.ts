/**
 * The "Plain text" format of an email notification: no design, no HTML part,
 * just the message, the answers and links as text. Some people prefer it, and
 * it reads like a normal email in every client.
 */
import { stripHtml } from "@StryveForms/forms/mentions";
import {
	type DisplayValue,
	displayValueToText,
} from "@StryveForms/forms/values";

export const EMAIL_FORMATS = ["html", "text"] as const;
export type EmailFormat = (typeof EMAIL_FORMATS)[number];

export function emailFormatOf(value: unknown): EmailFormat {
	return value === "text" ? "text" : "html";
}

const LINK = /<a\b[^>]*?\bhref=(["'])(.*?)\1[^>]*>(.*?)<\/a>/gis;
const LIST_ITEM = /<li\b[^>]*>/gi;
const TAGS = /<[^>]+>/g;
const SEPARATOR = "----";

/** Rich text to plain text: links keep their address, list items get a dash. */
export function htmlToPlainText(html: string): string {
	const withLinks = html.replace(LINK, (_match, _quote, href, label) => {
		const text = stripHtml(String(label).replace(TAGS, ""));
		return text && text !== href ? `${text} (${href})` : String(href);
	});
	return stripHtml(withLinks.replace(LIST_ITEM, "<li>- "));
}

export interface PlainEmailField {
	display: DisplayValue;
	name: string;
}

/** The whole plain-text body: message, then the answers, then the edit link. */
export function plainTextEmail({
	contentHtml,
	editButtonText,
	editUrl,
	fields,
	includeSubmissionData,
}: {
	contentHtml: string;
	editButtonText: string;
	editUrl: string | null;
	fields: readonly PlainEmailField[];
	includeSubmissionData: boolean;
}): string {
	const parts = [htmlToPlainText(contentHtml)];
	if (includeSubmissionData && fields.length > 0) {
		const answers = fields.map((field) => {
			const value = displayValueToText(field.display).trim() || "-";
			return value.includes("\n")
				? `${field.name}:\n${value}`
				: `${field.name}: ${value}`;
		});
		parts.push(SEPARATOR, answers.join("\n\n"));
	}
	if (editUrl) {
		parts.push(`${editButtonText}: ${editUrl}`);
	}
	return parts.filter(Boolean).join("\n\n");
}
