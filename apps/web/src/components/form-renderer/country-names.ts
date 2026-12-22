import { COUNTRY_CODES } from "@StryveForms/ui/components/phone-input";
import { useEffect, useState } from "react";
import { useFormLocale } from "./form-locale";

/**
 * Country names in the form's language, from the browser itself. Undefined
 * (so: English) for the first render, because the server's names can differ
 * slightly from the browser's and the two renders have to match.
 */
export function useCountryNames(): Record<string, string> | undefined {
	const { language } = useFormLocale();
	const [names, setNames] = useState<Record<string, string>>();
	useEffect(() => {
		if (language === "en") {
			setNames(undefined);
			return;
		}
		const display = new Intl.DisplayNames([language], { type: "region" });
		setNames(
			Object.fromEntries(
				COUNTRY_CODES.map((code) => [code, display.of(code) ?? code])
			)
		);
	}, [language]);
	return names;
}
