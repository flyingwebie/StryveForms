import { t } from "@StryveForms/i18n/t";
import { cn } from "@StryveForms/ui/lib/utils";
import { Highlight } from "@tiptap/extension-highlight";
import { Image } from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { TableKit } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import { Color, FontFamily, TextStyle } from "@tiptap/extension-text-style";
import { Typography } from "@tiptap/extension-typography";
import { Youtube } from "@tiptap/extension-youtube";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import {
	type Editor,
	EditorContent,
	type Extensions,
	useEditor,
} from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { useCallback, useEffect, useMemo, useRef } from "react";

import { CtaButton } from "./rich-text/cta-button";
import {
	FieldMention,
	fieldMentionKey,
	type MentionItem,
} from "./rich-text/field-mention";
import { ImageUploadInput } from "./rich-text/image-upload-input";
import { MentionChipsRow } from "./rich-text/mention-chips-row";
import { SlashCommand, slashCommandItems } from "./rich-text/slash-command";
import { renderSlashSuggestion } from "./rich-text/slash-suggestion-render";
import { renderMentionSuggestion } from "./rich-text/suggestion-render";
import type { AiToolbarConfig } from "./rich-text/toolbar";
import { RichTextToolbar } from "./rich-text/toolbar";
import { useHtmlSourceMode } from "./rich-text/use-html-source-mode";
import { useResizableHeight } from "./rich-text/use-resizable-height";

export type { MentionItem } from "./rich-text/field-mention";
export type { AiAction, AiToolbarConfig } from "./rich-text/toolbar";

export interface RichTextEditorProps {
	/** Shows an "AI" button in the toolbar (write/improve/shorten/tone/grammar/translate). */
	ai?: AiToolbarConfig;
	"aria-label"?: string;
	className?: string;
	disabled?: boolean;
	/** Shows a red border (form validation). */
	invalid?: boolean;
	/** Tallest the content area can be dragged to. Default 640px. */
	maxHeight?: number;
	maxLength?: number;
	/** Fields that can be inserted with "@" (stored as OpnForm-compatible mention spans). */
	mentions?: MentionItem[];
	minHeight?: number;
	onBlur?: () => void;
	onChange: (html: string) => void;
	onImageUpload?: (file: File) => Promise<string>;
	placeholder?: string;
	/** Lets the user drag the content area taller/shorter. Default on for multi-line editors. */
	resizable?: boolean;
	/** Shows every mention as a clickable chip above the text, to insert at the cursor. */
	showMentionChips?: boolean;
	/** One line only (email subjects, redirect URLs): Enter does nothing, no block formatting. */
	singleLine?: boolean;
	/** `chat` tools are the ones chat apps can show; Slack has no underline. */
	toolbar?: "full" | "basic" | "chat" | "chat-no-underline" | "none";
	value: string;
}

const EMPTY_DOC = "<p></p>";
const DEFAULT_MAX_HEIGHT = 640;

/** Auto-grow (just a floor) until the user drags the handle, then a fixed, scrollable height. */
function contentStyle(
	singleLine: boolean,
	customHeight: number | undefined,
	minHeight: number
): React.CSSProperties | undefined {
	if (singleLine) {
		return;
	}
	if (customHeight) {
		return { height: customHeight, overflowY: "auto" };
	}
	return { minHeight };
}

function buildExtensions(options: {
	getMentions: () => MentionItem[];
	/** Returns the "/" image item's upload trigger, or `undefined` with no upload helper wired up. */
	getSlashImageUpload: () => (() => void) | undefined;
	maxLength?: number;
	placeholder?: string;
	singleLine: boolean;
	withMentions: boolean;
}): Extensions {
	const extensions: Extensions = [
		StarterKit.configure({
			heading: options.singleLine ? false : { levels: [1, 2, 3] },
			link: {
				autolink: true,
				openOnClick: false,
				HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
			},
		}),
		Placeholder.configure({ placeholder: options.placeholder ?? "" }),
		CharacterCount.configure({ limit: options.maxLength ?? null }),
	];
	if (!options.singleLine) {
		extensions.push(
			TextStyle,
			Color,
			FontFamily,
			Highlight.configure({ multicolor: true }),
			TextAlign.configure({ types: ["heading", "paragraph"] }),
			Image.configure({ inline: false }),
			TableKit.configure({ table: { resizable: false } }),
			TaskList,
			TaskItem.configure({ nested: true }),
			Typography,
			Subscript,
			Superscript,
			Youtube.configure({ nocookie: true }),
			CtaButton,
			SlashCommand.configure({
				getItems: () =>
					slashCommandItems({ onImageUpload: options.getSlashImageUpload() }),
				suggestion: { render: renderSlashSuggestion },
			})
		);
	}
	if (options.withMentions) {
		extensions.push(
			FieldMention.configure({
				getItems: options.getMentions,
				suggestion: { char: "@", render: renderMentionSuggestion },
			})
		);
	}
	return extensions;
}

