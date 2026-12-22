import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Kbd } from "@StryveForms/ui/components/kbd";
import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { PlusIcon } from "lucide-react";

import { listItemId } from "../dnd/drag-data";
import { useEditor } from "../state/editor-context";
import { FieldRow } from "./field-row";

const MOD_KEY =
	typeof navigator !== "undefined" && /Mac|iP(hone|ad)/.test(navigator.platform)
		? "⌘"
		: "Ctrl+";

/** Clean outline of the form's fields; adding blocks happens in the slide-out panel. */
export function BuildTab() {
	const { openAddBlockPanel, readOnly, state } = useEditor();
	const properties = state.settings.properties as FormField[];

	return (
		// pb-24 (~6rem): keeps the last field clear of the floating TanStack
		// devtools button that overlaps the bottom of this panel.
		<div className="flex flex-col gap-3 p-3 pb-24">
			{readOnly ? null : (
				<Button onClick={() => openAddBlockPanel(null)} type="button">
					<PlusIcon /> {t("Add block")}
					<Kbd className="ml-auto bg-primary-foreground/15 text-primary-foreground">
						{MOD_KEY}K
					</Kbd>
				</Button>
			)}
			<div className="flex items-center justify-between gap-2">
				<p className="font-medium text-subtle-foreground text-xs uppercase tracking-wide">
					{t("Fields")}
				</p>
				<span className="text-muted-foreground text-xs">
					{properties.length}
				</span>
			</div>
			{properties.length === 0 ? (
				<p className="text-muted-foreground text-xs">
					{t("No fields yet. Add your first block to get started.")}
				</p>
			) : (
				<SortableContext
					items={properties.map((f) => listItemId(f.id))}
					strategy={verticalListSortingStrategy}
				>
					<div className="flex flex-col gap-0.5">
						{properties.map((field) => (
							<FieldRow field={field} key={field.id} />
						))}
					</div>
				</SortableContext>
			)}
		</div>
	);
}
