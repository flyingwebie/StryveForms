import {
	availableLanguages,
	localizeForm,
} from "@StryveForms/forms/localization";
import { FormRenderer } from "@/components/form-renderer/form-renderer";
import { useEditor } from "../state/editor-context";
import { usePreviewForm } from "../utils/preview-form";

// Desktop is wide enough for split question images to show side by side,
// like on the public page (they switch to a banner below 48rem).
const WIDTH_CLASS: Record<"desktop" | "mobile", string> = {
	desktop: "max-w-5xl",
	mobile: "max-w-sm",
};

/**
 * The form as a respondent sees it, framed as a page: it fills the canvas
 * height so background and wallpaper images cover the whole page instead
 * of stopping at the bottom of the form.
 */
export function PreviewPane() {
	const { setPreviewLanguage, state } = useEditor();
	const previewForm = usePreviewForm();
	// The light/dark toggle in the top bar overrides the form's dark mode
	// setting for this preview only; it's never saved.
	const original =
		state.previewScheme === "auto"
			? previewForm
			: { ...previewForm, darkMode: state.previewScheme };

	const form = localizeForm(
		original,
		state.previewLanguage ?? original.language
	);

	return (
		<div className="flex h-full justify-center overflow-y-auto bg-app px-6 py-10">
			{/* At least the canvas height (so page backgrounds fill it), but free
			 * to grow with a long form so the canvas scrolls instead of clipping. */}
			<div
				className={`flex h-fit min-h-full w-full flex-col self-start ${WIDTH_CLASS[state.previewWidth]}`}
			>
				<FormRenderer
					className="shrink-0 grow overflow-hidden bg-background"
					form={form}
					languages={
						original.translations.show_switcher === false
							? []
							: availableLanguages(original)
					}
					mode="preview"
					onLanguageChange={setPreviewLanguage}
				/>
			</div>
		</div>
	);
}
