import { t } from "@StryveForms/i18n/t";
import { TableHead } from "@StryveForms/ui/components/table";
import { cn } from "@StryveForms/ui/lib/utils";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Header } from "@tanstack/react-table";
import { GripVerticalIcon } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";

/** How far one arrow key press moves a column edge. */
const KEYBOARD_RESIZE_STEP = 16;

/**
 * The drag handle on a header's right edge. Drag to resize, double-click to
 * go back to the default width, or focus it and use the arrow keys.
 */
function ColumnResizeHandle<TData>({
	header,
	label,
}: {
	header: Header<TData, unknown>;
	label: string;
}) {
	const { column } = header;
	const { table } = header.getContext();
	const resize = header.getResizeHandler();

	const onKeyDown = (event: KeyboardEvent) => {
		const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		if (!direction) {
			return;
		}
		event.preventDefault();
		const minSize = column.columnDef.minSize ?? 0;
		const maxSize = column.columnDef.maxSize ?? Number.POSITIVE_INFINITY;
		const size = Math.min(
			maxSize,
			Math.max(minSize, column.getSize() + direction * KEYBOARD_RESIZE_STEP)
		);
		table.setColumnSizing((previous) => ({ ...previous, [column.id]: size }));
	};

	return (
		<button
			aria-label={t("Resize {label} column", { label })}
			className={cn(
				"absolute top-0 right-0 z-10 h-full w-2 translate-x-1/2 cursor-col-resize touch-none select-none",
				"after:absolute after:inset-y-2 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-border after:transition-colors",
				"hover:after:bg-primary focus-visible:outline-none focus-visible:after:bg-primary",
				column.getIsResizing() && "after:bg-primary"
			)}
			onClick={(event) => event.stopPropagation()}
			onDoubleClick={() => column.resetSize()}
			onKeyDown={onKeyDown}
			onMouseDown={resize}
			onTouchStart={resize}
			type="button"
		/>
	);
}

/** A table header cell that can be dragged to reorder columns and resized. */
export function SortableTableHead<TData>({
	children,
	draggable,
	header,
	label,
}: {
	children: ReactNode;
	draggable: boolean;
	header: Header<TData, unknown>;
	label: string;
}) {
	const {
		attributes,
		isDragging,
		listeners,
		setNodeRef,
		transform,
		transition,
	} = useSortable({ disabled: !draggable, id: header.column.id });

	const width = header.getSize();
	const resizable = header.column.getCanResize();

	if (!draggable) {
		return (
			<TableHead className="relative" style={{ width }}>
				{children}
				{resizable ? (
					<ColumnResizeHandle header={header} label={label} />
				) : null}
			</TableHead>
		);
	}

	const style = {
		opacity: isDragging ? 0.6 : 1,
		transform: CSS.Transform.toString(transform),
		transition,
		width,
	};

	return (
		<TableHead className="group/head relative" ref={setNodeRef} style={style}>
			<div className="flex min-w-0 items-center gap-1">
				<button
					aria-label={t("Drag to reorder {label}", { label })}
					className="flex size-5 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground opacity-0 transition-opacity active:cursor-grabbing group-hover/head:opacity-100"
					type="button"
					{...attributes}
					{...listeners}
				>
					<GripVerticalIcon className="size-3.5" />
				</button>
				<div className="min-w-0 flex-1 truncate">{children}</div>
			</div>
			{resizable ? <ColumnResizeHandle header={header} label={label} /> : null}
		</TableHead>
	);
}
