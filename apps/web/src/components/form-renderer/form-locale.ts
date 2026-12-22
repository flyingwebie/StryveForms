import { ENGLISH, type FormDictionary } from "@StryveForms/forms/dictionary";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext } from "react";

import { useTRPC } from "@/utils/trpc";

export interface FormLocaleValue {
	dict: FormDictionary;
	/** Language code of the form as it's shown, for dates and country names. */
	language: string;
}

/**
 * The language a form is shown in, for everything the renderer writes itself
 * (buttons, hints, errors). The owner's own texts are already translated in
 * the form (`localizeForm`).
 */
export const FormLocaleContext = createContext<FormLocaleValue>({
	dict: ENGLISH,
	language: "en",
});

export function useFormLocale(): FormLocaleValue {
	return useContext(FormLocaleContext);
}

/**
 * The built-in texts for `language`. The public page gets them with the form
 * (`given`); previews inside the app load them, showing English meanwhile.
 */
export function useFormDictionary(
	language: string,
	given?: FormDictionary
): FormDictionary {
	const trpc = useTRPC();
	const query = useQuery({
		...trpc.public.dictionary.queryOptions({ language }),
		enabled: !given && language !== "en",
		staleTime: Number.POSITIVE_INFINITY,
	});
	return given ?? query.data ?? ENGLISH;
}
