import type { formSubmission } from "@StryveForms/db/schema/forms";
import type { FormDictionary } from "@StryveForms/forms/dictionary";
import { displayAnswers } from "@StryveForms/forms/localization";
import { resolveMentions, stripHtml } from "@StryveForms/forms/mentions";
import { SYSTEM_VARIABLE_IDS } from "@StryveForms/forms/system-variables";
import type { FormField } from "@StryveForms/forms/types";
import {
	answerFields,
	type DisplayValue,
	type FormatOptions,
	formatFieldValue,
	isCheckedAnswer,
	textBlockFields,
} from "@StryveForms/forms/values";

import type { AppConfig } from "../../context";
import { shareUrl, submissionFileUrl } from "../../lib/files";
import type { FormRow } from "../../lib/serialize";
import { sanitizeRichText } from "../sanitize";

export type SubmissionRow = typeof formSubmission.$inferSelect;

/** File links in notifications stay valid for 7 days. */
const NOTIFICATION_FILE_TTL = 7 * 24 * 60 * 60;

export interface FormattedField {
	display: DisplayValue;
	hidden: boolean;
	id: string;
	name: string;
	raw: unknown;
	type: string;
}

/** An answer as its respondent read it: translated options, "Yes"/"No" in their language. */
function translatedAnswer(
	field: FormField,
	raw: unknown,
	dictionary: FormDictionary,
	options: FormatOptions
): DisplayValue {
	if (field.type === "checkbox" && formatFieldValue(field, raw) !== null) {
		return isCheckedAnswer(raw) ? dictionary.yes : dictionary.no;
	}
	const shown = displayAnswers([field], { [field.id]: raw }, dictionary);
	return formatFieldValue(field, shown[field.id], options);
}

/** `dictionary`: for a form that was localized first, to show the answers in that language too. */
export function formatSubmissionFields(
	form: FormRow,
	submission: SubmissionRow,
	config: AppConfig,
	options: {
		dictionary?: FormDictionary | undefined;
		includeHidden?: boolean;
		keepHtml?: boolean;
	} = {}
): FormattedField[] {
	const fields = answerFields(form.properties as FormField[]);
	return fields
		.filter((field) => options.includeHidden || !field.hidden)
		.map((field) => {
			const raw = submission.data[field.id];
			const format: FormatOptions = {
				fileUrl: (_id, name) =>
					submissionFileUrl(config, form.id, name, NOTIFICATION_FILE_TTL),
				keepHtml: options.keepHtml,
			};
			return {
				display: options.dictionary
					? translatedAnswer(field, raw, options.dictionary, format)
					: formatFieldValue(field, raw, format),
				hidden: Boolean(field.hidden),
				id: field.id,
				name: field.name,
				raw,
				type: field.type,
			};
		});
}

/**
 * Adds `nf-text` blocks flagged `include_in_email` (see `textBlockFields`)
 * to an email's answer rows, resolving @mentions inside their content
 * against the already-computed `values`/`computed` (the real answers) and
 * sanitizing the result the same way every other rich-text HTML is
 * sanitized before an email goes out. Merged back into the form's own
 * field order — not just appended — so a text block interleaved between
 * two questions shows between them in the "Include submission data" table
 * too. A no-op (returns `fields` unchanged) when the form has no such
 * block, so callers can call this unconditionally.
 */
export function withTextBlocks(
	form: FormRow,
	fields: FormattedField[],
	channel: "email",
	values: Record<string, unknown>,
	computed: Record<string, unknown>,
	options: { includeHidden?: boolean; keepHtml?: boolean } = {}
): FormattedField[] {
	const properties = form.properties as FormField[];
	const blocks = textBlockFields(properties, channel).filter(
		(field) => options.includeHidden || !field.hidden
	);
	if (blocks.length === 0) {
		return fields;
	}
	const order = new Map(properties.map((field, index) => [field.id, index]));
	const blockRows: FormattedField[] = blocks.map((field) => {
		const resolved = resolveMentions(field.content ?? "", values, {
			computed,
		});
		return {
			display: options.keepHtml
				? sanitizeRichText(resolved)
				: stripHtml(resolved),
			hidden: Boolean(field.hidden),
			id: field.id,
			name: field.name,
			raw: field.content ?? "",
			type: field.type,
		};
	});
	return [...fields, ...blockRows].sort(
		(a, b) =>
			(order.get(a.id) ?? Number.POSITIVE_INFINITY) -
			(order.get(b.id) ?? Number.POSITIVE_INFINITY)
	);
}

