import { t } from "@StryveForms/i18n/t";
import type { Editor } from "@tiptap/react";
import type { MentionItem } from "./field-mention";

/** Clicking a chip inserts that mention (a field-reference span) at the cursor. */
function insertMention(editor: Editor, item: MentionItem) {
	editor
		.chain()
		.focus()
		.insertContent([
			{
				attrs: { fallback: "", id: item.id, label: item.label },
				type: "fieldMention",
			},
			{ text: " ", type: "text" },
		])
		.run();
}

/** Shows every mention as a clickable chip above the text, to insert at the cursor. */
export function MentionChipsRow({
	disabled,
	editor,
	mentions,
}: {
	disabled: boolean;
	editor: Editor;
	mentions: MentionItem[];
}) {
	return (
		<div className="flex flex-wrap items-center gap-1.5 border-b bg-muted/30 p-2">
			<span className="text-muted-foreground text-xs">{t("Insert:")}</span>
			{mentions.map((item) => (
				<button
					className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary text-xs hover:bg-primary/20"
					disabled={disabled}
					key={item.id}
					onClick={() => insertMention(editor, item)}
					// Keep the cursor in the text, so typing can go straight on.
					onMouseDown={(event) => event.preventDefault()}
					type="button"
				>
					{item.label}
				</button>
			))}
		</div>
	);
}
