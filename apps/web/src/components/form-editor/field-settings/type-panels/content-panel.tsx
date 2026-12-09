import type { FormField } from "@StryveForms/forms/types";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
	FieldSet,
} from "@StryveForms/ui/components/field";
import { Input } from "@StryveForms/ui/components/input";
import { RichTextEditor } from "@StryveForms/ui/components/rich-text-editor";
import { Textarea } from "@StryveForms/ui/components/textarea";
import { CopyIcon } from "lucide-react";
import { toast } from "sonner";
import ImagePicker from "@/components/app/media/image-picker";
import { UploadButton } from "../../shared/upload-button";
import { useEditor } from "../../state/editor-context";

/**
 * A text block holds no answer, so there's no "Field ID" settings box for
 * it (see `CommonFieldSettings`'s `FieldIdSettings`, only shown for real
 * inputs) — just its id, read-only, to copy into a merge tag or an
 * integration elsewhere. "Show in emails"/"Show in PDFs" are
 * `FormField.include_in_email`/`include_in_pdf`, both off by default so
 * existing text blocks keep their current (invisible-to-email/PDF)
 * behaviour until someone opts in.
 */
function TextBlockOutputSettings({ field }: { field: FormField }) {
	const { updateField } = useEditor();
	return (
		<FieldSet className="flex flex-col gap-3">
			<Field orientation="horizontal">
				<Checkbox
					checked={Boolean(field.include_in_email)}
					id={`${field.id}-include-email`}
					onCheckedChange={(checked) =>
						updateField(field.id, { include_in_email: checked === true })
					}
				/>
				<FieldContent>
					<FieldLabel htmlFor={`${field.id}-include-email`}>
						Show in emails
					</FieldLabel>
					<FieldDescription>
						Adds this block to the "Include submission data" table of email
						notifications.
					</FieldDescription>
				</FieldContent>
			</Field>
			<Field orientation="horizontal">
				<Checkbox
					checked={Boolean(field.include_in_pdf)}
					id={`${field.id}-include-pdf`}
					onCheckedChange={(checked) =>
						updateField(field.id, { include_in_pdf: checked === true })
					}
				/>
				<FieldContent>
					<FieldLabel htmlFor={`${field.id}-include-pdf`}>
						Show in PDFs
					</FieldLabel>
					<FieldDescription>
						Adds this block to an auto-generated PDF template's zones.
					</FieldDescription>
				</FieldContent>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${field.id}-block-id`}>Block ID</FieldLabel>
				<div className="flex gap-2">
					<Input
						className="font-mono"
						id={`${field.id}-block-id`}
						readOnly
						value={field.id}
					/>
					<button
						aria-label="Copy block ID"
						className="shrink-0 rounded-md border px-2.5 text-muted-foreground hover:bg-muted hover:text-foreground"
						onClick={() => {
							navigator.clipboard.writeText(field.id);
							toast.success("Block ID copied");
						}}
						title="Copy block ID"
						type="button"
					>
						<CopyIcon className="size-3.5" />
					</button>
				</div>
			</Field>
		</FieldSet>
	);
}

function MediaBlockPanel({
	accept,
	field,
	urlKey,
}: {
	accept: string;
	field: FormField;
	urlKey: "audio_block" | "image_block" | "video_block";
}) {
	const { updateField } = useEditor();
	return (
		<FieldSet>
			<Field>
				<FieldLabel htmlFor={`${field.id}-url`}>URL</FieldLabel>
				<Input
					id={`${field.id}-url`}
					onChange={(e) => updateField(field.id, { [urlKey]: e.target.value })}
					placeholder="https://…"
					value={(field[urlKey] as string | undefined) ?? ""}
				/>
				<FieldDescription>
					Link to an existing file, or upload one below instead.
				</FieldDescription>
			</Field>
			<UploadButton
				accept={accept}
				label="Upload file"
				onUploaded={(url) => updateField(field.id, { [urlKey]: url })}
			/>
		</FieldSet>
	);
}

/**
 * Image block: the same picker as every other image (upload, library,
 * Unsplash) plus alt text. The URL lives in `image_block` (OpnForm's key);
 * alt text and the Unsplash credit live in `image`.
 */
function ImageBlockPanel({ field }: { field: FormField }) {
	const { meta, updateField } = useEditor();
	const url = field.image_block as string | undefined;
	return (
		<FieldSet>
			<ImagePicker
				onChange={(picked) =>
					updateField(field.id, {
						image: picked
							? { ...field.image, credit: picked.credit, url: picked.url }
							: undefined,
						image_block: picked?.url ?? "",
					})
				}
				value={url ? { credit: field.image?.credit, url } : null}
				workspaceId={meta.workspaceId}
			/>
			{url ? (
				<Field>
					<FieldLabel htmlFor={`${field.id}-alt`}>Alt text</FieldLabel>
					<Input
						id={`${field.id}-alt`}
						onChange={(e) =>
							updateField(field.id, {
								image: { ...field.image, alt: e.target.value, url },
							})
						}
						placeholder="Describe the image for screen readers"
						value={field.image?.alt ?? ""}
					/>
				</Field>
			) : null}
		</FieldSet>
	);
}

export function ContentPanel({ field }: { field: FormField }) {
	const { updateField } = useEditor();

	if (field.type === "nf-text") {
		return (
			<FieldSet>
				<Field>
					<FieldLabel>Content</FieldLabel>
					<RichTextEditor
						minHeight={120}
						onChange={(html) => updateField(field.id, { content: html })}
						toolbar="full"
						value={field.content ?? ""}
					/>
					<FieldDescription>
						Shown as-is on the form; not an input, so it has no answer. Type "/"
						for a quick menu of headings, lists, a quote, code, a divider, an
						image or a table.
					</FieldDescription>
				</Field>
				<TextBlockOutputSettings field={field} />
			</FieldSet>
		);
	}

	if (field.type === "nf-code") {
		return (
			<FieldSet>
				<Field>
					<FieldLabel htmlFor={`${field.id}-code`}>HTML</FieldLabel>
					<Textarea
						className="min-h-40 font-mono"
						id={`${field.id}-code`}
						onChange={(e) => updateField(field.id, { content: e.target.value })}
						value={field.content ?? ""}
					/>
					<FieldDescription>
						Raw HTML embedded in the form — use for widgets the other blocks
						don't cover.
					</FieldDescription>
				</Field>
			</FieldSet>
		);
	}

	if (field.type === "nf-image") {
		return <ImageBlockPanel field={field} />;
	}

	if (field.type === "nf-video") {
		return (
			<MediaBlockPanel accept="video/*" field={field} urlKey="video_block" />
		);
	}

	if (field.type === "nf-audio") {
		return (
			<MediaBlockPanel accept="audio/*" field={field} urlKey="audio_block" />
		);
	}

	if (field.type === "nf-page-break") {
		return (
			<FieldSet className="grid grid-cols-2 gap-2">
				<Field>
					<FieldLabel htmlFor={`${field.id}-next`}>Next button</FieldLabel>
					<Input
						id={`${field.id}-next`}
						onChange={(e) =>
							updateField(field.id, { next_btn_text: e.target.value })
						}
						placeholder="Next"
						value={field.next_btn_text ?? ""}
					/>
					<FieldDescription>Default label: Next.</FieldDescription>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${field.id}-prev`}>Previous button</FieldLabel>
					<Input
						id={`${field.id}-prev`}
						onChange={(e) =>
							updateField(field.id, { previous_btn_text: e.target.value })
						}
						placeholder="Previous"
						value={field.previous_btn_text ?? ""}
					/>
					<FieldDescription>Default label: Previous.</FieldDescription>
				</Field>
			</FieldSet>
		);
	}

	return null;
}
