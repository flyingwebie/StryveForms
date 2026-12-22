import type { FormDto } from "@StryveForms/api/lib/serialize";
import type { PdfLocale } from "@StryveForms/api/services/pdf/model";
import {
	canDrawLanguage,
	isPdfTranslated,
	type PdfText,
	pdfTextStatus,
	pdfTexts,
	pdfTranslations,
} from "@StryveForms/api/services/pdf/translations";
import {
	type LocaleString,
	languageName,
} from "@StryveForms/forms/localization";
import type { FormField } from "@StryveForms/forms/types";
import { answerFields } from "@StryveForms/forms/values";
import { appLocale, t, tr } from "@StryveForms/i18n/t";
import { Alert, AlertDescription } from "@StryveForms/ui/components/alert";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@StryveForms/ui/components/collapsible";
import {
	Field,
	FieldDescription,
	FieldLabel,
} from "@StryveForms/ui/components/field";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@StryveForms/ui/components/sheet";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, EyeIcon, SparklesIcon } from "lucide-react";
import { useState } from "react";

import {
	FormLanguagesLink,
	formLanguages,
	LanguagePicker,
} from "@/components/app/translations/language-picker";
import { TranslatedText } from "@/components/app/translations/translated-text";
import { useTranslateTexts } from "@/components/app/translations/use-translate-texts";
import { useTRPC } from "@/utils/trpc";

import type { PdfTemplateDraft } from "./types";

const TEXT_LABELS: Record<PdfText["type"], string> = {
	link: t("Link text"),
	pagenumber: t("Page number"),
	static: t("Text"),
};

/** What each text is, for the AI: always in English. */
const AI_LABELS: Record<PdfText["type"], string> = {
	link: "Link in a PDF",
	pagenumber: "Page number in a PDF",
	static: "Text in a PDF",
};

interface LanguageTextsProps {
	aiAvailable: boolean;
	fields: FormField[];
	form: FormDto;
	language: string;
	locale: PdfLocale;
	onEntries: (
		language: string,
		entries: Record<string, LocaleString | null>
	) => void;
	pageCount: number;
	texts: PdfText[];
}

/** The template's texts in one language: the ones that need a person first, then those that follow the form. */
function LanguageTexts({
	aiAvailable,
	fields,
	form,
	language,
	locale,
	onEntries,
	pageCount,
	texts,
}: LanguageTextsProps) {
	const [automaticOpen, setAutomaticOpen] = useState(false);
	const translation = useTranslateTexts(form, onEntries);
	const mentions = answerFields(fields).map((f) => ({
		id: f.id,
		label: f.name,
	}));
	const statusOf = (text: PdfText) =>
		pdfTextStatus(locale.strings[text.zoneId], text.source);
	const translate = (items: PdfText[]) =>
		translation.translate(
			items.map(({ html, source, type, zoneId }) => ({
				html,
				key: zoneId,
				label: AI_LABELS[type],
				source,
			})),
			language
		);

	const automatic = texts.filter((text) => text.automatic);
	const manual = texts.filter((text) => !text.automatic);
	const todo = manual.filter((text) => {
		const status = statusOf(text);
		return (
			status === "missing" ||
			(status === "outdated" && !locale.strings[text.zoneId]?.edited)
		);
	});

	const row = (text: PdfText) => {
		const { zoneId } = text;
		const status = statusOf(text);
		const label = TEXT_LABELS[text.type];
		return (
			<TranslatedText
				badge={
					text.automatic && status === "missing" ? (
						<Badge variant="neutral">{t("Automatic")}</Badge>
					) : undefined
				}
				editor={text.html ? "simple" : "plain"}
				entry={locale.strings[zoneId]}
				isTranslating={translation.isTranslating(zoneId)}
				key={`${language}-${zoneId}`}
				label={
					pageCount > 1
						? t("{label}, page {page}", { label, page: text.page + 1 })
						: label
				}
				language={language}
				mentions={mentions}
				onChange={(entry) => onEntries(language, { [zoneId]: entry })}
				onTranslate={aiAvailable ? () => translate([text]) : undefined}
				original={text.source}
				placeholder={
					text.automatic
						? t("Left empty, it's translated automatically")
						: t("Left empty, the original is used")
				}
				status={status}
			/>
		);
	};

	return (
		<div className="space-y-6">
			{aiAvailable && todo.length > 0 ? (
				<Button
					disabled={translation.isPending}
					onClick={() => translate(todo)}
					size="sm"
					type="button"
				>
					<SparklesIcon />
					{translation.isPending ? t("Translating…") : t("Translate with AI")}
				</Button>
			) : null}
			{manual.map(row)}
			{automatic.length > 0 ? (
				<Collapsible onOpenChange={setAutomaticOpen} open={automaticOpen}>
					<CollapsibleTrigger className="flex items-center gap-1.5 text-sm hover:underline">
						<ChevronDownIcon
							className={automaticOpen ? "size-4 rotate-180" : "size-4"}
						/>
						{t("Translated automatically ({count})", {
							count: automatic.length,
						})}
					</CollapsibleTrigger>
					<p className="mt-1 text-muted-foreground text-xs">
						{t(
							"Question labels and text blocks use the form's translations. Write your own here if the PDF should say something else."
						)}
					</p>
					<CollapsibleContent className="space-y-6 pt-4">
						{automatic.map(row)}
					</CollapsibleContent>
				</Collapsible>
			) : null}
		</div>
	);
}

