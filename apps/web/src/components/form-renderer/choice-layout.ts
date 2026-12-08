import type { FormField } from "@StryveForms/forms/types";

export const OPTION_COLUMN_CHOICES = [2, 3, 4, 5, 6] as const;
const DEFAULT_COLUMNS = 2;

/** Narrow containers get fewer columns, so options stay readable on phones. */
const GRID_COLUMNS: Record<number, string> = {
	2: "grid grid-cols-1 @sm:grid-cols-2",
	3: "grid grid-cols-2 @md:grid-cols-3",
	4: "grid grid-cols-2 @md:grid-cols-4",
	5: "grid grid-cols-2 @md:grid-cols-3 @lg:grid-cols-5",
	6: "grid grid-cols-3 @md:grid-cols-4 @lg:grid-cols-6",
};

export interface ChoiceLayout {
	/** Classes for the element holding the options. */
	container: string;
	/** Extra classes for each option. */
	item: string;
	/** Classes for each option's text: wraps in a grid or inline, truncates in a list. */
	label: string;
}

/**
 * How radio / checkbox options are arranged (`option_layout`). `fallback` is
 * used when the owner hasn't picked one, e.g. the focused-mode card grid.
 */
export function choiceLayout(
	field: Pick<FormField, "option_columns" | "option_layout">,
	fallback: "grid-2" | "list" = "list"
): ChoiceLayout {
	const layout =
		field.option_layout ?? (fallback === "grid-2" ? "grid" : "list");
	if (layout === "inline") {
		return {
			container: "flex flex-wrap gap-2",
			item: "w-auto",
			label: "min-w-0 break-words",
		};
	}
	if (layout === "grid") {
		const columns = field.option_columns ?? DEFAULT_COLUMNS;
		return {
			container: `${GRID_COLUMNS[columns] ?? GRID_COLUMNS[DEFAULT_COLUMNS]} gap-2`,
			item: "h-full",
			label: "min-w-0 break-words",
		};
	}
	return {
		container: "flex flex-col gap-2",
		item: "",
		label: "min-w-0 truncate",
	};
}
