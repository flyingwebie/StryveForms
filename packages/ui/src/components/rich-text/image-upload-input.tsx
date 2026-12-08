import type { Editor } from "@tiptap/react";
import type { Ref } from "react";

/**
 * Hidden file input backing both the toolbar's image button and the "/"
 * menu's "Image" item. Inserts the uploaded image at the cursor.
 */
export function ImageUploadInput({
	editor,
	inputRef,
	onImageUpload,
}: {
	editor: Editor | null;
	inputRef: Ref<HTMLInputElement>;
	onImageUpload: (file: File) => Promise<string>;
}) {
	const handleChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!(file && editor && !editor.isDestroyed)) {
			return;
		}
		const src = await onImageUpload(file);
		editor.chain().focus().setImage({ src, alt: file.name }).run();
	};

	return (
		<input
			accept="image/*"
			aria-hidden="true"
			className="hidden"
			onChange={handleChange}
			ref={inputRef}
			tabIndex={-1}
			type="file"
		/>
	);
}
