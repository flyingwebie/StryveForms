import type { Editor } from "@tiptap/react";
import { useCallback, useState } from "react";

const EMPTY_DOC = "<p></p>";

/**
 * Drives the toolbar's "HTML" source toggle: a raw-HTML textarea that swaps
 * in for the WYSIWYG view. Toggling back (or blurring the textarea) applies
 * the edited HTML to the editor, re-parsed through its schema so mention
 * chips and every other custom node round-trip correctly.
 */
export function useHtmlSourceMode(editor: Editor | null) {
	const [sourceMode, setSourceMode] = useState(false);
	const [sourceText, setSourceText] = useState("");

	const commitSource = useCallback(() => {
		if (!editor || editor.isDestroyed) {
			return;
		}
		editor.commands.setContent(sourceText, { emitUpdate: true });
		const html = editor.getHTML();
		setSourceText(html === EMPTY_DOC ? "" : html);
	}, [editor, sourceText]);

	const handleToggleSource = useCallback(() => {
		if (sourceMode) {
			commitSource();
			setSourceMode(false);
			return;
		}
		if (editor && !editor.isDestroyed) {
			const html = editor.getHTML();
			setSourceText(html === EMPTY_DOC ? "" : html);
		}
		setSourceMode(true);
	}, [commitSource, editor, sourceMode]);

	const handleSourceTextChange = useCallback(
		(event: React.ChangeEvent<HTMLTextAreaElement>) => {
			setSourceText(event.target.value);
		},
		[]
	);

	return {
		commitSource,
		handleSourceTextChange,
		handleToggleSource,
		sourceMode,
		sourceText,
	};
}
