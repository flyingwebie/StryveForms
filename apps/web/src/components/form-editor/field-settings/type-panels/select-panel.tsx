import type { FormField, SelectOption } from "@StryveForms/forms/types";
import { fieldOptions } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
	FieldSet,
} from "@StryveForms/ui/components/field";
import { Input } from "@StryveForms/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";

import { useEditor } from "../../state/editor-context";
import { OptionListEditor } from "../option-list-editor";
import { OptionSourceSummary } from "../option-source-editor";

const OPTION_LAYOUTS = [
	{ label: t("List (one per row)"), value: "list" },
	{ label: t("Inline (wrap)"), value: "inline" },
	{ label: t("Grid"), value: "grid" },
];

const COLUMN_CHOICES = [2, 3, 4, 5, 6];

const DISPLAY_MODES = [
	{ label: t("Text only"), value: "text_only" },
	{ label: t("Text and image"), value: "text_and_image" },
	{ label: t("Image only"), value: "image_only" },
];

const IMAGE_SIZES = [
	{ label: t("Small"), value: "sm" },
	{ label: t("Medium"), value: "md" },
	{ label: t("Large"), value: "lg" },
];

function OptionLayoutFields({ field }: { field: FormField }) {
	const { updateField } = useEditor();
	const layout = field.option_layout ?? "list";
	return (
		<FieldSet className="grid grid-cols-2 gap-2">
			<Field>
				<FieldLabel htmlFor={`${field.id}-option-layout`}>
					{t("Option layout")}
				</FieldLabel>
				<NativeSelect
					className="w-full"
					id={`${field.id}-option-layout`}
					onChange={(e) =>
						updateField(field.id, {
							option_layout: e.target.value as NonNullable<
								FormField["option_layout"]
							>,
						})
					}
					value={layout}
				>
					{OPTION_LAYOUTS.map((option) => (
						<NativeSelectOption key={option.value} value={option.value}>
							{option.label}
						</NativeSelectOption>
					))}
				</NativeSelect>
				<FieldDescription>
					{t("How the choices are arranged.")}
				</FieldDescription>
			</Field>
			{layout === "grid" ? (
				<Field>
					<FieldLabel htmlFor={`${field.id}-option-columns`}>
						{t("Columns")}
					</FieldLabel>
					<NativeSelect
						className="w-full"
						id={`${field.id}-option-columns`}
						onChange={(e) =>
							updateField(field.id, {
								option_columns: Number(e.target.value),
							})
						}
						value={String(field.option_columns ?? 2)}
					>
						{COLUMN_CHOICES.map((columns) => (
							<NativeSelectOption key={columns} value={String(columns)}>
								{t("{columns} columns", { columns })}
							</NativeSelectOption>
						))}
					</NativeSelect>
					<FieldDescription>{t("Fewer on small screens.")}</FieldDescription>
				</Field>
			) : null}
		</FieldSet>
	);
}