/** Values for mention resolution: answers with files turned into links. */
export function mentionValues(
	fields: FormattedField[]
): Record<string, unknown> {
	return Object.fromEntries(
		fields.map((f) => {
			if (
				Array.isArray(f.display) &&
				f.display.some((d) => typeof d !== "string")
			) {
				return [f.id, (f.display as { url: string }[]).map((d) => d.url)];
			}
			return [f.id, f.raw];
		})
	);
}

/**
 * `data` keyed by each field's label, for tools that build their mapping UI
 * from the payload's keys (Power Automate, SharePoint). A label used twice
 * gets " (2)", " (3)"… so no answer is lost; a field without a label falls
 * back to its id.
 */
function keysByName(fields: FormattedField[]): string[] {
	const seen = new Map<string, number>();
	return fields.map((f) => {
		const base = f.name.trim() || f.id;
		const count = (seen.get(base) ?? 0) + 1;
		seen.set(base, count);
		return count === 1 ? base : `${base} (${count})`;
	});
}

export function editSubmissionUrl(
	form: FormRow,
	submission: SubmissionRow,
	config: AppConfig
) {
	return `${shareUrl(config, form.slug, form.customDomain)}?submission_id=${submission.publicId}`;
}

/** OpnForm-compatible webhook body, so existing automations keep working. */
export function webhookPayload(
	form: FormRow,
	submission: SubmissionRow,
	config: AppConfig,
	{
		flat = false,
		includeMetadata = true,
		legacy = true,
		named = false,
		test = false,
	}: {
		/** "flat": `data` is `{ id: value }` — simplest shape for no-code tools. */
		flat?: boolean;
		includeMetadata?: boolean;
		legacy?: boolean;
		/** "named": `data` is `{ "Field label": value }` — reads well in Power Automate. */
		named?: boolean;
		/** Marks a "Send test" payload so the receiver can tell it apart. */
		test?: boolean;
	} = {}
) {
	const fields = formatSubmissionFields(form, submission, config, {
		includeHidden: true,
	});
	const fieldValue = (f: FormattedField) =>
		Array.isArray(f.display) && f.display.some((d) => typeof d !== "string")
			? (f.display as { url: string }[]).map((d) => d.url)
			: f.raw;
	const namedKeys = named ? keysByName(fields) : [];
	let data: Record<string, unknown>;
	if (named) {
		data = Object.fromEntries(
			fields.map((f, i) => [namedKeys[i], fieldValue(f)])
		);
	} else if (flat) {
		data = Object.fromEntries(fields.map((f) => [f.id, fieldValue(f)]));
	} else {
		data = Object.fromEntries(
			fields.map((f) => [
				f.id,
				{ name: f.name, type: f.type, value: fieldValue(f) },
			])
		);
	}
	const payload: Record<string, unknown> = {
		form_id: form.id,
		form_slug: form.slug,
		form_title: form.title,
		submission_id: submission.publicId,
		created_at: submission.createdAt.toISOString(),
		data,
	};
	if (legacy) {
		payload.submission = Object.fromEntries(
			fields.map((f) => [f.name, fieldValue(f)])
		);
		payload.message =
			"Please do not use the `submission` field. It is deprecated; use `data` instead.";
	}
	if (form.editableSubmissions) {
		payload.edit_link = editSubmissionUrl(form, submission, config);
	}
	const { attribution } = submission.meta as { attribution?: unknown };
	if (
		includeMetadata &&
		attribution &&
		typeof attribution === "object" &&
		Object.keys(attribution).length > 0
	) {
		payload.meta = { attribution };
	}
	if (test) {
		payload.test = true;
	}
	return payload;
}

/** Variables every form has, next to its own fields. Ids match SYSTEM_VARIABLES. */
export function systemVariables(run: {
	config: AppConfig;
	form: FormRow;
	submission: SubmissionRow;
}): Record<string, string> {
	return {
		[SYSTEM_VARIABLE_IDS.formTitle]: run.form.title,
		[SYSTEM_VARIABLE_IDS.submissionId]: run.submission.publicId,
		[SYSTEM_VARIABLE_IDS.submissionsUrl]: `${run.config.appUrl}/dashboard/forms/${run.form.id}`,
		[SYSTEM_VARIABLE_IDS.submittedAt]: `${run.submission.createdAt
			.toISOString()
			.slice(0, 16)
			.replace("T", " ")} UTC`,
	};
}
