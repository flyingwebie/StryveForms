import { blockForField } from "@StryveForms/forms/blocks";
import { conversionTargets } from "@StryveForms/forms/field-conversion";
import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import {
	Field,
	FieldDescription,
	FieldLabel,
} from "@StryveForms/ui/components/field";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";

import { useEditor } from "../state/editor-context";

/**
 * Lets the author turn a field into a related kind (dropdown ↔ radios ↔
 * checkboxes, short text ↔ email, …). Hidden for fields with no related
 * kinds.
 */
export function FieldTypePicker({ field }: { field: FormField }) {
	const { changeFieldType } = useEditor();
	const current = blockForField(field);
	const targets = conversionTargets(field);
	if (!current || targets.length === 0) {
		return null;
	}
	const choices = [current, ...targets];
	return (
		<Field>
			<FieldLabel htmlFor={`${field.id}-field-type`}>
				{t("Field type")}
			</FieldLabel>
			<NativeSelect
				className="w-full"
				id={`${field.id}-field-type`}
				onChange={(e) => changeFieldType(field.id, e.target.value)}
				value={current.id}
			>
				{choices.map((block) => (
					<NativeSelectOption key={block.id} value={block.id}>
						{t(block.title)}
					</NativeSelectOption>
				))}
			</NativeSelect>
			<FieldDescription>
				{t("Keeps the label, options, logic and earlier answers.")}
			</FieldDescription>
		</Field>
	);
}
