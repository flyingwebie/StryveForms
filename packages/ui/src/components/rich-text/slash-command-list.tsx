import { t } from "@StryveForms/i18n/t";
import { cn } from "@StryveForms/ui/lib/utils";
import type {
	SuggestionKeyDownProps,
	SuggestionProps,
} from "@tiptap/suggestion";
import { type Ref, useImperativeHandle, useState } from "react";

import type { SlashCommandItem } from "./slash-command";

export interface SlashCommandListHandle {
	onKeyDown: (props: SuggestionKeyDownProps) => boolean;
}

type SlashCommandListProps = SuggestionProps<SlashCommandItem> & {
	ref?: Ref<SlashCommandListHandle>;
};

/** Popup shown while typing "/" to pick a block to insert. */
export function SlashCommandList({
	command,
	items,
	query,
	ref,
}: SlashCommandListProps) {
	const [selection, setSelection] = useState({ index: 0, query });
	// Reset the highlight whenever the search text changes.
	const active = selection.query === query ? selection.index : 0;
	const setActive = (index: number) => setSelection({ index, query });

	const pick = (index: number) => {
		const item = items[index];
		if (item) {
			command(item);
		}
	};

	useImperativeHandle(ref, () => ({
		onKeyDown: ({ event }) => {
			const total = Math.max(items.length, 1);
			if (event.key === "ArrowDown") {
				setActive((active + 1) % total);
				return true;
			}
			if (event.key === "ArrowUp") {
				setActive((active - 1 + total) % total);
				return true;
			}
			if (event.key === "Enter" || event.key === "Tab") {
				pick(active);
				return true;
			}
			return false;
		},
	}));

	if (items.length === 0) {
		return (
			<div className="rounded-md border bg-popover p-2 text-muted-foreground text-xs shadow-md">
				{t("No matching blocks")}
			</div>
		);
	}
	return (
		<div
			aria-label={t("Insert a block")}
			className="max-h-72 min-w-56 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
			role="listbox"
		>
			{items.map((item, index) => {
				const Icon = item.icon;
				return (
					<button
						aria-selected={index === active}
						className={cn(
							"flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs",
							index === active
								? "bg-accent text-accent-foreground"
								: "hover:bg-muted"
						)}
						key={item.id}
						onClick={() => pick(index)}
						onMouseEnter={() => setActive(index)}
						role="option"
						type="button"
					>
						<Icon className="size-3.5 shrink-0 text-muted-foreground" />
						<span className="flex flex-col">
							<span className="font-medium">{item.label}</span>
							<span className="text-[11px] text-muted-foreground">
								{item.description}
							</span>
						</span>
					</button>
				);
			})}
		</div>
	);
}
