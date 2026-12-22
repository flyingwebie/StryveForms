import type { FormDto } from "@StryveForms/api/lib/serialize";
import {
	type EmailTextKey,
	emailTextHash,
	emailTranslationStatus,
	emailTranslations,
} from "@StryveForms/forms/email-translations";
import {
	type LocaleString,
	languageName,
	toLanguage,
} from "@StryveForms/forms/localization";
import { stripHtml } from "@StryveForms/forms/mentions";
import { appLocale, t, tr } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Label } from "@StryveForms/ui/components/label";
import type {
	AiToolbarConfig,
	MentionItem,
} from "@StryveForms/ui/components/rich-text-editor";
import { RichTextEditor } from "@StryveForms/ui/components/rich-text-editor";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CheckIcon, CopyIcon, Loader2Icon, SparklesIcon } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { toast } from "sonner";

import { TranslationStatusBadge } from "@/components/app/translation-status-badge";
import { uploadAsset } from "@/lib/upload-asset";
import { useTRPC } from "@/utils/trpc";

import type { EmailNotificationData, SetData } from "./notification-data";

const MESSAGE_MIN_HEIGHT = 260;

const TEXTS: { key: EmailTextKey; label: string }[] = [
	{ key: "subject", label: t("Subject") },
	{ key: "email_content", label: t("Message") },
];

/** Languages the form was given besides its own, whether or not visitors get them yet. */
function formLanguages(form: FormDto): string[] {
	return Object.keys(form.translations.locales ?? {})
		.filter((code) => code !== form.language && toLanguage(code) === code)
		.sort();
}

