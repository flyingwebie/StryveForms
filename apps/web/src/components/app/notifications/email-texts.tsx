import type { FormDto } from "@StryveForms/api/lib/serialize";
import {
	type EmailTextKey,
	emailOriginals,
	emailTranslationStatus,
	emailTranslations,
	isBlankEmailText,
	STANDARD_EMAIL_SUBJECT,
} from "@StryveForms/forms/email-translations";
import {
	type LocaleString,
	languageName,
} from "@StryveForms/forms/localization";
import { stripHtml } from "@StryveForms/forms/mentions";
import { SYSTEM_VARIABLE_IDS } from "@StryveForms/forms/system-variables";
import { appLocale, t, tr } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Label } from "@StryveForms/ui/components/label";
import type {
	AiToolbarConfig,
	MentionItem,
} from "@StryveForms/ui/components/rich-text-editor";
import { RichTextEditor } from "@StryveForms/ui/components/rich-text-editor";
import { useQuery } from "@tanstack/react-query";
import { SparklesIcon } from "lucide-react";

import {
	FormLanguagesLink,
	formLanguages,
	LanguagePicker,
} from "@/components/app/translations/language-picker";
import { TranslatedText } from "@/components/app/translations/translated-text";
import { useTranslateTexts } from "@/components/app/translations/use-translate-texts";
import { uploadAsset } from "@/lib/upload-asset";
import { useTRPC } from "@/utils/trpc";

import type { EmailNotificationData, SetData } from "./notification-data";

const MESSAGE_MIN_HEIGHT = 260;

const TEXTS: { key: EmailTextKey; label: string }[] = [
	{ key: "subject", label: t("Subject") },
	{ key: "email_content", label: t("Message") },
];

/** Until the workspace's own standard message is loaded. */
const STANDARD_TEXTS: Record<EmailTextKey, string> = {
	email_content: "",
	subject: STANDARD_EMAIL_SUBJECT,
};

function OriginalTexts({
	ai,
	data,
	mentions,
	setData,
	standardMessage,
}: {
	ai: AiToolbarConfig;
	data: EmailNotificationData;
	mentions: MentionItem[];
	setData: SetData;
	/** Sent while the message is empty. */
	standardMessage: string;
}) {
	return (
		<>
			<div className="space-y-1.5">
				<Label>{t("Subject")}</Label>
				<RichTextEditor
					aria-label={t("Subject")}
					mentions={mentions}
					onChange={(html) => setData((d) => ({ ...d, subject: html }))}
					placeholder={t("New submission: {Form title}")}
					singleLine
					value={data.subject ?? ""}
				/>
			</div>
			<div className="space-y-1.5">
				<Label>{t("Message")}</Label>
				<RichTextEditor
					ai={ai}
					aria-label={t("Message")}
					mentions={mentions}
					minHeight={MESSAGE_MIN_HEIGHT}
					onChange={(html) => setData((d) => ({ ...d, email_content: html }))}
					onImageUpload={uploadAsset}
					placeholder={stripHtml(standardMessage)}
					toolbar="full"
					value={data.email_content ?? ""}
				/>
				<p className="text-muted-foreground text-xs">
					{t(
						'Drag the handle at the bottom edge to resize. "@" inserts a form field; "AI" writes or rewrites the message for you.{value}',
						{
							value:
								data.email_format === "text"
									? ` ${t("Plain text drops bold, colours and images; links show their address.")}`
									: "",
						}
					)}
				</p>
			</div>
		</>
	);
}

/**
 * The email's subject and message, in the form's own language and in every
 * language the form was translated to. Where the email has no text of its
 * own, the standard one is what gets translated. Translations can always be
 * written by hand; AI is an extra for workspaces that have a provider.
 */