/** Lets a language use another of the form's templates, e.g. its own uploaded PDF. */
function TemplateSelect({
	formId,
	locale,
	name,
	onChange,
	templateId,
}: {
	formId: string;
	locale: PdfLocale;
	name: string;
	onChange: (templateId: string | undefined) => void;
	templateId: string;
}) {
	const trpc = useTRPC();
	const templatesQuery = useQuery(trpc.pdf.list.queryOptions({ formId }));
	const others = (templatesQuery.data ?? []).filter(
		(template) => template.id !== templateId
	);
	const chosen = others.find((template) => template.id === locale.templateId);
	return (
		<Field>
			<FieldLabel htmlFor="pdf-language-template">
				{t("PDF for {language}", { language: name })}
			</FieldLabel>
			<NativeSelect
				className="w-full"
				id="pdf-language-template"
				onChange={(event) => onChange(event.target.value || undefined)}
				value={chosen?.id ?? ""}
			>
				<NativeSelectOption value="">
					{t("This template, with translated texts")}
				</NativeSelectOption>
				{others.map((template) => (
					<NativeSelectOption key={template.id} value={template.id}>
						{template.name}
					</NativeSelectOption>
				))}
			</NativeSelect>
			<FieldDescription>
				{chosen
					? tr("Change its texts in <0>that template</0>.", {
							0: (text) => (
								<Link
									className="underline"
									params={{ formId, templateId: chosen.id }}
									to="/editor/$formId/pdf/$templateId"
								>
									{text}
								</Link>
							),
						})
					: t(
							"Text inside an uploaded PDF can't be translated here. Upload the translated PDF as its own template and choose it above."
						)}
			</FieldDescription>
		</Field>
	);
}

function LanguageNotice({
	isTranslated,
	language,
	name,
}: {
	isTranslated: boolean;
	language: string;
	name: string;
}) {
	let notice: string | null = null;
	if (!canDrawLanguage(language)) {
		notice = t(
			"PDFs can't show {language} letters yet, so this template's texts stay in the original. You can still choose another template above.",
			{ language: name }
		);
	} else if (!isTranslated) {
		notice = t("Nothing is translated yet, so everyone gets the original PDF.");
	}
	return notice ? (
		<Alert>
			<AlertDescription>{notice}</AlertDescription>
		</Alert>
	) : null;
}

