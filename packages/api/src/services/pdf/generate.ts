/**
 * Shared "render a template's PDF" helpers, used by the owner
 * download/preview routes, the respondent download, the "attach PDF" email
 * integration and the bulk ZIP export — so they all compute
 * fields/filename/language the same way.
 */

import type { Database } from "@StryveForms/db";
import { pdfTemplate } from "@StryveForms/db/schema/features";
import type { formSubmission } from "@StryveForms/db/schema/forms";
import { getDictionary } from "@StryveForms/forms/dictionaries";
import type { FormDictionary } from "@StryveForms/forms/dictionary";
import { localizeForm } from "@StryveForms/forms/localization";
import type { FormField } from "@StryveForms/forms/types";
import { answerFields } from "@StryveForms/forms/values";
import { and, eq } from "drizzle-orm";

import type { Services } from "../../context";
import { rowLanguages } from "../../lib/public-language";
import type { FormRow } from "../../lib/serialize";
import type { PdfPage, PdfZone } from "./model";
import { renderFilenamePattern } from "./model";
import { renderPdf } from "./render";
import {
	alignZonesForLanguage,
	canDrawLanguage,
	isPdfTranslated,
	localizeZones,
	pdfTranslations,
} from "./translations";

export type PdfTemplateRow = typeof pdfTemplate.$inferSelect;
export type SubmissionRow = typeof formSubmission.$inferSelect;

/** What a template is filled in with: a submission, or sample values. */
export interface PdfAnswers {
	createdAt: Date;
	publicId: string;
	values: Record<string, unknown>;
}

export interface PdfLanguageOptions {
	/** Needed to use another template for a language. */
	db?: Database | undefined;
	/** The language to render in, if the template has it. Unset: the original. */
	language?: string | undefined;
}

/** The template as it's drawn: original, or in the respondent's language. */
interface PdfVersion {
	/** Set when the PDF is in a translation. */
	dictionary?: FormDictionary;
	fields: FormField[];
	language?: string;
	template: PdfTemplateRow;
	title: string;
	zones: PdfZone[];
}

/** The template picked for this language in the original's settings, if it's still there. */
async function languageTemplate(
	template: PdfTemplateRow,
	{ db, language }: PdfLanguageOptions
): Promise<PdfTemplateRow | null> {
	const id = language
		? pdfTranslations(template.settings)[language]?.templateId
		: undefined;
	if (!(db && id) || id === template.id) {
		return null;
	}
	const [row] = await db
		.select()
		.from(pdfTemplate)
		.where(
			and(eq(pdfTemplate.id, id), eq(pdfTemplate.formId, template.formId))
		);
	return row ?? null;
}

async function pdfVersion(
	original: PdfTemplateRow,
	form: FormRow,
	options: PdfLanguageOptions
): Promise<PdfVersion> {
	const removed = form.removedProperties as FormField[];
	const properties = form.properties as FormField[];
	const { language } = options;
	const source = rowLanguages(form);
	const asIs = (row: PdfTemplateRow): PdfVersion => ({
		fields: answerFields(properties, removed),
		template: row,
		title: form.title,
		zones: row.zones as PdfZone[],
	});
	if (
		!(language && source.translations.locales?.[language]) ||
		language === form.language
	) {
		return asIs(original);
	}
	const chosen = await languageTemplate(original, options);
	const template = chosen ?? original;
	const allFields = [...properties, ...removed];
	const isTranslated =
		chosen !== null || isPdfTranslated(template, allFields, language);
	if (!(isTranslated && canDrawLanguage(language))) {
		return asIs(template);
	}
	const localized = localizeForm(
		{ ...form, ...source, properties: allFields },
		language
	);
	const localizedFields = localized.properties as FormField[];
	const dictionary = getDictionary(language);
	const zones = localizeZones(template.zones as PdfZone[], {
		dictionary,
		fields: allFields,
		localizedFields,
		strings: pdfTranslations(template.settings)[language]?.strings ?? {},
	});
	// Another template was laid out for this language by hand.
	const keepsLayout = chosen !== null || template.sourceFileKey !== null;
	return {
		dictionary,
		fields: answerFields(localizedFields),
		language,
		template,
		title: localized.title,
		zones: keepsLayout
			? zones
			: alignZonesForLanguage(zones, { from: form.language, to: language }),
	};
}

export async function renderTemplatePdf(
	services: Services,
	original: PdfTemplateRow,
	form: FormRow,
	answers: PdfAnswers,
	options: PdfLanguageOptions = {}
): Promise<{ bytes: Uint8Array; filename: string }> {
	const { dictionary, fields, language, template, title, zones } =
		await pdfVersion(original, form, options);
	const bytes = await renderPdf({
		dictionary,
		fields,
		form: { id: form.id, title },
		language,
		pages: template.pages as PdfPage[],
		services,
		sourceFileKey: template.sourceFileKey,
		submissionMeta: {
			createdAt: answers.createdAt,
			publicId: answers.publicId,
		},
		values: answers.values,
		zones,
	});
	const filename = renderFilenamePattern(template.filenamePattern, {
		date: answers.createdAt.toISOString().slice(0, 10),
		formTitle: title,
		submissionId: answers.publicId,
		templateName: template.name,
	});
	return { bytes, filename };
}

export function renderTemplatePdfForSubmission(
	services: Services,
	template: PdfTemplateRow,
	form: FormRow,
	submission: SubmissionRow,
	options: PdfLanguageOptions = {}
): Promise<{ bytes: Uint8Array; filename: string }> {
	return renderTemplatePdf(
		services,
		template,
		form,
		{
			createdAt: submission.createdAt,
			publicId: submission.publicId,
			values: submission.data as Record<string, unknown>,
		},
		options
	);
}