export function EmailTexts({
	ai,
	data,
	form,
	language,
	mentions: answers,
	onLanguageChange,
	setData,
}: {
	ai: AiToolbarConfig;
	data: EmailNotificationData;
	form: FormDto;
	language: string;
	mentions: MentionItem[];
	onLanguageChange: (language: string) => void;
	setData: SetData;
}) {
	const trpc = useTRPC();
	const standardQuery = useQuery(
		trpc.writer.standardTexts.queryOptions({ formId: form.id })
	);
	const standard = standardQuery.data ?? STANDARD_TEXTS;
	const originals = emailOriginals(data, standard);
	const mentions = [
		...answers,
		{ id: SYSTEM_VARIABLE_IDS.formTitle, label: t("Form title") },
	];
	const name = languageName(language, appLocale());
	const texts = emailTranslations(data)[language] ?? {};
	const isStandard = (key: EmailTextKey) => isBlankEmailText(data[key]);
	const statusOf = (key: EmailTextKey) =>
		emailTranslationStatus(texts[key], originals[key], isStandard(key));

	const setEntries = (
		target: string,
		entries: Partial<Record<EmailTextKey, LocaleString | null>>
	) =>
		setData((d) => {
			const all = emailTranslations(d);
			const locale = { ...all[target] };
			for (const { key } of TEXTS) {
				const entry = entries[key];
				if (entry) {
					locale[key] = entry;
				} else if (entry === null) {
					delete locale[key];
				}
			}
			return { ...d, translations: { ...all, [target]: locale } };
		});

	const translation = useTranslateTexts(form, setEntries);
	const translate = (keys: EmailTextKey[]) =>
		translation.translate(
			keys.map((key) => ({
				html: true,
				key,
				label: key === "subject" ? "Email subject" : "Email message",
				source: originals[key],
			})),
			language
		);

	const todo = TEXTS.filter(({ key }) => {
		const status = statusOf(key);
		return (
			stripHtml(originals[key]) !== "" &&
			(status === "missing" || (status === "outdated" && !texts[key]?.edited))
		);
	}).map(({ key }) => key);

	return (
		<div className="space-y-6">
			{formLanguages(form).length > 0 ? (
				<LanguagePicker
					form={form}
					label={t("Email language")}
					language={language}
					onChange={onLanguageChange}
				/>
			) : (
				<p className="text-muted-foreground text-xs">
					{tr(
						"Want to send this email in other languages too? <0>Add them to the form</0> first.",
						{
							0: (text) => (
								<FormLanguagesLink form={form}>{text}</FormLanguagesLink>
							),
						}
					)}
				</p>
			)}
			{language === form.language ? (
				<OriginalTexts
					ai={ai}
					data={data}
					mentions={mentions}
					setData={setData}
					standardMessage={standard.email_content}
				/>
			) : (
				<>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<p className="max-w-prose text-muted-foreground text-xs">
							{t(
								"Sent to people who filled in the form in {language}. Questions and answers in the email use the form's {language} texts.",
								{ language: name }
							)}{" "}
							{form.translations.locales?.[language]?.enabled
								? null
								: tr(
										"Visitors don't get this language yet: <0>turn it on in the form's languages</0>.",
										{
											0: (text) => (
												<FormLanguagesLink form={form}>
													{text}
												</FormLanguagesLink>
											),
										}
									)}
						</p>
						{ai.available && todo.length > 0 ? (
							<Button
								disabled={translation.isPending}
								onClick={() => translate(todo)}
								size="sm"
								type="button"
							>
								<SparklesIcon />
								{translation.isPending
									? t("Translating…")
									: t("Translate with AI")}
							</Button>
						) : null}
					</div>
					{TEXTS.map(({ key, label }) => (
						<TranslatedText
							ai={ai}
							editor={key === "subject" ? "line" : "message"}
							entry={texts[key]}
							isTranslating={translation.isTranslating(key)}
							key={`${language}-${key}`}
							label={label}
							language={language}
							mentions={mentions}
							note={
								isStandard(key)
									? t(
											"This is the standard text, sent because this email has none of its own."
										)
									: null
							}
							onChange={(entry) => setEntries(language, { [key]: entry })}
							onTranslate={ai.available ? () => translate([key]) : undefined}
							original={originals[key]}
							placeholder={t("Left empty, the original is sent")}
							status={statusOf(key)}
						/>
					))}
				</>
			)}
		</div>
	);
}
