import type { FormDto } from "@StryveForms/api/lib/serialize";
import { languageName, toLanguage } from "@StryveForms/forms/localization";
import { appLocale, t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** Languages the form was given besides its own, whether or not visitors get them yet. */
export function formLanguages(form: FormDto): string[] {
	return Object.keys(form.translations.locales ?? {})
		.filter((code) => code !== form.language && toLanguage(code) === code)
		.sort();
}

/** Opens the form's own language settings, where languages are added. */
export function FormLanguagesLink({
	children,
	form,
}: {
	children: ReactNode;
	form: FormDto;
}) {
	return (
		<Link
			className="underline"
			params={{ formId: form.id }}
			search={{ settings: "languages" }}
			to="/editor/$formId"
		>
			{children}
		</Link>
	);
}

/** Picks which language's texts are being written. */
export function LanguagePicker({
	form,
	includeOriginal = true,
	label,
	language,
	onChange,
}: {
	form: FormDto;
	includeOriginal?: boolean;
	label: string;
	language: string;
	onChange: (language: string) => void;
}) {
	const languages = formLanguages(form);
	return (
		<fieldset className="space-y-1.5">
			<legend className="font-medium text-sm">{label}</legend>
			<div className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg border border-border p-0.5">
				{(includeOriginal ? [form.language, ...languages] : languages).map(
					(code) => (
						<Button
							aria-pressed={code === language}
							key={code}
							onClick={() => onChange(code)}
							size="sm"
							type="button"
							variant={code === language ? "secondary" : "ghost"}
						>
							{code === form.language
								? t("{language} (original)", {
										language: languageName(code, appLocale()),
									})
								: languageName(code, appLocale())}
						</Button>
					)
				)}
			</div>
		</fieldset>
	);
}