/**
 * TipTap rich-text editor used across StryveForms: rich-text answers, text
 * blocks, success messages and email bodies (with "@" field mentions).
 */
export function RichTextEditor({
	ai,
	"aria-label": ariaLabel,
	className,
	disabled = false,
	invalid = false,
	maxHeight = DEFAULT_MAX_HEIGHT,
	maxLength,
	mentions,
	minHeight = 120,
	onBlur,
	onChange,
	onImageUpload,
	placeholder,
	resizable = true,
	singleLine = false,
	showMentionChips = false,
	toolbar = "basic",
	value,
}: RichTextEditorProps) {
	const mentionsRef = useRef<MentionItem[]>(mentions ?? []);
	mentionsRef.current = mentions ?? [];
	const onChangeRef = useRef(onChange);
	onChangeRef.current = onChange;
	const withMentions = mentions !== undefined;

	// The "/" menu's "Image" item opens this hidden file input (same upload
	// flow the toolbar's own image button uses) rather than a URL prompt.
	const slashFileInputRef = useRef<HTMLInputElement>(null);
	const triggerSlashImageUpload = useCallback(() => {
		slashFileInputRef.current?.click();
	}, []);
	const slashImageUploadRef = useRef<(() => void) | undefined>(undefined);
	slashImageUploadRef.current = onImageUpload
		? triggerSlashImageUpload
		: undefined;

	const { customHeight, handleResizeStart } = useResizableHeight(
		minHeight,
		maxHeight
	);

	const extensions = useMemo(
		() =>
			buildExtensions({
				getMentions: () => mentionsRef.current,
				getSlashImageUpload: () => slashImageUploadRef.current,
				maxLength,
				placeholder,
				singleLine,
				withMentions,
			}),
		[maxLength, placeholder, singleLine, withMentions]
	);

	const editor = useEditor(
		{
			content: value || "",
			editable: !disabled,
			editorProps: {
				attributes: {
					"aria-label": ariaLabel ?? placeholder ?? t("Rich text"),
					"aria-multiline": singleLine ? "false" : "true",
					class: cn(
						"prose prose-sm dark:prose-invert max-w-none px-3 py-2 outline-none",
						"[&_.mention]:rounded [&_.mention]:bg-primary/10 [&_.mention]:px-1 [&_.mention]:font-medium [&_.mention]:text-primary",
						"[&_p.is-editor-empty:first-child::before]:pointer-events-none [&_p.is-editor-empty:first-child::before]:float-left [&_p.is-editor-empty:first-child::before]:h-0 [&_p.is-editor-empty:first-child::before]:text-muted-foreground [&_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
						"[&_table]:w-full [&_td]:border [&_td]:p-1 [&_th]:border [&_th]:bg-muted [&_th]:p-1",
						"[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0 [&_ul[data-type=taskList]_li]:flex [&_ul[data-type=taskList]_li]:gap-2"
					),
					role: "textbox",
				},
				// One-line editors ignore Enter, except to pick an open "@" suggestion.
				handleKeyDown: (view, event) =>
					singleLine &&
					event.key === "Enter" &&
					!fieldMentionKey.getState(view.state)?.active,
			},
			extensions,
			immediatelyRender: false,
			onBlur: () => onBlur?.(),
			onUpdate: ({ editor: e }) => {
				const html = e.getHTML();
				onChangeRef.current(html === EMPTY_DOC ? "" : html);
			},
		},
		[extensions]
	);

	const {
		commitSource,
		handleSourceTextChange,
		handleToggleSource,
		sourceMode,
		sourceText,
	} = useHtmlSourceMode(editor);

	// Keep the editor in sync when the value changes from outside (undo, reset…).
	// Skipped while the HTML source textarea is showing — that edit, once
	// applied (toggling back, or on blur), is what drives `value` next.
	useEffect(() => {
		if (!editor || editor.isDestroyed || sourceMode) {
			return;
		}
		const current = editor.getHTML();
		if ((value || "") !== (current === EMPTY_DOC ? "" : current)) {
			editor.commands.setContent(value || "", { emitUpdate: false });
		}
	}, [editor, value, sourceMode]);

	useEffect(() => {
		editor?.setEditable(!disabled);
	}, [editor, disabled]);

	const count = editor?.storage.characterCount?.characters?.() as
		| number
		| undefined;

	return (
		<RichTextEditorView
			ai={ai}
			ariaLabel={ariaLabel}
			className={className}
			commitSource={commitSource}
			count={count}
			customHeight={customHeight}
			disabled={disabled}
			editor={editor}
			handleResizeStart={handleResizeStart}
			handleSourceTextChange={handleSourceTextChange}
			handleToggleSource={handleToggleSource}
			invalid={invalid}
			maxLength={maxLength}
			mentions={mentions}
			minHeight={minHeight}
			onImageUpload={onImageUpload}
			placeholder={placeholder}
			resizable={resizable}
			showMentionChips={showMentionChips}
			singleLine={singleLine}
			slashFileInputRef={slashFileInputRef}
			sourceMode={sourceMode}
			sourceText={sourceText}
			toolbar={toolbar}
		/>
	);
}

