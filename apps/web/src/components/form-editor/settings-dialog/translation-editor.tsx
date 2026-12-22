import {
	type FormLocale,
	isRtlLanguage,
	type LocaleString,
	languageName,
	type TranslatableString,
	type TranslationStatus,
	textHash,
	translationStatus,
} from "@StryveForms/forms/localization";
import type { FormField } from "@StryveForms/forms/types";
import { appLocale, t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import { RichTextEditor } from "@StryveForms/ui/components/rich-text-editor";
import { Textarea } from "@StryveForms/ui/components/textarea";
import { CheckIcon, Loader2Icon, SparklesIcon } from "lucide-react";
import { useId, useState } from "react";
import { useEditor } from "../state/editor-context";
import { useTranslator } from "./translator-context";

const STATUS_BADGES: Record<
	TranslationStatus,
	{ label: string; variant: "info" | "neutral" | "warning" }
> = {
	edited: { label: t("Edited"), variant: "info" },
	missing: { label: t("Not translated"), variant: "warning" },
	outdated: { label: t("Original changed"), variant: "warning" },
	translated: { label: "AI", variant: "neutral" },
};

const PROSE =
	"prose prose-sm dark:prose-invert max-w-none break-words prose-p:my-1 text-sm";

function needsAttention(status: TranslationStatus): boolean {
	return status === "missing" || status === "outdated";
}

/** Formatted text: shown as it reads, and turned into an editor on request (a form can have dozens). */
function RichTranslation({
	labelledBy,
	language,
	onChange,
	text,
}: {
	labelledBy: string;
	language: string;
	onChange: (text: string) => void;
	text: string;
}) {
	const { readOnly } = useEditor();
	const [editing, setEditing] = useState(false);
	if (editing) {
		return (
			<RichTextEditor
				aria-label={t("{language} translation", {
					language: languageName(language, appLocale()),
				})}
				onChange={(html) => {
					// The editor reports its starting text too; that's not an edit.
					if (html !== text) {
						onChange(html);
					}
				}}
				toolbar="basic"
				value={text}
			/>
		);
	}
	return (
		<div className="flex flex-col items-start gap-1.5 rounded-lg border border-border px-3 py-2">
			{text ? (
				<div
					className={PROSE}
					// biome-ignore lint/security/noDangerouslySetInnerHtml: the form owner's own text, as respondents see it
					dangerouslySetInnerHTML={{ __html: text }}
					dir="auto"
					lang={language}
				/>
			) : null}
			{readOnly ? null : (
				<Button
					aria-describedby={labelledBy}
					onClick={() => setEditing(true)}
					size="sm"
					type="button"
					variant="outline"
				>
					{text ? t("Edit") : t("Write translation")}
				</Button>
			)}
		</div>
	);
}

function TranslationRow({
	entry,
	item,
	language,
	onChange,
}: {
	entry: LocaleString | undefined;
	item: TranslatableString;
	language: string;
	onChange: (key: string, entry: LocaleString | null) => void;
}) {
	const { aiReady, progress, translate } = useTranslator();
	const [retrying, setRetrying] = useState(false);
	const id = useId();
	const status = translationStatus(entry, item.source);
	const badge = STATUS_BADGES[status];
	const text = entry?.text ?? "";

	const write = (next: string) =>
		onChange(
			item.key,
			next ? { edited: true, source: textHash(item.source), text: next } : null
		);

	async function retry() {
		setRetrying(true);
		await translate(language, [item], { overwrite: true });
		setRetrying(false);
	}

	return (
		<div className="flex flex-col gap-2 border-border border-t py-3">
			<div className="flex min-h-7 flex-wrap items-center gap-2">
				<span className="text-muted-foreground text-xs">{t(item.label)}</span>
				<Badge variant={badge.variant}>{badge.label}</Badge>
				<div className="ms-auto flex gap-1">
					{status === "outdated" && entry ? (
						<Button
							onClick={() =>
								onChange(item.key, { ...entry, source: textHash(item.source) })
							}
							size="sm"
							type="button"
							variant="ghost"
						>
							<CheckIcon /> {t("Still correct")}
						</Button>
					) : null}
					{aiReady ? (
						<Button
							disabled={Boolean(progress[language])}
							onClick={retry}
							size="sm"
							type="button"
							variant="ghost"
						>
							{retrying ? (
								<Loader2Icon className="animate-spin" />
							) : (
								<SparklesIcon />
							)}
							{text ? t("Translate again") : t("Translate")}
						</Button>
					) : null}
				</div>
			</div>
			<div className="grid gap-3 sm:grid-cols-2">
				{item.html ? (
					<div
						className={`${PROSE} text-muted-foreground`}
						// biome-ignore lint/security/noDangerouslySetInnerHtml: the form owner's own text
						dangerouslySetInnerHTML={{ __html: item.source }}
						dir="auto"
						id={id}
					/>
				) : (
					<p
						className="whitespace-pre-wrap break-words pt-2 text-muted-foreground text-sm"
						dir="auto"
						id={id}
					>
						{item.source}
					</p>
				)}
				{item.html ? (
					<RichTranslation
						labelledBy={id}
						language={language}
						onChange={write}
						text={text}
					/>
				) : (
					<Textarea
						aria-describedby={id}
						aria-label={`${t(item.label)}, ${languageName(language, appLocale())}`}
						className="min-h-9 py-1.5"
						dir={isRtlLanguage(language) ? "rtl" : "ltr"}
						lang={language}
						onChange={(event) => write(event.target.value)}
						placeholder={t("Visitors see the original")}
						rows={1}
						value={text}
					/>
				)}
			</div>
		</div>
	);
}

/** Original and translation side by side, grouped by question. */
export function TranslationEditor({
	language,
	locale,
	onChange,
	strings,
}: {
	language: string;
	locale: FormLocale;
	onChange: (key: string, entry: LocaleString | null) => void;
	strings: TranslatableString[];
}) {
	const { state } = useEditor();
	const [onlyOpen, setOnlyOpen] = useState(false);
	const filterId = useId();
	const names = new Map(
		(state.settings.properties as FormField[]).map((f) => [f.id, f.name])
	);
	const shown = onlyOpen
		? strings.filter(({ key, source }) =>
				needsAttention(translationStatus(locale.strings[key], source))
			)
		: strings;

	const groups: { id: string; items: TranslatableString[]; title: string }[] =
		[];
	for (const item of shown) {
		const last = groups.at(-1);
		const id = item.fieldId ?? "";
		if (last?.id === id) {
			last.items.push(item);
		} else {
			groups.push({
				id,
				items: [item],
				title: item.fieldId
					? (names.get(item.fieldId) ?? t("Question"))
					: t("Form"),
			});
		}
	}

	return (
		<div className="flex flex-col gap-5">
			<label className="flex items-center gap-2 text-sm" htmlFor={filterId}>
				<Checkbox
					checked={onlyOpen}
					id={filterId}
					onCheckedChange={(checked) => setOnlyOpen(checked === true)}
				/>
				{t("Only show texts that need attention")}
			</label>
			{groups.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					{t("Everything is translated and up to date.")}
				</p>
			) : null}
			{groups.map((group) => (
				<section key={`${group.id}-${group.items[0]?.key}`}>
					<h4 className="mb-2 break-words font-medium text-sm">
						{group.title}
					</h4>
					{group.items.map((item) => (
						<TranslationRow
							entry={locale.strings[item.key]}
							item={item}
							key={item.key}
							language={language}
							onChange={onChange}
						/>
					))}
				</section>
			))}
		</div>
	);
}
