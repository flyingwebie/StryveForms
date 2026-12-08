import type { Editor, Range } from "@tiptap/core";
import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { type SuggestionOptions } from "@tiptap/suggestion";
import {
	Heading1,
	Heading2,
	Heading3,
	ImageIcon,
	List,
	ListChecks,
	ListOrdered,
	Minus,
	Pilcrow,
	Quote,
	SquareCode,
	Table as TableIcon,
} from "lucide-react";
import type { ComponentType } from "react";

export interface SlashCommandItem {
	description: string;
	icon: ComponentType<{ className?: string }>;
	id: string;
	label: string;
	run: (editor: Editor, range: Range) => void;
}

export interface SlashCommandOptions {
	/** Fields that can be inserted with "@" — read lazily so the catalogue stays fresh. */
	getItems: () => SlashCommandItem[];
	suggestion: Omit<SuggestionOptions<SlashCommandItem>, "editor" | "items">;
}

export const slashCommandKey = new PluginKey("slashCommand");

/** Deletes the "/query" text, then runs the picked block's own tiptap command. */
function applyBlock(
	editor: Editor,
	range: Range,
	run: (editor: Editor) => void
) {
	editor.chain().focus().deleteRange(range).run();
	run(editor);
}

/**
 * The "/" menu's catalogue: a block type to switch the current line to, or
 * something to insert. `onImageUpload` is only a trigger (opens the host
 * app's file picker) — the upload itself, and the resulting `setImage`, run
 * from the caller once a file is actually picked, same as the toolbar's own
 * image button.
 */
export function slashCommandItems(options: {
	onImageUpload?: (() => void) | undefined;
}): SlashCommandItem[] {
	const items: SlashCommandItem[] = [
		{
			description: "Plain paragraph",
			icon: Pilcrow,
			id: "paragraph",
			label: "Text",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().setParagraph().run()
				),
		},
		{
			description: "Big section heading",
			icon: Heading1,
			id: "heading1",
			label: "Heading 1",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().toggleHeading({ level: 1 }).run()
				),
		},
		{
			description: "Medium section heading",
			icon: Heading2,
			id: "heading2",
			label: "Heading 2",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().toggleHeading({ level: 2 }).run()
				),
		},
		{
			description: "Small section heading",
			icon: Heading3,
			id: "heading3",
			label: "Heading 3",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().toggleHeading({ level: 3 }).run()
				),
		},
		{
			description: "Simple bulleted list",
			icon: List,
			id: "bulletList",
			label: "Bullet list",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().toggleBulletList().run()
				),
		},
		{
			description: "List with numbers",
			icon: ListOrdered,
			id: "orderedList",
			label: "Numbered list",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().toggleOrderedList().run()
				),
		},
		{
			description: "Checkboxes you can tick off",
			icon: ListChecks,
			id: "taskList",
			label: "Task list",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().toggleTaskList().run()
				),
		},
		{
			description: "Capture a quote",
			icon: Quote,
			id: "blockquote",
			label: "Quote",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().toggleBlockquote().run()
				),
		},
		{
			description: "Monospace code block",
			icon: SquareCode,
			id: "codeBlock",
			label: "Code block",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().toggleCodeBlock().run()
				),
		},
		{
			description: "Horizontal divider line",
			icon: Minus,
			id: "divider",
			label: "Divider",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e.chain().focus().setHorizontalRule().run()
				),
		},
		{
			description: "Insert a 3×3 table",
			icon: TableIcon,
			id: "table",
			label: "Table",
			run: (editor, range) =>
				applyBlock(editor, range, (e) =>
					e
						.chain()
						.focus()
						.insertTable({ cols: 3, rows: 3, withHeaderRow: true })
						.run()
				),
		},
	];
	if (options.onImageUpload) {
		const { onImageUpload } = options;
		items.push({
			description: "Upload an image",
			icon: ImageIcon,
			id: "image",
			label: "Image",
			run: (editor, range) => applyBlock(editor, range, () => onImageUpload()),
		});
	}
	return items;
}

/** Typing "/" opens a filterable popup to insert a block — paragraph, heading, list, quote, code, divider, image, table. */
export const SlashCommand = Extension.create<SlashCommandOptions>({
	name: "slashCommand",

	addOptions() {
		return {
			getItems: () => [],
			suggestion: { char: "/", pluginKey: slashCommandKey },
		};
	},

	addProseMirrorPlugins() {
		return [
			Suggestion<SlashCommandItem>({
				editor: this.editor,
				...this.options.suggestion,
				command: ({ editor, props, range }) => {
					props.run(editor, range);
				},
				items: ({ query }) => {
					const q = query.toLowerCase();
					return this.options
						.getItems()
						.filter((item) => item.label.toLowerCase().includes(q))
						.slice(0, 20);
				},
			}),
		];
	},
});
