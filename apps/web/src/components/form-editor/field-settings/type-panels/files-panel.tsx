import {
	DEFAULT_FILE_MESSAGES,
	FILE_MESSAGE_KEYS,
	FILE_MESSAGE_LABELS,
	type FileMessageKey,
	type FileMessages,
} from "@StryveForms/forms/file-messages";
import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@StryveForms/ui/components/collapsible";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
	FieldSet,
} from "@StryveForms/ui/components/field";
import { Input } from "@StryveForms/ui/components/input";
import { ChevronDownIcon } from "lucide-react";

import { useEditor } from "../../state/editor-context";

/** A whole number of at least 1 from an input, or undefined when blank/invalid. */
function countFromInput(raw: string): number | undefined {
	const value = Number.parseInt(raw, 10);
	return Number.isFinite(value) && value > 0 ? value : undefined;
}

const PLACEHOLDER_HINTS: Record<FileMessageKey, string> = {
	required: "{min}, {max}",
	too_few: "{min}, {max}",
	too_large: "{file}, {size}",
	too_many: "{min}, {max}",
	upload_failed: "{file}",
	wrong_type: "{file}, {types}",
};

function FileCountFields({ field }: { field: FormField }) {
	const { updateField } = useEditor();
	const invalid =
		typeof field.min_files === "number" &&
		typeof field.max_files === "number" &&
		field.min_files > field.max_files;
	return (
		<div className="flex flex-col gap-2">
			<div className="grid grid-cols-2 gap-3">
				<Field>
					<FieldLabel htmlFor={`${field.id}-min-files`}>
						{t("Min files")}
					</FieldLabel>
					<Input
						id={`${field.id}-min-files`}
						min={1}
						onChange={(e) =>
							updateField(field.id, {
								min_files: countFromInput(e.target.value),
							})
						}
						placeholder={t("No minimum")}
						type="number"
						value={field.min_files ?? ""}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${field.id}-max-files`}>
						{t("Max files")}
					</FieldLabel>
					<Input
						id={`${field.id}-max-files`}
						min={1}
						onChange={(e) =>
							updateField(field.id, {
								max_files: countFromInput(e.target.value),
							})
						}
						placeholder={t("No limit")}
						type="number"
						value={field.max_files ?? ""}
					/>
				</Field>
			</div>
			<FieldDescription className={invalid ? "text-destructive" : undefined}>
				{invalid
					? t(
							"Min files is higher than max files, so max files is used for both."
						)
					: t(
							"The minimum applies once someone uploads; turn on Required to make at least one file mandatory."
						)}
			</FieldDescription>
		</div>
	);
}

function FileMessagesEditor({ field }: { field: FormField }) {
	const { updateField } = useEditor();
	const messages = (field.file_messages ?? {}) as FileMessages;
	const customised = FILE_MESSAGE_KEYS.filter((key) => messages[key]?.trim());

	const setMessage = (key: FileMessageKey, value: string) => {
		const next: FileMessages = { ...messages, [key]: value };
		if (!value) {
			delete next[key];
		}
		updateField(field.id, {
			file_messages: Object.keys(next).length > 0 ? next : undefined,
		});
	};

	return (
		<Collapsible className="flex flex-col gap-2 rounded-lg border p-2">
			<CollapsibleTrigger
				render={
					<button
						className="group flex items-center justify-between gap-2 text-left font-medium text-sm"
						type="button"
					/>
				}
			>
				<span>
					{t("Error messages")}
					{customised.length > 0 ? (
						<span className="ml-1.5 font-normal text-muted-foreground">
							{t("({count} customised)", { count: customised.length })}
						</span>
					) : null}
				</span>
				<ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-data-[panel-open]:rotate-180" />
			</CollapsibleTrigger>
			<CollapsibleContent className="flex flex-col gap-3 pt-1">
				<p className="text-muted-foreground text-xs">
					{t(
						"Leave a message blank to use the default. Words in braces are filled in for the respondent."
					)}
				</p>
				{FILE_MESSAGE_KEYS.map((key) => (
					<Field key={key}>
						<FieldLabel htmlFor={`${field.id}-msg-${key}`}>
							{t(FILE_MESSAGE_LABELS[key])}
						</FieldLabel>
						<Input
							id={`${field.id}-msg-${key}`}
							maxLength={300}
							onChange={(e) => setMessage(key, e.target.value)}
							placeholder={DEFAULT_FILE_MESSAGES[key]}
							value={messages[key] ?? ""}
						/>
						<FieldDescription>
							{t("Placeholders: {value}", { value: PLACEHOLDER_HINTS[key] })}
						</FieldDescription>
					</Field>
				))}
			</CollapsibleContent>
		</Collapsible>
	);
}

export function FilesPanel({ field }: { field: FormField }) {
	const { updateField } = useEditor();

	return (
		<FieldSet>
			<Field orientation="horizontal">
				<Checkbox
					checked={Boolean(field.multiple)}
					id={`${field.id}-multiple`}
					onCheckedChange={(checked) =>
						updateField(field.id, { multiple: checked === true })
					}
				/>
				<FieldContent>
					<FieldLabel htmlFor={`${field.id}-multiple`}>
						{t("Allow multiple files")}
					</FieldLabel>
					<FieldDescription>
						{t("Lets respondents attach more than one file.")}
					</FieldDescription>
				</FieldContent>
			</Field>
			{field.multiple ? <FileCountFields field={field} /> : null}
			<Field orientation="horizontal">
				<Checkbox
					checked={Boolean(field.camera_upload)}
					id={`${field.id}-camera`}
					onCheckedChange={(checked) =>
						updateField(field.id, { camera_upload: checked === true })
					}
				/>
				<FieldContent>
					<FieldLabel htmlFor={`${field.id}-camera`}>
						{t("Allow capturing from camera")}
					</FieldLabel>
					<FieldDescription>
						{t('Adds a "take a photo" option on devices with a camera.')}
					</FieldDescription>
				</FieldContent>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${field.id}-allowed-types`}>
					{t("Allowed file types")}
				</FieldLabel>
				<Input
					id={`${field.id}-allowed-types`}
					onChange={(e) =>
						updateField(field.id, { allowed_file_types: e.target.value })
					}
					placeholder={t(".pdf,.png,.jpg")}
					value={field.allowed_file_types ?? ""}
				/>
				<FieldDescription>
					{t("Comma-separated extensions. Leave empty to allow any file.")}
				</FieldDescription>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${field.id}-max-size`}>
					{t("Max file size (MB)")}
				</FieldLabel>
				<Input
					id={`${field.id}-max-size`}
					onChange={(e) =>
						updateField(field.id, {
							max_file_size: e.target.value
								? Number(e.target.value)
								: undefined,
						})
					}
					type="number"
					value={field.max_file_size ?? ""}
				/>
				<FieldDescription>
					{t(
						"Largest a single upload can be. Leave blank for the account default."
					)}
				</FieldDescription>
			</Field>
			<FileMessagesEditor field={field} />
		</FieldSet>
	);
}