/**
 * The template in the form's other languages. Every text can be written by
 * hand; AI is an extra for workspaces that have a provider.
 */
export default function PdfLanguages({
	draft,
	form,
	hasSource,
	onChange,
	onOpenChange,
	onPreview,
	open,
	templateId,
}: {
	draft: PdfTemplateDraft;
	form: FormDto;
	hasSource: boolean;
	/** Changes one language; gets its latest version, for translations that arrive later. */
	onChange: (
		language: string,
		update: (locale: PdfLocale) => PdfLocale
	) => void;
	onOpenChange: (open: boolean) => void;
	onPreview: (language: string) => void;
	open: boolean;
	templateId: string;
}) {
	const trpc = useTRPC();
	const languages = formLanguages(form);
	const [picked, setPicked] = useState<string | null>(null);
	const language = picked ?? languages[0];
	const aiQuery = useQuery(
		trpc.ai.credential.get.queryOptions({ workspaceId: form.workspaceId })
	);

	const fields = [
		...(form.properties as FormField[]),
		...(form.removedProperties as FormField[]),
	];
	const texts = pdfTexts(draft.zones, fields);
	const locale: PdfLocale = (language
		? pdfTranslations(draft.settings)[language]
		: undefined) ?? { strings: {} };
	const name = language ? languageName(language, appLocale()) : "";

	const setEntries = (
		target: string,
		entries: Record<string, LocaleString | null>
	) =>
		onChange(target, (current) => {
			const strings = { ...current.strings };
			for (const [zoneId, entry] of Object.entries(entries)) {
				if (entry) {
					strings[zoneId] = entry;
				} else {
					delete strings[zoneId];
				}
			}
			return { ...current, strings };
		});

	return (
		<Sheet onOpenChange={onOpenChange} open={open}>
			<SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
				<SheetHeader className="border-b pe-12">
					<SheetTitle>{t("Languages")}</SheetTitle>
					<SheetDescription>
						{t(
							"People who filled in the form in another language get the PDF in that language, both as a download and attached to a translated email."
						)}
					</SheetDescription>
				</SheetHeader>
				<div className="flex-1 space-y-6 overflow-y-auto p-4">
					{language ? (
						<>
							<LanguagePicker
								form={form}
								includeOriginal={false}
								label={t("PDF language")}
								language={language}
								onChange={setPicked}
							/>
							<TemplateSelect
								formId={form.id}
								locale={locale}
								name={name}
								onChange={(id) =>
									onChange(language, (current) => ({
										...current,
										templateId: id,
									}))
								}
								templateId={templateId}
							/>
							{locale.templateId ? null : (
								<>
									<LanguageNotice
										isTranslated={isPdfTranslated(
											{
												settings: draft.settings,
												sourceFileKey: hasSource ? templateId : null,
												zones: draft.zones,
											},
											fields,
											language
										)}
										language={language}
										name={name}
									/>
									{canDrawLanguage(language) ? (
										<LanguageTexts
											aiAvailable={Boolean(aiQuery.data?.hasKey)}
											fields={fields}
											form={form}
											language={language}
											locale={locale}
											onEntries={setEntries}
											pageCount={draft.pages.length}
											texts={texts}
										/>
									) : null}
								</>
							)}
						</>
					) : (
						<p className="text-muted-foreground text-sm">
							{tr(
								"Want this PDF in other languages too? <0>Add them to the form</0> first.",
								{
									0: (text) => (
										<FormLanguagesLink form={form}>{text}</FormLanguagesLink>
									),
								}
							)}
						</p>
					)}
				</div>
				{language ? (
					<SheetFooter className="border-t">
						<Button onClick={() => onPreview(language)} variant="outline">
							<EyeIcon />{" "}
							{t("Save and preview in {language}", { language: name })}
						</Button>
					</SheetFooter>
				) : null}
			</SheetContent>
		</Sheet>
	);
}