interface RichTextEditorViewProps {
	ai?: AiToolbarConfig;
	ariaLabel?: string;
	className?: string;
	commitSource: () => void;
	count: number | undefined;
	customHeight: number | undefined;
	disabled: boolean;
	editor: Editor | null;
	handleResizeStart: (event: React.PointerEvent) => void;
	handleSourceTextChange: (
		event: React.ChangeEvent<HTMLTextAreaElement>
	) => void;
	handleToggleSource: () => void;
	invalid: boolean;
	maxLength: number | undefined;
	mentions: MentionItem[] | undefined;
	minHeight: number;
	onImageUpload?: (file: File) => Promise<string>;
	placeholder?: string;
	resizable: boolean;
	showMentionChips: boolean;
	singleLine: boolean;
	slashFileInputRef: React.RefObject<HTMLInputElement | null>;
	sourceMode: boolean;
	sourceText: string;
	toolbar: "full" | "basic" | "chat" | "chat-no-underline" | "none";
}

/** The actual markup; split out so its own JSX branching stays under the
 * cognitive-complexity budget `RichTextEditor`'s hook wiring already uses. */
function RichTextEditorView({
	ai,
	ariaLabel,
	className,
	commitSource,
	count,
	customHeight,
	disabled,
	editor,
	handleResizeStart,
	handleSourceTextChange,
	handleToggleSource,
	invalid,
	maxLength,
	mentions,
	minHeight,
	onImageUpload,
	placeholder,
	resizable,
	showMentionChips,
	singleLine,
	slashFileInputRef,
	sourceMode,
	sourceText,
	toolbar,
}: RichTextEditorViewProps) {
	return (
		<div
			aria-invalid={invalid || undefined}
			className={cn(
				"overflow-hidden border border-input bg-background text-sm transition-colors focus-within:border-ring focus-within:ring-1 focus-within:ring-ring/25",
				invalid && "border-destructive ring-1 ring-destructive/20",
				disabled && "cursor-not-allowed opacity-60",
				className
			)}
		>
			{editor && toolbar !== "none" && !disabled ? (
				<RichTextToolbar
					ai={ai}
					editor={editor}
					mentions={mentions}
					onImageUpload={onImageUpload}
					onToggleSource={handleToggleSource}
					sourceMode={sourceMode}
					variant={singleLine ? "basic" : toolbar}
				/>
			) : null}
			{onImageUpload ? (
				<ImageUploadInput
					editor={editor}
					inputRef={slashFileInputRef}
					onImageUpload={onImageUpload}
				/>
			) : null}
			{editor && !sourceMode && showMentionChips && mentions?.length ? (
				<MentionChipsRow
					disabled={disabled}
					editor={editor}
					mentions={mentions}
				/>
			) : null}
			{sourceMode ? (
				<textarea
					aria-label={`${ariaLabel ?? placeholder ?? "Rich text"} HTML source`}
					className="block w-full resize-none bg-background p-3 font-mono text-xs outline-none"
					onBlur={commitSource}
					onChange={handleSourceTextChange}
					spellCheck={false}
					style={contentStyle(singleLine, customHeight, minHeight)}
					value={sourceText}
				/>
			) : (
				<EditorContent
					editor={editor}
					style={contentStyle(singleLine, customHeight, minHeight)}
				/>
			)}
			{!(singleLine || disabled) && resizable ? (
				<div
					aria-hidden="true"
					className="flex h-3 cursor-row-resize items-center justify-center border-t bg-muted/30 hover:bg-muted"
					onPointerDown={handleResizeStart}
					style={{ touchAction: "none" }}
					title={t("Drag to resize")}
				>
					<div className="h-0.5 w-8 rounded-full bg-border" />
				</div>
			) : null}
			{maxLength && count !== undefined ? (
				<div className="px-3 pb-1 text-right text-muted-foreground text-xs">
					{count}/{maxLength}
				</div>
			) : null}
		</div>
	);
}
