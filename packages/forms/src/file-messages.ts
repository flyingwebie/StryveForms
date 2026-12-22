import { ENGLISH, type FormDictionary } from "./dictionary";
import type { FormField } from "./types";

/** Every message a file upload question can show, so form owners can reword each one. */
export const FILE_MESSAGE_KEYS = [
	"required",
	"too_few",
	"too_many",
	"too_large",
	"wrong_type",
	"upload_failed",
] as const;

export type FileMessageKey = (typeof FILE_MESSAGE_KEYS)[number];

export type FileMessages = Partial<Record<FileMessageKey, string>>;

/** The built-in wording in one language. `{min}`, `{max}`, `{size}`, `{types}` and `{file}` are filled in. */
export function defaultFileMessages(
	dictionary: FormDictionary
): Record<FileMessageKey, string> {
	return {
		required: dictionary.fileRequired,
		too_few: dictionary.fileTooFew,
		too_large: dictionary.fileTooLarge,
		too_many: dictionary.fileTooMany,
		upload_failed: dictionary.fileUploadFailed,
		wrong_type: dictionary.fileWrongType,
	};
}

export const DEFAULT_FILE_MESSAGES: Record<FileMessageKey, string> =
	defaultFileMessages(ENGLISH);

export const FILE_MESSAGE_LABELS: Record<FileMessageKey, string> = {
	required: "No file uploaded (required)",
	too_few: "Too few files",
	too_large: "File too large",
	too_many: "Too many files",
	upload_failed: "Upload failed",
	wrong_type: "File type not allowed",
};

export type FileMessageVars = Partial<
	Record<"file" | "max" | "min" | "size" | "types", number | string>
>;

const PLACEHOLDER = /\{(file|max|min|size|types)\}/g;

/** The field's own wording for `key` (or the default), with placeholders filled in. */
export function fileMessage(
	field: Pick<FormField, "file_messages">,
	key: FileMessageKey,
	vars: FileMessageVars = {},
	dictionary: FormDictionary = ENGLISH
): string {
	const custom = (field.file_messages as FileMessages | undefined)?.[key];
	const template = custom?.trim()
		? custom
		: defaultFileMessages(dictionary)[key];
	return template.replace(PLACEHOLDER, (match, name: keyof FileMessageVars) => {
		const value = vars[name];
		return value === undefined ? match : String(value);
	});
}

/** A positive whole number, or undefined. */
function positiveInt(value: unknown): number | undefined {
	return typeof value === "number" && Number.isInteger(value) && value > 0
		? value
		: undefined;
}

/**
 * How many files the question takes. A single-file question is always 1–1;
 * with multiple files, `min_files`/`max_files` apply and min never exceeds max.
 */
export function fileCountLimits(
	field: Pick<FormField, "max_files" | "min_files" | "multiple">
): { max?: number; min?: number } {
	if (!field.multiple) {
		return { max: 1 };
	}
	const max = positiveInt(field.max_files);
	const min = positiveInt(field.min_files);
	if (min !== undefined && max !== undefined && min > max) {
		return { max, min: max };
	}
	return { max, min };
}

const LEADING_DOT = /^\./;

/** The lower-cased extensions in `allowed_file_types`, without dots. Empty means any. */
export function allowedExtensions(
	field: Pick<FormField, "allowed_file_types">
) {
	return (field.allowed_file_types ?? "")
		.split(",")
		.map((type) => type.trim().toLowerCase().replace(LEADING_DOT, ""))
		.filter(Boolean);
}
