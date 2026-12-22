import { getDictionary } from "@StryveForms/forms/dictionaries";
import {
	availableLanguages,
	type FormTranslations,
	localizeForm,
	resolveFormLanguage,
} from "@StryveForms/forms/localization";
import type { FormRow, PublicFormDto } from "./serialize";

/** What `@StryveForms/forms/localization` needs to know about a stored form. */
export function rowLanguages(row: Pick<FormRow, "language" | "translations">) {
	return {
		language: row.language,
		translations: (row.translations ?? {}) as FormTranslations,
	};
}

/** The language a respondent says they're reading, or the form's own when it doesn't have that one. */
export function rowLanguage(
	row: Pick<FormRow, "language" | "translations">,
	requested: string | undefined
): string {
	return resolveFormLanguage(rowLanguages(row), { requested });
}

/**
 * The public form in the visitor's language, with the built-in texts to go
 * with it. Only that one language is sent; unfinished or unused translations
 * never leave the server.
 */
export function localizePublicForm(
	dto: PublicFormDto,
	visitor: {
		preferred?: string[] | undefined;
		requested?: string | undefined;
	}
) {
	const language = resolveFormLanguage(dto, {
		preferred: visitor.preferred ?? [],
		requested: visitor.requested ?? null,
	});
	const localized = localizeForm(dto, language);
	const { locales: _locales, ...translations } = localized.translations;
	return {
		dictionary: getDictionary(language),
		form: { ...localized, translations },
		/** Every language this visitor can switch to, the form's own first. */
		languages: availableLanguages(dto),
	};
}