function FormLanguagesLink({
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

/** Picks which language's subject and message are being written. */
function LanguagePicker({
	form,
	language,
	languages,
	onChange,
}: {
	form: FormDto;
	language: string;
	languages: string[];
	onChange: (language: string) => void;
}) {
	if (languages.length === 0) {
		return (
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
		);
	}
	return (
		<fieldset className="space-y-1.5">
			<legend className="font-medium text-sm">{t("Email language")}</legend>
			<div className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-lg border border-border p-0.5">
				{[form.language, ...languages].map((code) => (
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
				))}
			</div>
		</fieldset>
	);
}

function OriginalTexts({
	ai,
	data,
	mentions,
	setData,
}: {
	ai: AiToolbarConfig;
	data: EmailNotificationData;
	mentions: MentionItem[];
	setData: SetData;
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

function TranslatedText({
	ai,
	entry,
	isTranslating,
	label,
	language,
	mentions,
	onChange,
	onTranslate,
	original,
	singleLine,
}: {
	ai: AiToolbarConfig;
	entry: LocaleString | undefined;
	isTranslating: boolean;
	label: string;
	language: string;
	mentions: MentionItem[];
	onChange: (entry: LocaleString | null) => void;
	onTranslate: () => void;
	original: string;
	singleLine: boolean;
}) {
	// The editor tidies its HTML when it loads; only what a person does counts as an edit.
	const touchedRef = useRef<boolean>(false);
	const touch = () => {
		touchedRef.current = true;
	};
	const status = emailTranslationStatus(entry, original);
	const originalText = stripHtml(original);
	const text = entry?.text ?? "";
	const write = (html: string) =>
		onChange(
			html
				? { edited: true, source: emailTextHash(original), text: html }
				: null
		);

	return (
		<div className="space-y-1.5">
			<div className="flex min-h-7 flex-wrap items-center gap-2">
				<Label>{label}</Label>
				{originalText || text ? (
					<TranslationStatusBadge status={status} />
				) : null}
				<div className="ms-auto flex flex-wrap gap-1">
					{status === "outdated" && entry ? (
						<Button
							onClick={() =>
								onChange({ ...entry, source: emailTextHash(original) })
							}
							size="sm"
							type="button"
							variant="ghost"
						>
							<CheckIcon /> {t("Still correct")}
						</Button>
					) : null}
					{status === "missing" && originalText ? (
						<Button
							onClick={() => write(original)}
							size="sm"
							type="button"
							variant="ghost"
						>
							<CopyIcon /> {t("Start from the original")}
						</Button>
					) : null}
					{ai.available && originalText ? (
						<Button
							disabled={isTranslating}
							onClick={onTranslate}
							size="sm"
							type="button"
							variant="ghost"
						>
							{isTranslating ? (
								<Loader2Icon className="animate-spin" />
							) : (
								<SparklesIcon />
							)}
							{text ? t("Translate again") : t("Translate")}
						</Button>
					) : null}
				</div>
			</div>
			{originalText ? (
				<p
					className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted/40 px-3 py-2 text-muted-foreground text-sm"
					dir="auto"
				>
					{originalText}
				</p>
			) : null}
			<div
				dir="auto"
				lang={language}
				onFocusCapture={touch}
				onPointerDownCapture={touch}
			>
				<RichTextEditor
					ai={singleLine ? undefined : ai}
					aria-label={`${label}, ${languageName(language, appLocale())}`}
					mentions={mentions}
					minHeight={singleLine ? undefined : MESSAGE_MIN_HEIGHT}
					onChange={(html) => {
						if (touchedRef.current && html !== text) {
							write(html);
						}
					}}
					onImageUpload={singleLine ? undefined : uploadAsset}
					placeholder={t("Left empty, the original is sent")}
					singleLine={singleLine}
					toolbar={singleLine ? "basic" : "full"}
					value={text}
				/>
			</div>
		</div>
	);
}

/**
 * The email's subject and message, in the form's own language and in every
 * language the form was translated to. Translations can always be written by
 * hand; AI is an extra for workspaces that have a provider.
 */
export function EmailTexts({
	ai,
	data,
	form,
	language,
	mentions,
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
	const languages = formLanguages(form);
	const name = languageName(language, appLocale());
	const texts = emailTranslations(data)[language] ?? {};
	const originalOf = (key: EmailTextKey) => data[key] ?? "";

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

	const translation = useMutation(
		trpc.ai.translateForm.mutationOptions({
			onError: (error) =>
				toast.error(t("Couldn't translate to {language}", { language: name }), {
					description: error.message,
				}),
			onSuccess: ({ failed, translations }, { items, to }) => {
				const entries: Partial<Record<EmailTextKey, LocaleString>> = {};
				for (const { key } of TEXTS) {
					const item = items.find((i) => i.key === key);
					const text = translations[key];
					if (item && text) {
						entries[key] = { source: emailTextHash(item.source), text };
					}
				}
				setEntries(to, entries);
				if (failed.length > 0) {
					toast.warning(
						failed.length === 1
							? t("One text couldn't be translated")
							: t("{failed} texts couldn't be translated", {
									failed: failed.length,
								}),
						{ description: t("Try again, or write it yourself.") }
					);
				}
			},
		})
	);

	const translate = (keys: EmailTextKey[]) => {
		const to = toLanguage(language);
		const from = toLanguage(form.language);
		if (!(to && from) || keys.length === 0) {
			return;
		}
		translation.mutate({
			formId: form.id,
			formTitle: form.title.slice(0, 255),
			from,
			items: keys.map((key) => ({
				html: true,
				key,
				label: key === "subject" ? "Email subject" : "Email message",
				source: originalOf(key),
			})),
			to,
		});
	};

	const todo = TEXTS.filter(({ key }) => {
		const status = emailTranslationStatus(texts[key], originalOf(key));
		return (
			stripHtml(originalOf(key)) !== "" &&
			(status === "missing" || (status === "outdated" && !texts[key]?.edited))
		);
	}).map(({ key }) => key);

	return (
		<div className="space-y-6">
			<LanguagePicker
				form={form}
				language={language}
				languages={languages}
				onChange={onLanguageChange}
			/>
			{language === form.language ? (
				<OriginalTexts
					ai={ai}
					data={data}
					mentions={mentions}
					setData={setData}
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
							entry={texts[key]}
							isTranslating={
								translation.isPending &&
								translation.variables.items.some((item) => item.key === key)
							}
							key={`${language}-${key}`}
							label={label}
							language={language}
							mentions={mentions}
							onChange={(entry) => setEntries(language, { [key]: entry })}
							onTranslate={() => translate([key])}
							original={originalOf(key)}
							singleLine={key === "subject"}
						/>
					))}
				</>
			)}
		</div>
	);
}
