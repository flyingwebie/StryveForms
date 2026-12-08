import type { OptionSource } from "@StryveForms/forms/option-source";
import type { FormField, SelectOption } from "@StryveForms/forms/types";

import { useEditor } from "../state/editor-context";
import { OptionSourceEditor } from "./option-source-editor";

/** The Data source tab: options for a choice field fetched from a URL. */
export function DataSourceSection({ field }: { field: FormField }) {
	const { updateField } = useEditor();
	const isMulti = field.type === "multi_select";

	function setFetchedOptions(
		options: SelectOption[],
		source: OptionSource | undefined
	) {
		updateField(field.id, {
			...(isMulti ? { multi_select: { options } } : { select: { options } }),
			options_source: source,
		});
	}

	return (
		<OptionSourceEditor field={field} onOptionsChange={setFetchedOptions} />
	);
}
