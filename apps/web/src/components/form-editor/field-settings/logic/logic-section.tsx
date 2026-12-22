import { isLayoutType } from "@StryveForms/forms/blocks";
import type { LogicAction } from "@StryveForms/forms/logic";
import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
	FieldSet,
} from "@StryveForms/ui/components/field";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";

import { useEditor } from "../../state/editor-context";
import { ConditionTree } from "./condition-tree";
import { buildFieldOptions } from "./field-options";
import { allowedActionsFor } from "./operators";

/**
 * Who sees the field, in plain words. Stored as the field's `hidden` flag plus
 * a show/hide logic action (the engine in packages/forms/src/logic.ts):
 * "show when" = starts hidden + `show-block`, "hide when" = `hide-block`.
 */
export type Visibility = "always" | "hidden" | "hide-when" | "show-when";

const VISIBILITY_CHOICES: { label: string; value: Visibility }[] = [
	{ label: t("Always show"), value: "always" },
	{ label: t("Show only when…"), value: "show-when" },
	{ label: t("Hide when…"), value: "hide-when" },
	{ label: t("Always hidden"), value: "hidden" },
];

const VISIBILITY_HINTS: Record<Visibility, string> = {
	always: t("Everyone sees this field."),
	hidden: t(
		"Nobody sees it. Useful for values filled from the URL or by other logic."
	),
	"hide-when": t(
		"Visible until the conditions below are met. A hidden field's answer isn't saved."
	),
	"show-when": t(
		"Hidden until the conditions below are met. While hidden it isn't required, and its answer isn't saved."
	),
};

const SHOW_HIDE: LogicAction[] = ["show-block", "hide-block"];

export function visibilityOf(field: FormField): Visibility {
	const actions = field.logic?.actions ?? [];
	if (field.hidden) {
		return actions.includes("show-block") ? "show-when" : "hidden";
	}
	return actions.includes("hide-block") ? "hide-when" : "always";
}

const ACTION_HINTS: Record<string, string> = {
	"disable-block": t("Field stays visible but respondents can't edit it."),
	"enable-block": t("Re-enables a field that starts disabled."),
	"make-it-optional": t("Respondents can submit without answering it."),
	"require-answer": t("Respondents must answer before submitting."),
};

export function LogicSection({ field }: { field: FormField }) {
	const { state, updateField } = useEditor();
	const properties = state.settings.properties as FormField[];
	const fieldOptions = buildFieldOptions(
		properties,
		state.settings.computedVariables,
		field.id
	);
	const logic = field.logic ?? { actions: [], conditions: null };
	const isLayoutBlock = isLayoutType(field.type);
	const visibility = visibilityOf(field);
	const conditional = visibility === "show-when" || visibility === "hide-when";
	// Show/hide is the Visibility picker; the rest stay checkboxes.
	const otherActions = allowedActionsFor(field, { isLayoutBlock }).filter(
		(action) => !SHOW_HIDE.includes(action.value as LogicAction)
	);

	function setVisibility(next: Visibility) {
		const kept = logic.actions.filter((a) => !SHOW_HIDE.includes(a));
		let action: LogicAction | null = null;
		if (next === "show-when") {
			action = "show-block";
		} else if (next === "hide-when") {
			action = "hide-block";
		}
		updateField(field.id, {
			hidden: next === "show-when" || next === "hidden",
			logic: { ...logic, actions: action ? [...kept, action] : kept },
		});
	}

	function toggleAction(action: string, checked: boolean) {
		const nextActions = checked
			? [...logic.actions, action as LogicAction]
			: logic.actions.filter((a) => a !== action);
		updateField(field.id, { logic: { ...logic, actions: nextActions } });
	}

	let conditionsTitle = t("When these conditions are met");
	if (visibility === "show-when") {
		conditionsTitle = t("Show this field when");
	} else if (visibility === "hide-when") {
		conditionsTitle = t("Hide this field when");
	}

	return (
		<FieldSet>
			<Field>
				<FieldLabel htmlFor={`${field.id}-visibility`}>
					{t("Visibility")}
				</FieldLabel>
				<NativeSelect
					className="w-full"
					id={`${field.id}-visibility`}
					onChange={(e) => setVisibility(e.target.value as Visibility)}
					value={visibility}
				>
					{VISIBILITY_CHOICES.map((choice) => (
						<NativeSelectOption key={choice.value} value={choice.value}>
							{choice.label}
						</NativeSelectOption>
					))}
				</NativeSelect>
				<FieldDescription>{VISIBILITY_HINTS[visibility]}</FieldDescription>
			</Field>

			<div className="flex flex-col gap-2">
				<p className="font-medium text-sm">{conditionsTitle}</p>
				<ConditionTree
					fieldOptions={fieldOptions}
					onChange={(conditions) =>
						updateField(field.id, { logic: { ...logic, conditions } })
					}
					value={logic.conditions}
				/>
				{conditional && !logic.conditions ? (
					<p className="text-amber-600 text-xs dark:text-amber-400">
						{t(
							'Add a condition, e.g. "Do you want to share any photos" equals "Yes". Until then the field is {value}.',
							{
								value:
									visibility === "show-when"
										? t("always hidden")
										: t("always visible"),
							}
						)}
					</p>
				) : null}
			</div>

			{logic.conditions && otherActions.length > 0 ? (
				<FieldSet className="gap-3">
					<p className="font-medium text-sm">
						{conditional ? t("Also, when they're met") : t("Then")}
					</p>
					{otherActions.map((action) => (
						<Field key={action.value} orientation="horizontal">
							<Checkbox
								checked={logic.actions.includes(action.value as LogicAction)}
								id={`action-${action.value}`}
								onCheckedChange={(checked) =>
									toggleAction(action.value, checked === true)
								}
							/>
							<FieldContent>
								<FieldLabel htmlFor={`action-${action.value}`}>
									{action.label}
								</FieldLabel>
								<FieldDescription>
									{ACTION_HINTS[action.value]}
								</FieldDescription>
							</FieldContent>
						</Field>
					))}
				</FieldSet>
			) : null}
		</FieldSet>
	);
}
