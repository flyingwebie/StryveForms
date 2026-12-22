import {
	type FormDictionary,
	formatString,
} from "@StryveForms/forms/dictionary";
import {
	allowedExtensions,
	fileCountLimits,
	fileMessage,
} from "@StryveForms/forms/file-messages";
import { displayFileName } from "@StryveForms/forms/values";
import { Button } from "@StryveForms/ui/components/button";
import { Spinner } from "@StryveForms/ui/components/spinner";
import { Paperclip, Trash2, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { useFormLocale } from "../form-locale";
import { useFormPassword } from "../form-password";
import type { FieldComponentProps } from "../types";
import { UploadRejectedError, uploadFile } from "../upload";
import { toStringArray } from "../value-utils";

interface PendingUpload {
	error?: string;
	fraction: number;
	name: string;
}

const MB = 1024 * 1024;
const HEIC = new Set(["heic", "heif"]);
const JPEG = new Set(["jpg", "jpeg"]);

/** "Up to 5 files", "At least 2 files", "2–5 files", or null. */
function fileCountHint(
	dict: FormDictionary,
	min?: number,
	max?: number
): string | null {
	if (min !== undefined && max !== undefined) {
		return min === max
			? formatString(dict.filesExact, { count: min })
			: formatString(dict.filesRange, { max, min });
	}
	if (max !== undefined) {
		return formatString(dict.filesUpTo, { max });
	}
	if (min !== undefined) {
		return formatString(dict.filesAtLeast, { min });
	}
	return null;
}

/** Drag & drop file upload: uploads immediately to `/api/uploads`, storing the returned name. */
export function FilesField({
	disabled,
	field,
	formSlug,
	id,
	onChange,
	required,
	value,
}: FieldComponentProps) {
	const names = toStringArray(value);
	const { dict, language } = useFormLocale();
	const password = useFormPassword();
	const [pending, setPending] = useState<PendingUpload[]>([]);
	const [dragOver, setDragOver] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);

	// Several uploads can finish in the same render; read the latest list, not the closure's.
	const namesRef = useRef(names);
	namesRef.current = names;
	const { max: maxFiles, min: minFiles } = fileCountLimits(field);
	const allowed = allowedExtensions(field);

	function addRejected(name: string, error: string) {
		setPending((prev) => [
			...prev.filter((p) => p.name !== name),
			{ error, fraction: 0, name },
		]);
	}

	/** The reason `file` can't be uploaded, checked before sending it. */
	function precheck(file: File): string | null {
		if (field.max_file_size && file.size > field.max_file_size * MB) {
			return fileMessage(
				field,
				"too_large",
				{ file: file.name, size: field.max_file_size },
				dict
			);
		}
		const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
		// iPhone photos are converted to JPEG on the server, so HEIC passes a jpg list.
		const heicAsJpeg = HEIC.has(ext) && allowed.some((a) => JPEG.has(a));
		if (allowed.length > 0 && !(allowed.includes(ext) || heicAsJpeg)) {
			return fileMessage(
				field,
				"wrong_type",
				{ file: file.name, types: field.allowed_file_types ?? "" },
				dict
			);
		}
		return null;
	}

	async function uploadOne(file: File) {
		const problem = precheck(file);
		if (problem) {
			addRejected(file.name, problem);
			return;
		}
		setPending((prev) => [
			...prev.filter((p) => p.name !== file.name),
			{ fraction: 0, name: file.name },
		]);
		try {
			const uploaded = await uploadFile(
				file,
				formSlug,
				field.id,
				(fraction) => {
					setPending((prev) =>
						prev.map((p) => (p.name === file.name ? { ...p, fraction } : p))
					);
				},
				password,
				language
			);
			setPending((prev) => prev.filter((p) => p.name !== file.name));
			if (field.multiple) {
				const next = [...namesRef.current, uploaded.name];
				namesRef.current = next;
				onChange(next);
			} else {
				namesRef.current = [uploaded.name];
				onChange(uploaded.name);
			}
		} catch (error) {
			addRejected(
				file.name,
				error instanceof UploadRejectedError
					? error.message
					: fileMessage(field, "upload_failed", { file: file.name }, dict)
			);
		}
	}

	function handleFiles(files: FileList | null) {
		if (!files || files.length === 0) {
			return;
		}
		if (!field.multiple) {
			const [first] = Array.from(files);
			if (first) {
				uploadOne(first);
			}
			return;
		}
		const list = Array.from(files);
		const room =
			maxFiles === undefined
				? list.length
				: Math.max(0, maxFiles - namesRef.current.length);
		for (const file of list.slice(0, room)) {
			uploadOne(file);
		}
		for (const file of list.slice(room)) {
			addRejected(
				file.name,
				fileMessage(field, "too_many", { max: maxFiles, min: minFiles }, dict)
			);
		}
	}

	function removeFile(name: string) {
		const next = names.filter((n) => n !== name);
		namesRef.current = next;
		onChange(field.multiple ? next : undefined);
	}

	function dismiss(name: string) {
		setPending((prev) => prev.filter((p) => p.name !== name));
	}

	const atLimit =
		field.multiple && maxFiles !== undefined && names.length >= maxFiles;
	const countHint = fileCountHint(
		dict,
		minFiles,
		field.multiple ? maxFiles : undefined
	);

	const [beforeBrowse, afterBrowse] = dict.dropFiles.split("{browse}");

	return (
		<div className="flex flex-col gap-2">
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: drag-and-drop dropzone; the <label> stays reachable and operable via the native file input it wraps */}
			<label
				className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors ${disabled || atLimit ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${dragOver ? "border-[var(--color-form)] bg-[color-mix(in_srgb,var(--bg-form-color)_8%,transparent)]" : "border-neutral-300 dark:border-neutral-600"}`}
				htmlFor={id}
				onDragLeave={() => setDragOver(false)}
				onDragOver={(e) => {
					e.preventDefault();
					setDragOver(true);
				}}
				onDrop={(e) => {
					e.preventDefault();
					setDragOver(false);
					if (!(disabled || atLimit)) {
						handleFiles(e.dataTransfer.files);
					}
				}}
			>
				<Upload className="size-6 text-neutral-400" />
				<p className="text-neutral-500 text-sm">
					{beforeBrowse}
					<span className="font-medium text-[var(--color-form)] underline">
						{dict.browse}
					</span>
					{afterBrowse}
				</p>
				{field.allowed_file_types ? (
					<p className="text-neutral-400 text-xs">
						{formatString(dict.acceptedTypes, {
							types: field.allowed_file_types,
						})}
					</p>
				) : null}
				{countHint ? (
					<p className="text-neutral-400 text-xs">{countHint}</p>
				) : null}
				{field.max_file_size ? (
					<p className="text-neutral-400 text-xs">
						{formatString(dict.maxFileSize, { size: field.max_file_size })}
					</p>
				) : null}
				<input
					accept={field.allowed_file_types}
					capture={field.camera_upload ? "environment" : undefined}
					className="sr-only"
					disabled={disabled || atLimit}
					id={id}
					multiple={Boolean(field.multiple)}
					onChange={(e) => handleFiles(e.target.files)}
					ref={inputRef}
					required={required}
					type="file"
				/>
			</label>
			{names.length > 0 || pending.length > 0 ? (
				<ul className="flex flex-col gap-1">
					{names.map((name) => (
						<li
							className="flex items-center justify-between gap-2 rounded-md border border-neutral-200 px-3 py-1.5 text-sm dark:border-neutral-700"
							key={name}
						>
							<span className="flex items-center gap-2 truncate">
								<Paperclip className="size-3.5 shrink-0 text-neutral-400" />
								{displayFileName(name)}
							</span>
							<Button
								aria-label={formatString(dict.remove, {
									name: displayFileName(name),
								})}
								disabled={disabled}
								onClick={() => removeFile(name)}
								size="icon-xs"
								type="button"
								variant="ghost"
							>
								<Trash2 className="size-3.5" />
							</Button>
						</li>
					))}
					{pending.map((p) => (
						<li
							className="flex items-center justify-between gap-2 rounded-md border border-neutral-200 px-3 py-1.5 text-sm dark:border-neutral-700"
							key={p.name}
						>
							<span className="flex items-center gap-2 truncate">
								{p.error ? null : <Spinner className="size-3.5" />}
								{p.name}
							</span>
							{p.error ? (
								<span className="flex items-center gap-1">
									<span className="text-red-500 text-xs" role="alert">
										{p.error}
									</span>
									<Button
										aria-label={formatString(dict.dismiss, { name: p.name })}
										onClick={() => dismiss(p.name)}
										size="icon-xs"
										type="button"
										variant="ghost"
									>
										<X className="size-3.5" />
									</Button>
								</span>
							) : (
								<span className="text-neutral-400 text-xs">
									{`${Math.round(p.fraction * 100)}%`}
								</span>
							)}
						</li>
					))}
				</ul>
			) : null}
		</div>
	);
}