export function SelectPanel({
	field,
	onOpenDataSource,
}: {
	field: FormField;
	onOpenDataSource: () => void;
}) {
	const { updateField } = useEditor();
	const isMulti = field.type === "multi_select";
	const options = fieldOptions(field);

	function setOptions(next: SelectOption[]) {
		updateField(
			field.id,
			isMulti
				? { multi_select: { options: next } }
				: { select: { options: next } }
		);
	}

	const showsChoices = Boolean(
		field.without_dropdown || field.use_focused_selector
	);

	return (
		<FieldSet>
			<OptionSourceSummary field={field} onManage={onOpenDataSource} />
			<OptionListEditor
				onChange={setOptions}
				options={options}
				withImages={field.option_display_mode !== "text_only"}
			/>
			<FieldSet className="grid grid-cols-2 gap-2">
				<Field>
					<FieldLabel htmlFor={`${field.id}-display-mode`}>
						{t("Display as")}
					</FieldLabel>
					<NativeSelect
						id={`${field.id}-display-mode`}
						onChange={(e) =>
							updateField(field.id, {
								option_display_mode: e.target.value as never,
							})
						}
						value={field.option_display_mode ?? "text_only"}
					>
						{DISPLAY_MODES.map((mode) => (
							<NativeSelectOption key={mode.value} value={mode.value}>
								{mode.label}
							</NativeSelectOption>
						))}
					</NativeSelect>
					<FieldDescription>{t("Text, an image, or both.")}</FieldDescription>
				</Field>
				{field.option_display_mode === "text_only" ? null : (
					<Field>
						<FieldLabel htmlFor={`${field.id}-image-size`}>
							{t("Image size")}
						</FieldLabel>
						<NativeSelect
							id={`${field.id}-image-size`}
							onChange={(e) =>
								updateField(field.id, {
									option_image_size: e.target.value as never,
								})
							}
							value={field.option_image_size ?? "md"}
						>
							{IMAGE_SIZES.map((size) => (
								<NativeSelectOption key={size.value} value={size.value}>
									{size.label}
								</NativeSelectOption>
							))}
						</NativeSelect>
						<FieldDescription>
							{t("Size of each option's image.")}
						</FieldDescription>
					</Field>
				)}
			</FieldSet>
			<Field orientation="horizontal">
				<Checkbox
					checked={!field.without_dropdown}
					id={`${field.id}-dropdown`}
					onCheckedChange={(checked) =>
						updateField(field.id, { without_dropdown: checked !== true })
					}
				/>
				<FieldContent>
					<FieldLabel htmlFor={`${field.id}-dropdown`}>
						{t("Show as a dropdown")}
					</FieldLabel>
					<FieldDescription>
						{isMulti
							? t("Unchecked: every option shows as its own checkbox instead.")
							: t(
									"Unchecked: every option shows as its own radio button instead."
								)}
					</FieldDescription>
				</FieldContent>
			</Field>
			{showsChoices ? <OptionLayoutFields field={field} /> : null}
			<Field orientation="horizontal">
				<Checkbox
					checked={Boolean(field.allow_creation)}
					id={`${field.id}-allow-creation`}
					onCheckedChange={(checked) =>
						updateField(field.id, { allow_creation: checked === true })
					}
				/>
				<FieldContent>
					<FieldLabel htmlFor={`${field.id}-allow-creation`}>
						{t("Let respondents add their own option")}
					</FieldLabel>
					<FieldDescription>
						{t('Adds a "type to add a new option" row, like a tag input.')}
					</FieldDescription>
				</FieldContent>
			</Field>
			<Field orientation="horizontal">
				<Checkbox
					checked={Boolean(field.shuffle_options)}
					id={`${field.id}-shuffle`}
					onCheckedChange={(checked) =>
						updateField(field.id, { shuffle_options: checked === true })
					}
				/>
				<FieldContent>
					<FieldLabel htmlFor={`${field.id}-shuffle`}>
						{t("Shuffle option order")}
					</FieldLabel>
					<FieldDescription>
						{t("Randomizes the order per respondent, to reduce order bias.")}
					</FieldDescription>
				</FieldContent>
			</Field>
			{isMulti && (
				<FieldSet className="grid grid-cols-2 gap-2">
					<Field>
						<FieldLabel htmlFor={`${field.id}-min-selection`}>
							{t("Min selections")}
						</FieldLabel>
						<Input
							id={`${field.id}-min-selection`}
							onChange={(e) =>
								updateField(field.id, {
									min_selection: e.target.value ? Number(e.target.value) : null,
								})
							}
							type="number"
							value={field.min_selection ?? ""}
						/>
						<FieldDescription>{t("Fewest options required.")}</FieldDescription>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${field.id}-max-selection`}>
							{t("Max selections")}
						</FieldLabel>
						<Input
							id={`${field.id}-max-selection`}
							onChange={(e) =>
								updateField(field.id, {
									max_selection: e.target.value ? Number(e.target.value) : null,
								})
							}
							type="number"
							value={field.max_selection ?? ""}
						/>
						<FieldDescription>{t("Most options allowed.")}</FieldDescription>
					</Field>
				</FieldSet>
			)}
		</FieldSet>
	);
}
