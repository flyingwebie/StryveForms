import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	FieldDescription,
	FieldLabel,
	FieldSet,
} from "@StryveForms/ui/components/field";
import { Input } from "@StryveForms/ui/components/input";
import { PlusIcon, Trash2Icon } from "lucide-react";

import { useEditor } from "../../state/editor-context";

function StringListEditor({
	addLabel,
	description,
	itemLabel,
	items,
	label,
	onChange,
}: {
	addLabel: string;
	description: string;
	/** What a new item is called, before its number. */
	itemLabel: string;
	items: string[];
	label: string;
	onChange: (items: string[]) => void;
}) {
	return (
		<FieldSet className="gap-1.5">
			<FieldLabel>{label}</FieldLabel>
			<FieldDescription>{description}</FieldDescription>
			{items.map((item, index) => {
				const rowKey = `${label}-row-${index}`;
				return (
					<div className="flex items-center gap-1" key={rowKey}>
						<Input
							className="flex-1"
							onChange={(e) =>
								onChange(
									items.map((v, i) => (i === index ? e.target.value : v))
								)
							}
							value={item}
						/>
						<Button
							onClick={() => onChange(items.filter((_, i) => i !== index))}
							size="icon-xs"
							type="button"
							variant="ghost"
						>
							<Trash2Icon />
						</Button>
					</div>
				);
			})}
			<Button
				onClick={() => onChange([...items, `${itemLabel} ${items.length + 1}`])}
				size="sm"
				type="button"
				variant="outline"
			>
				<PlusIcon /> {addLabel}
			</Button>
		</FieldSet>
	);
}

export function MatrixPanel({ field }: { field: FormField }) {
	const { updateField } = useEditor();
	const rows = field.rows ?? [];
	const columns = (field.columns ?? []).map(String);

	return (
		<FieldSet>
			<StringListEditor
				addLabel={t("Add row")}
				description={t(
					"One question per row; respondents pick a column for each."
				)}
				itemLabel="Row"
				items={rows}
				label={t("Rows")}
				onChange={(next) => updateField(field.id, { rows: next })}
			/>
			<StringListEditor
				addLabel={t("Add column")}
				description={t("The answer choices available for every row.")}
				itemLabel="Column"
				items={columns}
				label={t("Columns")}
				onChange={(next) => updateField(field.id, { columns: next })}
			/>
		</FieldSet>
	);
}
