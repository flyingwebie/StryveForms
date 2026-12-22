import type { FormField } from "@StryveForms/forms/types";
import { t, tr } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
	FieldSet,
} from "@StryveForms/ui/components/field";
import { Input } from "@StryveForms/ui/components/input";
import { EyeIcon } from "lucide-react";

import { useEditor } from "../state/editor-context";
import { ConditionTree } from "./logic/condition-tree";
import { buildFieldOptions } from "./logic/field-options";

export function ValidationSection({
	field,
	onOpenLogic,
}: {
	field: FormField;
	onOpenLogic: () => void;
}) {
	const { state, updateField } = useEditor();
	const properties = state.settings.properties as FormField[];
	const fieldOptions = buildFieldOptions(
		properties,
		state.settings.computedVariables,
		field.id
	);
	const validation = field.validation ?? {
		error_conditions: { conditions: null },
		error_message: "",
	};

	return (
		<FieldSet>
			<div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
				<p>
					{tr(
						"Want to show or hide this field depending on another answer? That's in the <0>Logic</0> tab.",
						{ 0: (text) => <span className="font-medium">{text}</span> }
					)}
				</p>
				<div>
					<Button
						onClick={onOpenLogic}
						size="sm"
						type="button"
						variant="outline"
					>
						<EyeIcon /> {t("Set visibility")}
					</Button>
				</div>
			</div>
			<FieldContent>
				<FieldDescription>
					{t(
						"Validation checks an answer when it's submitted. If the conditions below aren't met, the respondent sees your error message and can't submit until they change their answer. It only runs when this field has an answer."
					)}
				</FieldDescription>
			</FieldContent>
			<ConditionTree
				context="validation"
				fieldOptions={fieldOptions}
				onChange={(conditions) =>
					updateField(field.id, {
						validation: {
							...validation,
							error_conditions: { conditions },
						},
					})
				}
				value={validation.error_conditions.conditions ?? null}
			/>
			<Field>
				<FieldLabel htmlFor="validation-error-message">
					{t("Error message")}
				</FieldLabel>
				<Input
					id="validation-error-message"
					onChange={(e) =>
						updateField(field.id, {
							validation: { ...validation, error_message: e.target.value },
						})
					}
					placeholder={t("This answer isn't valid.")}
					value={validation.error_message}
				/>
				<FieldDescription>
					{t(
						"Shown under the field when the answer doesn't meet the conditions above."
					)}
				</FieldDescription>
			</Field>
		</FieldSet>
	);
}
