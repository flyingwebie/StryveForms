import { t } from "@StryveForms/i18n/t";
import {
	Command,
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@StryveForms/ui/components/command";
import { useEffect, useMemo, useState } from "react";

import { BlockIcon } from "../shared/block-icon";
import { useEditor } from "../state/editor-context";
import {
	filterBlocks,
	groupBlocks,
	resolveInsertIndex,
} from "./add-block-panel";

/**
 * ⌘K / Ctrl+K in the form editor: a searchable list of every block, grouped
 * by section. Picking one adds it after the selected field (or at the end).
 * Inside the editor this takes ⌘K over from the app-wide command menu.
 */
export function BlockPickerDialog() {
	const { addBlockAt, closeAddBlockPanel, readOnly, state } = useEditor();
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const { properties, presentationStyle } = state.settings;

	useEffect(() => {
		if (readOnly) {
			return;
		}
		function onKeyDown(e: KeyboardEvent) {
			if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
				// Capture phase on window: runs before the app shell's own ⌘K
				// listener, which this stops so only the block picker opens.
				e.preventDefault();
				e.stopImmediatePropagation();
				closeAddBlockPanel();
				setOpen((was) => !was);
			}
		}
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [closeAddBlockPanel, readOnly]);

	const groups = useMemo(
		() => groupBlocks(filterBlocks(presentationStyle, search)),
		[presentationStyle, search]
	);

	function add(blockId: string) {
		addBlockAt(
			blockId,
			resolveInsertIndex(null, properties, state.selectedFieldId)
		);
		setOpen(false);
		setSearch("");
	}

	return (
		<CommandDialog
			className="sm:max-w-2xl"
			description={t("Search for a block to add to the form.")}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) {
					setSearch("");
				}
			}}
			open={open}
			title={t("Add a block")}
		>
			<Command shouldFilter={false}>
				<CommandInput
					onValueChange={setSearch}
					placeholder={t("Search blocks…")}
					value={search}
				/>
				<CommandList className="max-h-[min(32rem,70vh)]">
					<CommandEmpty>
						{t('No blocks match "{search}".', { search })}
					</CommandEmpty>
					{groups.map((group) => (
						<CommandGroup heading={group.label} key={group.value}>
							{group.blocks.map((block) => (
								<CommandItem
									className="items-start gap-3 py-2"
									key={block.id}
									onSelect={() => add(block.id)}
									value={`${group.value}-${block.id}`}
								>
									<div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary-soft-foreground">
										<BlockIcon className="size-4" name={block.icon} />
									</div>
									<div className="flex min-w-0 flex-col gap-0.5">
										<span className="font-medium">{t(block.title)}</span>
										<span className="truncate text-muted-foreground text-xs">
											{t(block.description)}
										</span>
									</div>
								</CommandItem>
							))}
						</CommandGroup>
					))}
				</CommandList>
			</Command>
		</CommandDialog>
	);
}
