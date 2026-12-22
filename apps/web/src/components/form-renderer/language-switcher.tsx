import { languageName } from "@StryveForms/forms/localization";
import { GlobeIcon } from "lucide-react";
import { useFormLocale } from "./form-locale";

/** Lets a respondent change the form's language. Answers given so far stay. */
export function LanguageSwitcher({
	languages,
	onChange,
}: {
	languages: readonly string[];
	onChange: (language: string) => void;
}) {
	const { dict, language } = useFormLocale();
	if (languages.length < 2) {
		return null;
	}
	return (
		<div className="sf-language mx-auto mb-3 flex w-full max-w-2xl justify-end pt-3">
			<label className="flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-neutral-600 text-xs focus-within:ring-2 focus-within:ring-[var(--color-form)] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
				<GlobeIcon aria-hidden="true" className="size-3.5 shrink-0" />
				<span className="sr-only">{dict.language}</span>
				<select
					className="cursor-pointer bg-transparent outline-none dark:bg-neutral-900"
					onChange={(event) => onChange(event.target.value)}
					value={language}
				>
					{languages.map((code) => (
						<option key={code} lang={code} value={code}>
							{languageName(code)}
						</option>
					))}
				</select>
			</label>
		</div>
	);
}
