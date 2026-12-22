import { emailTextHash } from "@StryveForms/forms/email-translations";
import {
	type LocaleString,
	languageName,
	type TranslationStatus,
} from "@StryveForms/forms/localization";
import { stripHtml } from "@StryveForms/forms/mentions";
import { appLocale, t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import type {
	AiToolbarConfig,
	MentionItem,
} from "@StryveForms/ui/components/rich-text-editor";
import { RichTextEditor } from "@StryveForms/ui/components/rich-text-editor";
import { CheckIcon, CopyIcon, Loader2Icon, SparklesIcon } from "lucide-react";
import { type ReactNode, useRef } from "react";

import { TranslationStatusBadge } from "@/components/app/translation-status-badge";
import { uploadAsset } from "@/lib/upload-asset";

const MESSAGE_MIN_HEIGHT = 260;

/**
 * How the text is written: a one-line or full rich text editor, rich text
 * without formatting buttons, or a plain text field.
 */
export type TranslatedTextEditor = "line" | "message" | "plain" | "simple";

const TOOLBARS = { line: "basic", message: "full", simple: "none" } as const;

const madeFrom = (original: string, text: string): LocaleString => ({
	edited: true,
	source: emailTextHash(original),
	text,
});

/** Shortcuts for a translation: confirm it, start from the original, or ask AI. */
function TranslationActions({
	entry,
	isTranslating,
	onChange,
	onTranslate,
	original,
	status,
}: {
	entry: LocaleString | undefined;
	isTranslating: boolean;
	onChange: (entry: LocaleString | null) => void;
	onTranslate: (() => void) | undefined;
	original: string;
	status: TranslationStatus;
}) {
	const hasOriginal = stripHtml(original) !== "";
	return (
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
			{status === "missing" && hasOriginal ? (
				<Button
					onClick={() => onChange(madeFrom(original, original))}
					size="sm"
					type="button"
					variant="ghost"
				>
					<CopyIcon /> {t("Start from the original")}
				</Button>
			) : null}
			{onTranslate && hasOriginal ? (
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
					{entry?.text ? t("Translate again") : t("Translate")}
				</Button>
			) : null}
		</div>
	);
}

/**
 * One text next to its original. A person can always write it by hand; the
 * AI buttons only show when `onTranslate` is given.
 */
export function TranslatedText({
	ai,
	badge,
	editor,
	entry,
	isTranslating,
	label,
	language,
	mentions,
	note,
	onChange,
	onTranslate,
	original,
	placeholder,
	status,
}: {
	/** AI writing help inside the "message" editor. */
	ai?: AiToolbarConfig;
	/** Shown instead of the status badge. */
	badge?: ReactNode;
	editor: TranslatedTextEditor;
	entry: LocaleString | undefined;
	isTranslating: boolean;
	label: string;
	language: string;
	mentions: MentionItem[];
	/** Extra line about where the original comes from. */
	note?: ReactNode;
	onChange: (entry: LocaleString | null) => void;
	/** Unset without an AI provider. */
	onTranslate: (() => void) | undefined;
	original: string;
	placeholder: string;
	status: TranslationStatus;
}) {
	// The editor tidies its HTML when it loads; only what a person does counts as an edit.
	const touchedRef = useRef<boolean>(false);
	const touch = () => {
		touchedRef.current = true;
	};
	const originalText = stripHtml(original);
	const text = entry?.text ?? "";
	const ariaLabel = `${label}, ${languageName(language, appLocale())}`;
	const write = (next: string) =>
		onChange(next ? madeFrom(original, next) : null);

	return (
		<div className="space-y-1.5">
			<div className="flex min-h-7 flex-wrap items-center gap-2">
				<Label>{label}</Label>
				{badge ?? <TranslationStatusBadge status={status} />}
				<TranslationActions
					entry={entry}
					isTranslating={isTranslating}
					onChange={onChange}
					onTranslate={onTranslate}
					original={original}
					status={status}
				/>
			</div>
			{originalText ? (
				<p
					className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted/40 px-3 py-2 text-muted-foreground text-sm"
					dir="auto"
				>
					{originalText}
				</p>
			) : null}
			{note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
			{editor === "plain" ? (
				<Input
					aria-label={ariaLabel}
					dir="auto"
					lang={language}
					onChange={(event) => write(event.target.value)}
					placeholder={placeholder}
					value={text}
				/>
			) : (
				<div
					dir="auto"
					lang={language}
					onFocusCapture={touch}
					onPointerDownCapture={touch}
				>
					<RichTextEditor
						ai={editor === "message" ? ai : undefined}
						aria-label={ariaLabel}
						mentions={mentions}
						minHeight={editor === "message" ? MESSAGE_MIN_HEIGHT : undefined}
						onChange={(html) => {
							if (touchedRef.current && html !== text) {
								write(html);
							}
						}}
						onImageUpload={editor === "message" ? uploadAsset : undefined}
						placeholder={placeholder}
						singleLine={editor === "line"}
						toolbar={TOOLBARS[editor]}
						value={text}
					/>
				</div>
			)}
		</div>
	);
}
