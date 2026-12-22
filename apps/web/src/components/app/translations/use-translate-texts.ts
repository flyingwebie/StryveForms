import type { FormDto } from "@StryveForms/api/lib/serialize";
import { emailTextHash } from "@StryveForms/forms/email-translations";
import {
	type LocaleString,
	languageName,
	toLanguage,
	translationBatches,
} from "@StryveForms/forms/localization";
import { appLocale, t } from "@StryveForms/i18n/t";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { useTRPCClient } from "@/utils/trpc";

export interface TextToTranslate {
	html: boolean;
	key: string;
	/** What the text is, in English, so the model reads short words in context. */
	label: string;
	source: string;
}

/**
 * Translates an email's or PDF's texts with the workspace's AI provider.
 * `onTranslated` gets each finished batch, so a failure halfway keeps what
 * was already done.
 */
export function useTranslateTexts(
	form: FormDto,
	onTranslated: (
		language: string,
		entries: Record<string, LocaleString>
	) => void
) {
	const client = useTRPCClient();
	const mutation = useMutation({
		mutationFn: async ({
			items,
			language,
		}: {
			items: TextToTranslate[];
			language: string;
		}): Promise<number> => {
			const from = toLanguage(form.language);
			const to = toLanguage(language);
			if (!(from && to)) {
				return 0;
			}
			let failedCount = 0;
			for (const batch of translationBatches(items)) {
				// biome-ignore lint/performance/noAwaitInLoops: one request at a time, providers limit how many run at once
				const { failed, translations } = await client.ai.translateForm.mutate({
					formId: form.id,
					formTitle: form.title.slice(0, 255),
					from,
					items: batch,
					to,
				});
				failedCount += failed.length;
				const entries: Record<string, LocaleString> = {};
				for (const { key, source } of batch) {
					const text = translations[key];
					if (text) {
						entries[key] = { source: emailTextHash(source), text };
					}
				}
				onTranslated(language, entries);
			}
			return failedCount;
		},
		onError: (error, { language }) =>
			toast.error(
				t("Couldn't translate to {language}", {
					language: languageName(language, appLocale()),
				}),
				{ description: error.message }
			),
		onSuccess: (failed) => {
			if (failed > 0) {
				toast.warning(
					failed === 1
						? t("One text couldn't be translated")
						: t("{failed} texts couldn't be translated", { failed }),
					{ description: t("Try again, or write it yourself.") }
				);
			}
		},
	});

	return {
		isPending: mutation.isPending,
		isTranslating: (key: string) =>
			mutation.isPending &&
			mutation.variables.items.some((item) => item.key === key),
		translate: (items: TextToTranslate[], language: string) => {
			if (items.length > 0) {
				mutation.mutate({ items, language });
			}
		},
	};
}
