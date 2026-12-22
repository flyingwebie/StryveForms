import {
	type LocaleString,
	languageName,
	type TranslatableString,
	textHash,
	toLanguage,
	translationBatches,
} from "@StryveForms/forms/localization";
import { appLocale, t } from "@StryveForms/i18n/t";
import { useQuery } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useMemo,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import { useTRPC, useTRPCClient } from "@/utils/trpc";
import { useEditor } from "../state/editor-context";

interface TranslateOptions {
	/** Show the language to visitors once everything is translated. */
	enable?: boolean;
	/** Replace texts a person wrote. Only for "translate this one again". */
	overwrite?: boolean;
}

interface TranslatorValue {
	/** Whether the workspace has an AI provider. Undefined while that's loading. */
	aiReady: boolean | undefined;
	/** Texts done per language that's being translated right now. */
	progress: Record<string, { done: number; total: number }>;
	/** Stops a running translation; what's already done stays. */
	stop: (language: string) => void;
	translate: (
		language: string,
		strings: TranslatableString[],
		options?: TranslateOptions
	) => Promise<void>;
}

const TranslatorContext = createContext<TranslatorValue | null>(null);

function reportFailures(language: string, failed: number) {
	if (failed === 0) {
		return;
	}
	toast.warning(
		failed === 1
			? t("One text couldn't be translated")
			: t("{failed} texts couldn't be translated", { failed }),
		{
			description: t(
				"They're marked in {language}. Try again, or write them yourself.",
				{ language: languageName(language, appLocale()) }
			),
		}
	);
}

/** What the AI answered, ready to store. Texts it skipped are left out. */
function toEntries(
	batch: TranslatableString[],
	translations: Record<string, string>
): Record<string, LocaleString> {
	return Object.fromEntries(
		batch.flatMap(({ key, source }) => {
			const text = translations[key];
			return text ? [[key, { source: textHash(source), text }]] : [];
		})
	);
}

/** Runs `step` for each batch, one at a time; providers limit parallel requests. Throws once stopped. */
async function inOrder<T>(
	batches: T[][],
	signal: AbortSignal,
	step: (batch: T[], done: number) => Promise<void>
) {
	let done = 0;
	for (const batch of batches) {
		signal.throwIfAborted();
		done += batch.length;
		// biome-ignore lint/performance/noAwaitInLoops: one request at a time on purpose
		await step(batch, done);
	}
}

/**
 * Runs AI translations for the form being edited. Lives above the settings
 * dialog's content, so a long translation carries on when the dialog closes.
 */
export function TranslatorProvider({ children }: { children: ReactNode }) {
	const { dispatch, meta, readOnly, state } = useEditor();
	const trpc = useTRPC();
	const client = useTRPCClient();
	const [progress, setProgress] = useState<TranslatorValue["progress"]>({});
	const runsRef = useRef(new Map<string, AbortController>());
	const { language: from, title } = state.settings;

	const credential = useQuery({
		...trpc.ai.credential.get.queryOptions({ workspaceId: meta.workspaceId }),
		enabled: !readOnly,
	});
	// biome-ignore lint/suspicious/noUnnecessaryConditions: isPending is a runtime query-status flag
	const aiReady = credential.isPending ? undefined : Boolean(credential.data);

	const stop = useCallback((language: string) => {
		runsRef.current.get(language)?.abort();
	}, []);

	const translate = useCallback<TranslatorValue["translate"]>(
		async (language, strings, options = {}) => {
			const to = toLanguage(language);
			if (!to || strings.length === 0 || runsRef.current.has(language)) {
				return;
			}
			const run = new AbortController();
			runsRef.current.set(language, run);
			const total = strings.length;
			let failed = 0;
			const report = (done: number) =>
				setProgress((all) => ({ ...all, [language]: { done, total } }));
			report(0);
			try {
				await inOrder(
					translationBatches(strings),
					run.signal,
					async (batch, done) => {
						const reply = await client.ai.translateForm.mutate(
							{
								formId: meta.id,
								formTitle: title.slice(0, 255),
								from,
								items: batch.map(({ html, key, label, source }) => ({
									html,
									key,
									label,
									source,
								})),
								to,
							},
							{ signal: run.signal }
						);
						dispatch({
							entries: toEntries(batch, reply.translations),
							language,
							overwrite: options.overwrite,
							type: "addTranslations",
						});
						failed += reply.failed.length;
						report(done);
					}
				);
				if (options.enable && failed === 0) {
					dispatch({
						enable: true,
						entries: {},
						language,
						type: "addTranslations",
					});
				}
				reportFailures(language, failed);
			} catch (error) {
				if (run.signal.aborted) {
					return;
				}
				toast.error(
					t("Couldn't translate to {language}", {
						language: languageName(language, appLocale()),
					}),
					{
						description:
							error instanceof Error ? error.message : t("Please try again."),
					}
				);
			} finally {
				runsRef.current.delete(language);
				setProgress(({ [language]: _finished, ...others }) => others);
			}
		},
		[client, dispatch, from, meta.id, title]
	);

	const value = useMemo(
		() => ({ aiReady, progress, stop, translate }),
		[aiReady, progress, stop, translate]
	);
	return <TranslatorContext value={value}>{children}</TranslatorContext>;
}

export function useTranslator(): TranslatorValue {
	const value = useContext(TranslatorContext);
	if (!value) {
		throw new Error("useTranslator must be used within a TranslatorProvider");
	}
	return value;
}
