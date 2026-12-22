import {
	type FormLocale,
	type LocaleString,
	languageName,
	pruneLocale,
	stringsToTranslate,
	type TranslatableString,
	toLanguage,
	translatableStrings,
	translationStatus,
} from "@StryveForms/forms/localization";
import { type FormSettings, LANGUAGES } from "@StryveForms/forms/settings";
import { appLocale, t, tr } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import { Label } from "@StryveForms/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import { Progress } from "@StryveForms/ui/components/progress";
import { Switch } from "@StryveForms/ui/components/switch";
import { Link } from "@tanstack/react-router";
import {
	ChevronDownIcon,
	PlusIcon,
	SparklesIcon,
	Trash2Icon,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import ConfirmDialog from "@/components/app/confirm-dialog";
import { useEditor } from "../state/editor-context";
import { SettingsFullRow, SettingsRow, SettingsSection } from "./settings-row";
import { TranslationEditor } from "./translation-editor";
import { useTranslator } from "./translator-context";

type Translations = FormSettings["translations"];

const LANGUAGE_OPTIONS = LANGUAGES.map((code) => ({
	code,
	name: languageName(code, appLocale()),
})).sort((a, b) => a.name.localeCompare(b.name, "en"));

/** How far a language is, in one short sentence. */
function LocaleSummary({
	locale,
	strings,
}: {
	locale: FormLocale;
	strings: TranslatableString[];
}) {
	let missing = 0;
	let outdated = 0;
	for (const { key, source } of strings) {
		const status = translationStatus(locale.strings[key], source);
		missing += status === "missing" ? 1 : 0;
		outdated += status === "outdated" ? 1 : 0;
	}
	if (missing === 0 && outdated === 0) {
		return <Badge variant="success">{t("Complete")}</Badge>;
	}
	return (
		<>
			{missing > 0 ? (
				<Badge variant="warning">
					{t("{missing} of {count} not translated", {
						missing,
						count: strings.length,
					})}
				</Badge>
			) : null}
			{outdated > 0 ? (
				<Badge variant="warning">
					{t("{outdated} out of date", { outdated })}
				</Badge>
			) : null}
		</>
	);
}

function LanguageCard({
	defaultOpen,
	language,
	locale,
	onChange,
	onRemove,
	strings,
}: {
	/** Start with the texts showing, for a language that's going to be written by hand. */
	defaultOpen: boolean;
	language: string;
	locale: FormLocale;
	onChange: (locale: FormLocale) => void;
	onRemove: () => void;
	strings: TranslatableString[];
}) {
	const { aiReady, progress, stop, translate } = useTranslator();
	const [open, setOpen] = useState(defaultOpen);
	const [confirming, setConfirming] = useState(false);
	const id = useId();
	const running = progress[language];
	const todo = stringsToTranslate(strings, locale);
	const name = languageName(language, appLocale());
	const isEmpty = Object.keys(locale.strings).length === 0;
	let toggleLabel = isEmpty ? t("Write translations") : t("Review and edit");
	if (open) {
		toggleLabel = t("Close translations");
	}

	function setEntry(key: string, entry: LocaleString | null) {
		const { [key]: _previous, ...others } = locale.strings;
		onChange(
			pruneLocale(
				{ ...locale, strings: entry ? { ...others, [key]: entry } : others },
				strings
			)
		);
	}

	return (
		<div className="rounded-xl border border-border">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
				<h3 className="font-medium text-sm">{name}</h3>
				<LocaleSummary locale={locale} strings={strings} />
				<div className="ms-auto flex items-center gap-2">
					<Label className="text-muted-foreground text-xs" htmlFor={id}>
						{t("Show to visitors")}
					</Label>
					<Switch
						checked={locale.enabled}
						id={id}
						onCheckedChange={(enabled) => onChange({ ...locale, enabled })}
					/>
				</div>
				<div className="flex w-full flex-wrap items-center gap-2">
					{running ? (
						<>
							<Progress
								aria-label={t("Translating to {name}", { name })}
								className="min-w-32 flex-1"
								value={(running.done / running.total) * 100}
							/>
							<span
								aria-live="polite"
								className="text-muted-foreground text-xs tabular-nums"
							>
								{t("{done} of {total}", {
									done: running.done,
									total: running.total,
								})}
							</span>
							<Button
								onClick={() => stop(language)}
								size="sm"
								type="button"
								variant="outline"
							>
								{t("Stop")}
							</Button>
						</>
					) : (
						<>
							{aiReady && todo.length > 0 ? (
								<Button
									onClick={() =>
										translate(language, todo, {
											enable: isEmpty,
										})
									}
									size="sm"
									type="button"
								>
									<SparklesIcon />
									{t(
										"Translate {count, plural, one {# text} other {# texts}} with AI",
										{ count: todo.length }
									)}
								</Button>
							) : null}
							<Button
								aria-expanded={open}
								onClick={() => setOpen(!open)}
								size="sm"
								type="button"
								variant="outline"
							>
								{toggleLabel}
								<ChevronDownIcon
									className={open ? "rotate-180 transition" : "transition"}
								/>
							</Button>
							<Button
								aria-label={t("Remove {name}", { name })}
								className="ms-auto"
								onClick={() => setConfirming(true)}
								size="icon-sm"
								type="button"
								variant="ghost"
							>
								<Trash2Icon />
							</Button>
						</>
					)}
				</div>
				{locale.enabled || isEmpty || running ? null : (
					<p className="w-full text-muted-foreground text-xs">
						{t(
							"Visitors don't get this language yet. Turn on “Show to visitors” when it's ready; texts you haven't translated show the original."
						)}
					</p>
				)}
			</div>
			{open ? (
				<div className="border-border border-t p-4">
					<TranslationEditor
						language={language}
						locale={locale}
						onChange={setEntry}
						strings={strings}
					/>
				</div>
			) : null}
			<ConfirmDialog
				confirmLabel={t("Remove language")}
				description={t(
					"Its translations are deleted, including the ones you wrote. Visitors who read this language will see the form in its own language."
				)}
				onConfirm={() => {
					setConfirming(false);
					onRemove();
				}}
				onOpenChange={setConfirming}
				open={confirming}
				title={t("Remove {name}?", { name })}
			/>
		</div>
	);
}

export function LanguagesSection() {
	const { patch, readOnly, state } = useEditor();
	const { aiReady, translate } = useTranslator();
	const { settings } = state;
	const { language: original, translations } = settings;
	const [adding, setAdding] = useState("");
	const [byHand, setByHand] = useState<string | null>(null);
	const strings = useMemo(() => translatableStrings(settings), [settings]);

	const locales = translations.locales ?? {};
	const added = Object.keys(locales).filter((code) => code !== original);
	const addable = LANGUAGE_OPTIONS.filter(
		({ code }) => code !== original && !added.includes(code)
	);

	const patchTranslations = (update: Partial<Translations>) =>
		patch({ translations: { ...translations, ...update } });

	function addLanguage() {
		if (!adding) {
			return;
		}
		patchTranslations({
			locales: { ...locales, [adding]: { enabled: false, strings: {} } },
		});
		if (aiReady) {
			translate(adding, strings, { enable: true });
		} else {
			setByHand(adding);
		}
		setAdding("");
	}

	return (
		<fieldset className="flex flex-col gap-8" disabled={readOnly}>
			<SettingsSection
				description={t(
					"Visitors get the form in the language of their phone or computer, on its own page and on websites it's embedded in. If you haven't added that language, they get the original."
				)}
				title={t("Languages")}
			>
				<SettingsRow
					description={t("The language you wrote the form in.")}
					htmlFor="form-original-language"
					label={t("Original language")}
				>
					<NativeSelect
						className="w-full"
						id="form-original-language"
						onChange={(event) => {
							const language = toLanguage(event.target.value);
							if (language) {
								patch({ language });
							}
						}}
						value={original}
					>
						{LANGUAGE_OPTIONS.map(({ code, name }) => (
							<NativeSelectOption key={code} value={code}>
								{name}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</SettingsRow>
				<SettingsFullRow
					description={
						aiReady === false
							? tr(
									"You can write translations yourself. To have AI do it, <0>set up the AI assistant</0>.",
									{
										0: (text) => (
											<Link
												className="underline"
												search={{ tab: "ai" }}
												to="/dashboard/settings"
											>
												{text}
											</Link>
										),
									}
								)
							: t(
									"AI translates every text. You can change any of them, and AI never replaces what you wrote."
								)
					}
					label={t("Translations")}
				>
					{added.map((code) => {
						const locale = locales[code];
						return locale ? (
							<LanguageCard
								defaultOpen={code === byHand}
								key={code}
								language={code}
								locale={locale}
								onChange={(next) =>
									patchTranslations({ locales: { ...locales, [code]: next } })
								}
								onRemove={() => {
									const { [code]: _removed, ...others } = locales;
									patchTranslations({ locales: others });
								}}
								strings={strings}
							/>
						) : null;
					})}
					<div className="mt-1 flex gap-2">
						<NativeSelect
							aria-label={t("Language to add")}
							className="flex-1"
							onChange={(event) => setAdding(event.target.value)}
							value={adding}
						>
							<NativeSelectOption value="">
								{t("Choose a language")}
							</NativeSelectOption>
							{addable.map(({ code, name }) => (
								<NativeSelectOption key={code} value={code}>
									{name}
								</NativeSelectOption>
							))}
						</NativeSelect>
						<Button
							disabled={!adding || aiReady === undefined}
							onClick={addLanguage}
							type="button"
						>
							{aiReady ? <SparklesIcon /> : <PlusIcon />}
							{aiReady ? t("Add and translate") : t("Add language")}
						</Button>
					</div>
				</SettingsFullRow>
				<SettingsRow
					description={t(
						"Turn off to always open the form in its original language, unless the link or embed code asks for another."
					)}
					htmlFor="form-auto-detect"
					label={t("Follow the visitor's device")}
				>
					<div className="flex justify-end">
						<Switch
							checked={translations.auto_detect !== false}
							id="form-auto-detect"
							onCheckedChange={(checked) =>
								patchTranslations({ auto_detect: checked })
							}
						/>
					</div>
				</SettingsRow>
				<SettingsRow
					description={t(
						"A small menu above the form to switch language. Answers already given are kept."
					)}
					htmlFor="form-language-switcher"
					label={t("Language menu")}
				>
					<div className="flex justify-end">
						<Switch
							checked={translations.show_switcher !== false}
							id="form-language-switcher"
							onCheckedChange={(checked) =>
								patchTranslations({ show_switcher: checked })
							}
						/>
					</div>
				</SettingsRow>
			</SettingsSection>
		</fieldset>
	);
}
