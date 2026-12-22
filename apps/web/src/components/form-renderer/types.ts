import type { PublicFormDto } from "@StryveForms/api/lib/serialize";
import type { FormDictionary } from "@StryveForms/forms/dictionary";
import type { EmbedStyle } from "@StryveForms/forms/embed-style";
import type { FormField } from "@StryveForms/forms/types";

/** `live`: real submissions go to the API. `preview`: nothing leaves the browser. */
export type RendererMode = "live" | "preview";

export type FormValues = Record<string, unknown>;

export interface SubmitOutcome {
	completionTime?: number;
	data: FormValues;
	redirectUrl?: string | null;
	submissionId?: string;
}

export interface FormRendererProps {
	/** Auto-submits the form once prefilled values pass validation (`?auto_submit=true`). */
	autoSubmit?: boolean;
	className?: string;
	/** Built-in texts in the form's language, when the server sent them along. Loaded otherwise. */
	dictionary?: FormDictionary | undefined;
	/** Rendering inside an iframe/popup embed (`?embed=1`): drops the full-viewport
	 * min-height so the host page's auto-resize can shrink the iframe down to fit. */
	embed?: boolean;
	/** Per-embed overrides from the embed URL (`?sf_theme=dark&sf_hide_title=1`). Only used with `embed`. */
	embedStyle?: EmbedStyle;
	/** Form title / fields / theme / settings — the public DTO served by `public.form`. */
	form: PublicFormDto;
	/** Extra values applied once on mount, before any answer (URL prefill, edit-submission data). */
	initialValues?: FormValues;
	/** Languages the respondent can switch to. No switcher with fewer than two. */
	languages?: readonly string[];
	mode: RendererMode;
	onLanguageChange?: (language: string) => void;
	/** Called after every successful partial submission (autosave to the server). */
	onPartialSaved?: (submissionId: string) => void;
	/** Called after a successful final (non-partial) submission. */
	onSubmitted?: (outcome: SubmitOutcome) => void;
	/** The password the respondent unlocked the form with; sent with every submit and upload. */
	password?: string | undefined;
	/** The submission being edited, when arriving via `?submission_id=`. */
	submissionId?: string | null;
	/** UTM / click-id params collected by the page, forwarded to `public.submit`. */
	tracking?: Record<string, unknown>;
}

export interface FieldComponentProps {
	borderRadius: PublicFormDto["borderRadius"];
	disabled: boolean;
	error?: string;
	field: FormField;
	/** The form's slug, needed by fields that upload to `/api/uploads` (files, signature, url). */
	formSlug: string;
	id: string;
	onChange: (value: unknown) => void;
	presentation: "classic" | "focused";
	required: boolean;
	size: PublicFormDto["size"];
	theme: PublicFormDto["theme"];
	value: unknown;
}

export interface RenderClasses {
	control: string;
	error: string;
	help: string;
	label: string;
}
