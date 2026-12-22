import type { SubmissionDto } from "@StryveForms/api/routers/submission";
import type { FormField } from "@StryveForms/forms/types";
import { answerFields } from "@StryveForms/forms/values";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Calendar } from "@StryveForms/ui/components/calendar";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import { Input } from "@StryveForms/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@StryveForms/ui/components/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@StryveForms/ui/components/select";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableHeader,
	TableRow,
} from "@StryveForms/ui/components/table";
import { Tabs, TabsList, TabsTrigger } from "@StryveForms/ui/components/tabs";
import { cn } from "@StryveForms/ui/lib/utils";
import {
	closestCenter,
	DndContext,
	type DragEndEvent,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	horizontalListSortingStrategy,
	SortableContext,
	sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
	type ColumnDef,
	type ColumnSizingState,
	flexRender,
	getCoreRowModel,
	type Table as ReactTableInstance,
	type SortingState,
	useReactTable,
	type VisibilityState,
} from "@tanstack/react-table";
import { subDays } from "date-fns";
import {
	CalendarIcon,
	DownloadIcon,
	InboxIcon,
	SearchIcon,
	SlidersHorizontalIcon,
	Trash2Icon,
	XIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/app/confirm-dialog";
import BulkDownloadMenu from "@/components/app/pdf/bulk-download-menu";
import {
	defaultColumnOrder,
	reconcileColumnOrder,
} from "@/components/app/submissions/column-order";
import {
	type ColumnOrderItem,
	ColumnOrderMenu,
} from "@/components/app/submissions/column-order-menu";
import {
	COLUMN_SIZE,
	SELECT_COLUMN_ID,
	useSubmissionColumns,
} from "@/components/app/submissions/columns";
import { SortableTableHead } from "@/components/app/submissions/sortable-table-head";
import SubmissionCardList from "@/components/app/submissions/submission-card-list";
import SubmissionModal from "@/components/app/submissions/submission-modal";
import { apiBase } from "@/lib/api-url";
import { dateLocale } from "@/lib/i18n";
import { useTRPC } from "@/utils/trpc";

export const Route = createFileRoute("/_auth/dashboard/forms/$formId/")({
	component: RouteComponent,
});

type StatusFilter = "all" | "completed" | "partial";
interface SubmissionDateRange {
	from: Date | undefined;
	to?: Date | undefined;
}
const PAGE_SIZES = [10, 25, 50, 100] as const;

const DATE_PRESETS = [
	{ days: 0, label: t("Today") },
	{ days: 6, label: t("Last 7 days") },
	{ days: 29, label: t("Last 30 days") },
	{ days: 89, label: t("Last 90 days") },
] as const;

function columnStorageKey(formId: string) {
	return `stryveforms.submissionColumns.${formId}`;
}

/** Per-form column widths the user dragged to. */
function columnWidthStorageKey(formId: string) {
	return `stryveforms.submissionColumnWidths.${formId}`;
}

/** Per-form column order, kept separate from visibility (task: reorder columns). */
function columnOrderStorageKey(formId: string) {
	return `stryveforms.submissionColumnOrder.${formId}`;
}

function formatDate(date: Date) {
	return date.toLocaleDateString(dateLocale(), {
		day: "numeric",
		month: "short",
	});
}

/** "Oct 1 – Oct 29, 2026", the popover footer's full-precision echo of the draft range. */
function formatRangeWithYear(range: SubmissionDateRange | undefined): string {
	if (!range?.from) {
		return t("Select a range");
	}
	const year = range.from.getFullYear();
	if (!range.to || range.to.getTime() === range.from.getTime()) {
		return `${formatDate(range.from)}, ${year}`;
	}
	return `${formatDate(range.from)} – ${formatDate(range.to)}, ${year}`;
}

function SortableHeader({
	children,
	column,
}: {
	children: ReactNode;
	column: {
		getCanSort: () => boolean;
		getIsSorted: () => false | "asc" | "desc";
		getToggleSortingHandler: () => ((event: unknown) => void) | undefined;
	};
}) {
	if (!column.getCanSort()) {
		return <>{children}</>;
	}
	const sorted = column.getIsSorted();
	return (
		<button
			className="flex min-w-0 max-w-full items-center gap-1 hover:text-foreground"
			onClick={column.getToggleSortingHandler()}
			type="button"
		>
			<span className="truncate">{children}</span>
			{sorted === "asc" ? " ↑" : null}
			{sorted === "desc" ? " ↓" : null}
		</button>
	);
}

/**
 * Prev/Next through the submissions table's overall order — across pages,
 * respecting the current filters/search/sort — not just the rows currently
 * loaded on screen. At a page boundary it loads the adjacent page and lands
 * on its first (going forward) or last (going back) row once it arrives.
 */
function useSubmissionNavigation({
	activeSubmissionId,
	items,
	page,
	pageCount,
	perPage,
	setActiveSubmissionId,
	setPage,
	total,
}: {
	activeSubmissionId: string | null;
	items: SubmissionDto[];
	page: number;
	pageCount: number;
	perPage: number;
	setActiveSubmissionId: (id: string | null) => void;
	setPage: (updater: (previous: number) => number) => void;
	total: number;
}) {
	// Set right before changing `page` at a page boundary, so the effect
	// below knows which end of the newly-loaded page to land on.
	const [pendingNav, setPendingNav] = useState<"first" | "last" | null>(null);

	useEffect(() => {
		if (!pendingNav || items.length === 0) {
			return;
		}
		const target = pendingNav === "first" ? items[0] : items.at(-1);
		if (target) {
			setActiveSubmissionId(target.id);
		}
		setPendingNav(null);
	}, [pendingNav, items, setActiveSubmissionId]);

	const indexInPage = items.findIndex((item) => item.id === activeSubmissionId);
	const globalIndex =
		indexInPage === -1 ? null : (page - 1) * perPage + indexInPage;
	const hasPrev = globalIndex !== null && globalIndex > 0;
	const hasNext = globalIndex !== null && globalIndex < total - 1;
	const positionLabel =
		globalIndex === null
			? null
			: t("{globalIndex} of {total}", { globalIndex: globalIndex + 1, total });

	const goPrev = () => {
		if (indexInPage > 0) {
			setActiveSubmissionId(items[indexInPage - 1].id);
		} else if (page > 1) {
			setPendingNav("last");
			setPage((p) => p - 1);
		}
	};
	const goNext = () => {
		if (indexInPage !== -1 && indexInPage < items.length - 1) {
			setActiveSubmissionId(items[indexInPage + 1].id);
		} else if (page < pageCount) {
			setPendingNav("first");
			setPage((p) => p + 1);
		}
	};

	return { goNext, goPrev, hasNext, hasPrev, positionLabel };
}

/** The toolbar's date-range control: quick presets, a two-month calendar, and an explicit Apply. */
function DateRangeControl({
	dateRange,
	dateRangeLabel,
	setDateRange,
}: {
	dateRange: SubmissionDateRange | undefined;
	dateRangeLabel: string;
	setDateRange: (range: SubmissionDateRange | undefined) => void;
}) {
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState<SubmissionDateRange | undefined>(
		dateRange
	);

	return (
		<Popover
			onOpenChange={(next) => {
				setOpen(next);
				if (next) {
					setDraft(dateRange);
				}
			}}
			open={open}
		>
			<PopoverTrigger
				render={
					<Button size="sm" variant="outline">
						<CalendarIcon /> {dateRangeLabel}
					</Button>
				}
			/>
			<PopoverContent align="start" className="w-auto p-0">
				<div className="flex">
					<div className="flex w-36 shrink-0 flex-col gap-0.5 border-border border-r p-2">
						{DATE_PRESETS.map((preset) => (
							<Button
								className="justify-start"
								key={preset.label}
								onClick={() => {
									const to = new Date();
									setDraft({ from: subDays(to, preset.days), to });
								}}
								size="sm"
								variant="ghost"
							>
								{preset.label}
							</Button>
						))}
					</div>
					<div className="flex flex-col">
						<Calendar
							defaultMonth={draft?.from}
							mode="range"
							numberOfMonths={2}
							onSelect={setDraft}
							selected={draft}
						/>
						<div className="flex items-center justify-between gap-3 border-t p-3">
							<span className="text-muted-foreground text-xs">
								{formatRangeWithYear(draft)}
							</span>
							<div className="flex gap-2">
								<Button
									onClick={() => setDraft(undefined)}
									size="sm"
									variant="ghost"
								>
									{t("Clear")}
								</Button>
								<Button
									onClick={() => {
										setDateRange(draft);
										setOpen(false);
									}}
									size="sm"
								>
									{t("Apply")}
								</Button>
							</div>
						</div>
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}

/** The toolbar swaps to this bar once rows are selected: bulk actions instead of filters. */
function SelectionToolbar({
	enabledPdfTemplates,
	exportUrl,
	filters,
	onClear,
	onDelete,
	selectedCount,
	selectedIds,
}: {
	enabledPdfTemplates: { enabled: boolean; id: string; name: string }[];
	exportUrl: string;
	filters: {
		from?: string;
		search?: string;
		status: StatusFilter;
		to?: string;
	};
	onClear: () => void;
	onDelete: () => void;
	selectedCount: number;
	selectedIds: string[];
}) {
	return (
		<div className="flex flex-wrap items-center gap-3">
			<Checkbox checked indeterminate onCheckedChange={onClear} />
			<span className="font-medium text-sm">
				{t("{selectedCount} selected", { selectedCount })}
			</span>
			<div className="ml-auto flex flex-wrap items-center gap-2">
				<Button render={<a href={exportUrl} />} size="sm" variant="outline">
					<DownloadIcon /> {t("Export {selectedCount}", { selectedCount })}
				</Button>
				<BulkDownloadMenu
					filters={filters}
					selectedIds={selectedIds}
					templates={enabledPdfTemplates}
				/>
				<Button onClick={onDelete} size="sm" variant="destructive">
					<Trash2Icon /> {t("Delete {selectedCount}", { selectedCount })}
				</Button>
				<Button
					aria-label={t("Clear selection")}
					onClick={onClear}
					size="icon-sm"
					variant="ghost"
				>
					<XIcon />
				</Button>
			</div>
		</div>
	);
}

/** The normal (no selection) toolbar: search, status, date range, columns, export, PDF. */
function SubmissionsFilters({
	bulkDownloadFilters,
	columnOrderItems,
	dateRange,
	dateRangeLabel,
	enabledPdfTemplates,
	exportUrl,
	onToggleColumnVisibility,
	persistColumnOrder,
	resetColumnOrder,
	search,
	selectedIds,
	setDateRange,
	setSearch,
	setStatus,
	status,
}: {
	bulkDownloadFilters: {
		from?: string;
		search?: string;
		status: StatusFilter;
		to?: string;
	};
	columnOrderItems: ColumnOrderItem[];
	dateRange: SubmissionDateRange | undefined;
	dateRangeLabel: string;
	enabledPdfTemplates: { enabled: boolean; id: string; name: string }[];
	exportUrl: string;
	onToggleColumnVisibility: (id: string, visible: boolean) => void;
	persistColumnOrder: (order: string[]) => void;
	resetColumnOrder: () => void;
	search: string;
	selectedIds: string[];
	setDateRange: (range: SubmissionDateRange | undefined) => void;
	setSearch: (value: string) => void;
	setStatus: (value: StatusFilter) => void;
	status: StatusFilter;
}) {
	return (
		<div className="flex flex-wrap items-center gap-2">
			<div className="relative max-w-sm flex-1">
				<SearchIcon className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
				<Input
					className="pl-8"
					onChange={(event) => setSearch(event.target.value)}
					placeholder={t("Search submissions…")}
					value={search}
				/>
			</div>

			<Tabs
				onValueChange={(value) => setStatus(value as StatusFilter)}
				value={status}
			>
				<TabsList>
					<TabsTrigger value="all">{t("All")}</TabsTrigger>
					<TabsTrigger value="completed">{t("Completed")}</TabsTrigger>
					<TabsTrigger value="partial">{t("Partial")}</TabsTrigger>
				</TabsList>
			</Tabs>

			<DateRangeControl
				dateRange={dateRange}
				dateRangeLabel={dateRangeLabel}
				setDateRange={setDateRange}
			/>

			<Popover>
				<PopoverTrigger render={<Button size="sm" variant="outline" />}>
					<SlidersHorizontalIcon /> {t("Columns")}
				</PopoverTrigger>
				<PopoverContent align="end" className="w-auto">
					<ColumnOrderMenu
						items={columnOrderItems}
						onReorder={persistColumnOrder}
						onReset={resetColumnOrder}
						onToggleVisibility={onToggleColumnVisibility}
					/>
				</PopoverContent>
			</Popover>

			<Button render={<a href={exportUrl} />} size="sm" variant="outline">
				<DownloadIcon /> {t("Export CSV")}
			</Button>

			<BulkDownloadMenu
				filters={bulkDownloadFilters}
				selectedIds={selectedIds}
				templates={enabledPdfTemplates}
			/>
		</div>
	);
}

/** Empty-state illustration inside the table body: first-run vs. filtered-to-nothing. */
function SubmissionsEmptyState({
	colSpan,
	hasFilters,
	onClearFilters,
}: {
	colSpan: number;
	hasFilters: boolean;
	onClearFilters: () => void;
}) {
	return (
		<TableRow>
			<TableCell className="p-0" colSpan={colSpan}>
				<div className="flex flex-col items-center gap-3 py-16 text-center">
					<span className="flex size-12 items-center justify-center rounded-full bg-primary-soft">
						<InboxIcon className="size-5 text-primary-soft-foreground" />
					</span>
					<div className="space-y-1">
						<p className="font-medium text-sm">
							{hasFilters
								? t("No matching submissions")
								: t("No submissions yet")}
						</p>
						<p className="text-muted-foreground text-sm">
							{hasFilters
								? t("Try a different search or clear your filters.")
								: t("New submissions will show up here in real time.")}
						</p>
					</div>
					{hasFilters ? (
						<Button onClick={onClearFilters} size="sm" variant="outline">
							{t("Clear filters")}
						</Button>
					) : null}
				</div>
			</TableCell>
		</TableRow>
	);
}

/** Skeleton rows shown while the first page of submissions is loading. */
function SubmissionsLoadingTable({
	columns,
}: {
	columns: ColumnDef<SubmissionDto>[];
}) {
	const skeletonRows = [0, 1, 2, 3, 4, 5, 6, 7, 8];
	return (
		<div className="overflow-hidden rounded-xl border border-border">
			<Table>
				<TableHeader className="bg-background">
					<TableRow>
						{columns.map((column) => (
							<TableCell className="h-10" key={column.id}>
								<Skeleton className="h-4 w-20" />
							</TableCell>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{skeletonRows.map((rowIndex) => (
						<TableRow key={rowIndex}>
							{columns.map((column) => (
								<TableCell key={column.id}>
									<Skeleton className="h-4 w-24" />
								</TableCell>
							))}
						</TableRow>
					))}
				</TableBody>
			</Table>
		</div>
	);
}

/** The submissions table itself: draggable/sortable headers, rows, and the empty state. */
function SubmissionsTable({
	columns,
	handleHeaderDragEnd,
	hasFilters,
	headerDragSensors,
	isLoading,
	onClearFilters,
	onRowClick,
	table,
}: {
	columns: ColumnDef<SubmissionDto>[];
	handleHeaderDragEnd: (event: DragEndEvent) => void;
	hasFilters: boolean;
	headerDragSensors: ReturnType<typeof useSensors>;
	isLoading: boolean;
	onClearFilters: () => void;
	onRowClick: (id: string) => void;
	table: ReactTableInstance<SubmissionDto>;
}) {
	if (isLoading) {
		return <SubmissionsLoadingTable columns={columns} />;
	}
	return (
		<div className="max-h-[70vh] overflow-auto rounded-xl border border-border">
			{/* DndContext adds hidden live-region <div>s, so it must wrap the table, not sit inside it. */}
			<DndContext
				collisionDetection={closestCenter}
				onDragEnd={handleHeaderDragEnd}
				sensors={headerDragSensors}
			>
				{/* Fixed layout: every column keeps its own width, long answers are cut off with "…" instead of pushing into the next column. */}
				<Table
					className="table-fixed"
					style={{ minWidth: "100%", width: table.getTotalSize() }}
				>
					<TableHeader className="sticky top-0 z-10 bg-background shadow-[0_1px_0_0_var(--border)]">
						{table.getHeaderGroups().map((headerGroup) => (
							<SortableContext
								items={headerGroup.headers.map((h) => h.column.id)}
								key={headerGroup.id}
								strategy={horizontalListSortingStrategy}
							>
								<TableRow>
									{headerGroup.headers.map((header) => (
										<SortableTableHead
											draggable={header.column.id !== SELECT_COLUMN_ID}
											header={header}
											key={header.id}
											label={
												typeof header.column.columnDef.header === "string"
													? header.column.columnDef.header
													: "column"
											}
										>
											{header.isPlaceholder ? null : (
												<SortableHeader column={header.column}>
													{flexRender(
														header.column.columnDef.header,
														header.getContext()
													)}
												</SortableHeader>
											)}
										</SortableTableHead>
									))}
								</TableRow>
							</SortableContext>
						))}
					</TableHeader>
					<TableBody>
						{table.getRowModel().rows.length === 0 ? (
							<SubmissionsEmptyState
								colSpan={columns.length}
								hasFilters={hasFilters}
								onClearFilters={onClearFilters}
							/>
						) : (
							table.getRowModel().rows.map((row) => (
								<TableRow
									className={cn(
										"cursor-pointer",
										row.getIsSelected() &&
											"bg-primary-soft/40 hover:bg-primary-soft/50"
									)}
									key={row.id}
									onClick={() => onRowClick(row.original.id)}
								>
									{row.getVisibleCells().map((cell) => (
										<TableCell
											className="overflow-hidden text-ellipsis"
											key={cell.id}
											onClick={(event) => {
												if (cell.column.id === SELECT_COLUMN_ID) {
													event.stopPropagation();
												}
											}}
										>
											{flexRender(
												cell.column.columnDef.cell,
												cell.getContext()
											)}
										</TableCell>
									))}
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</DndContext>
		</div>
	);
}

/** Submission count + rows-per-page + prev/next, below the table. */
function SubmissionsPagination({
	page,
	pageCount,
	perPage,
	setPage,
	setPerPage,
	total,
}: {
	page: number;
	pageCount: number;
	perPage: number;
	setPage: (updater: (previous: number) => number) => void;
	setPerPage: (value: number) => void;
	total: number;
}) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-sm">
			<span>
				{t("{total, plural, one {# submission} other {# submissions}}", {
					total,
				})}
			</span>
			<div className="flex items-center gap-3">
				<Select
					items={PAGE_SIZES.map((size) => ({
						label: t("{size} / page", { size }),
						value: String(size),
					}))}
					onValueChange={(value) => setPerPage(Number(value))}
					value={String(perPage)}
				>
					<SelectTrigger className="w-28">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{PAGE_SIZES.map((size) => (
							<SelectItem key={size} value={String(size)}>
								{t("{size} / page", { size })}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Button
					disabled={page <= 1}
					onClick={() => setPage((p) => Math.max(1, p - 1))}
					size="sm"
					variant="outline"
				>
					{t("Previous")}
				</Button>
				<span>{t("Page {page} of {pageCount}", { page, pageCount })}</span>
				<Button
					disabled={page >= pageCount}
					onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
					size="sm"
					variant="outline"
				>
					{t("Next")}
				</Button>
			</div>
		</div>
	);
}

function RouteComponent() {
	const { formId } = Route.useParams();
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	const [search, setSearch] = useState("");
	const [status, setStatus] = useState<StatusFilter>("all");
	const [dateRange, setDateRange] = useState<SubmissionDateRange | undefined>();
	const [page, setPage] = useState(1);
	const [perPage, setPerPage] = useState<number>(25);
	// Single-column server-side sort; defaults to newest first, same as before.
	const [sorting, setSorting] = useState<SortingState>([
		{ desc: true, id: "createdAt" },
	]);
	const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({});
	const [activeSubmissionId, setActiveSubmissionId] = useState<string | null>(
		null
	);
	const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
	const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
	const [columnOrder, setColumnOrderState] = useState<string[]>([]);
	const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({});

	useEffect(() => {
		try {
			const saved = window.localStorage.getItem(columnWidthStorageKey(formId));
			setColumnSizing(saved ? JSON.parse(saved) : {});
		} catch {
			setColumnSizing({});
		}
	}, [formId]);

	useEffect(() => {
		try {
			const saved = window.localStorage.getItem(columnStorageKey(formId));
			setColumnVisibility(saved ? JSON.parse(saved) : {});
		} catch {
			setColumnVisibility({});
		}
	}, [formId]);

	const activeSort = sorting[0] ?? { desc: true, id: "createdAt" };
	const fromIso = dateRange?.from ? dateRange.from.toISOString() : undefined;
	const toIso = dateRange?.to
		? new Date(
				dateRange.to.getFullYear(),
				dateRange.to.getMonth(),
				dateRange.to.getDate(),
				23,
				59,
				59
			).toISOString()
		: undefined;

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset paging whenever a filter changes
	useEffect(() => {
		setPage(1);
		setRowSelection({});
	}, [
		search,
		status,
		activeSort.id,
		activeSort.desc,
		dateRange,
		perPage,
		formId,
	]);

	const formQuery = useQuery(trpc.form.get.queryOptions({ id: formId }));
	const pdfTemplatesQuery = useQuery(trpc.pdf.list.queryOptions({ formId }));
	const enabledPdfTemplates = (pdfTemplatesQuery.data ?? []).filter(
		(template) => template.enabled
	);
	const submissionsQuery = useQuery(
		trpc.submission.list.queryOptions({
			formId,
			from: fromIso,
			page,
			perPage,
			search: search || undefined,
			sortBy: activeSort.id,
			sortDir: activeSort.desc ? "desc" : "asc",
			status,
			to: toIso,
		})
	);

	const fields: FormField[] = useMemo(() => {
		if (!formQuery.data) {
			return [];
		}
		return answerFields(
			formQuery.data.properties as FormField[],
			formQuery.data.removedProperties as FormField[]
		);
	}, [formQuery.data]);

	const columns = useSubmissionColumns(fields);
	const items = submissionsQuery.data?.items ?? [];

	// Load the saved column order once fields are known, reconciling it
	// against the form's current fields (new ones appended, removed ones dropped).
	useEffect(() => {
		try {
			const saved = window.localStorage.getItem(columnOrderStorageKey(formId));
			const parsed: string[] = saved ? JSON.parse(saved) : [];
			setColumnOrderState(reconcileColumnOrder(parsed, fields));
		} catch {
			setColumnOrderState(defaultColumnOrder(fields));
		}
	}, [formId, fields]);

	const persistColumnOrder = (next: string[]) => {
		setColumnOrderState(next);
		window.localStorage.setItem(
			columnOrderStorageKey(formId),
			JSON.stringify(next)
		);
	};
	const resetColumnOrder = () => {
		window.localStorage.removeItem(columnOrderStorageKey(formId));
		setColumnOrderState(defaultColumnOrder(fields));
	};

	// Dragging a table header reorders columns directly, as an alternative to
	// the Columns popover.
	const headerDragSensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
		useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
	);
	const handleHeaderDragEnd = (event: DragEndEvent) => {
		const { active, over } = event;
		if (!over || active.id === over.id) {
			return;
		}
		const full = [SELECT_COLUMN_ID, ...columnOrder];
		const from = full.indexOf(String(active.id));
		const to = full.indexOf(String(over.id));
		if (from === -1 || to === -1) {
			return;
		}
		persistColumnOrder(
			arrayMove(full, from, to).filter((id) => id !== SELECT_COLUMN_ID)
		);
	};

	const table = useReactTable({
		columnResizeMode: "onChange",
		columns,
		data: items,
		defaultColumn: {
			maxSize: COLUMN_SIZE.max,
			minSize: COLUMN_SIZE.min,
			size: COLUMN_SIZE.default,
		},
		// Sorting is done server-side (submission.list's sortBy/sortDir) across
		// every page, not just the rows currently loaded — so the table must
		// not re-sort them itself.
		enableMultiSort: false,
		enableSortingRemoval: false,
		getCoreRowModel: getCoreRowModel(),
		getRowId: (row) => row.id,
		manualSorting: true,
		onColumnOrderChange: (updater) => {
			const previous = [SELECT_COLUMN_ID, ...columnOrder];
			const next = typeof updater === "function" ? updater(previous) : updater;
			persistColumnOrder(next.filter((id) => id !== SELECT_COLUMN_ID));
		},
		onColumnSizingChange: (updater) => {
			setColumnSizing((previous) => {
				const next =
					typeof updater === "function" ? updater(previous) : updater;
				try {
					window.localStorage.setItem(
						columnWidthStorageKey(formId),
						JSON.stringify(next)
					);
				} catch {
					// Widths are a convenience; not saving them is fine.
				}
				return next;
			});
		},
		onColumnVisibilityChange: (updater) => {
			setColumnVisibility((previous) => {
				const next =
					typeof updater === "function" ? updater(previous) : updater;
				window.localStorage.setItem(
					columnStorageKey(formId),
					JSON.stringify(next)
				);
				return next;
			});
		},
		onRowSelectionChange: setRowSelection,
		onSortingChange: setSorting,
		// The checkbox column always stays first — it's not shown in the reorder UI.
		state: {
			columnOrder: [SELECT_COLUMN_ID, ...columnOrder],
			columnSizing,
			columnVisibility,
			rowSelection,
			sorting,
		},
	});

	/** Hideable, orderable columns for the Columns popover, in the saved order. */
	const columnOrderItems: ColumnOrderItem[] = columnOrder
		.map((id) => table.getColumn(id))
		.filter((column): column is NonNullable<typeof column> => Boolean(column))
		.filter((column) => column.getCanHide())
		.map((column) => ({
			id: column.id,
			label:
				typeof column.columnDef.header === "string"
					? column.columnDef.header
					: column.id,
			visible: column.getIsVisible(),
		}));

	const invalidateSubmissions = () =>
		queryClient.invalidateQueries({
			queryKey: trpc.submission.list.queryKey(),
		});

	const bulkDelete = useMutation(
		trpc.submission.delete.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async (data) => {
				await invalidateSubmissions();
				toast.success(
					t(
						"Deleted {deleted, plural, one {# submission} other {# submissions}}",
						{ deleted: data.deleted }
					)
				);
				setRowSelection({});
				setBulkDeleteOpen(false);
			},
		})
	);

	const selectedIds = Object.keys(rowSelection).filter(
		(id) => rowSelection[id]
	);
	const activeSubmission =
		items.find((item) => item.id === activeSubmissionId) ?? null;
	const total = submissionsQuery.data?.total ?? 0;
	const pageCount = Math.max(1, Math.ceil(total / perPage));

	// The submission modal's Prev/Next walk the table's overall order
	// (across pages), respecting the current filters/search/sort — not just
	// the rows currently loaded on screen.
	const {
		goNext: goToNextSubmission,
		goPrev: goToPrevSubmission,
		hasNext: hasNextSubmission,
		hasPrev: hasPrevSubmission,
		positionLabel,
	} = useSubmissionNavigation({
		activeSubmissionId,
		items,
		page,
		pageCount,
		perPage,
		setActiveSubmissionId,
		setPage,
		total,
	});

	// The export always matches what's currently on screen: same status,
	// search, date range and sort, and either the selected rows or every
	// matching row, limited to the currently visible columns.
	const exportUrl = (() => {
		const base = apiBase();
		const params = new URLSearchParams();
		if (status !== "all") {
			params.set("status", status);
		}
		if (search) {
			params.set("search", search);
		}
		if (fromIso) {
			params.set("from", fromIso);
		}
		if (toIso) {
			params.set("to", toIso);
		}
		params.set("sortBy", activeSort.id);
		params.set("sortDir", activeSort.desc ? "desc" : "asc");
		if (selectedIds.length > 0) {
			params.set("ids", selectedIds.join(","));
		}
		// getVisibleLeafColumns (not getAllColumns) respects the saved column
		// order, so the export's column order matches what's on screen.
		const visibleFieldColumns = table
			.getVisibleLeafColumns()
			.filter((column) => column.getCanHide())
			.map((column) => column.id);
		if (visibleFieldColumns.length > 0) {
			params.set("columns", visibleFieldColumns.join(","));
		}
		return `${base}/api/forms/${formId}/export.csv${params.size ? `?${params}` : ""}`;
	})();

	const dateRangeLabel = (() => {
		if (!dateRange?.from) {
			return t("Date range");
		}
		if (!dateRange.to || dateRange.to.getTime() === dateRange.from.getTime()) {
			return formatDate(dateRange.from);
		}
		return `${formatDate(dateRange.from)} – ${formatDate(dateRange.to)}`;
	})();

	const hasFilters = Boolean(search || status !== "all" || dateRange?.from);

	const clearFilters = () => {
		setSearch("");
		setStatus("all");
		setDateRange(undefined);
	};
	const bulkDownloadFilters = {
		from: fromIso,
		search: search || undefined,
		status,
		to: toIso,
	};

	return (
		<div className="space-y-4">
			{selectedIds.length > 0 ? (
				<SelectionToolbar
					enabledPdfTemplates={enabledPdfTemplates}
					exportUrl={exportUrl}
					filters={bulkDownloadFilters}
					onClear={() => setRowSelection({})}
					onDelete={() => setBulkDeleteOpen(true)}
					selectedCount={selectedIds.length}
					selectedIds={selectedIds}
				/>
			) : (
				<SubmissionsFilters
					bulkDownloadFilters={bulkDownloadFilters}
					columnOrderItems={columnOrderItems}
					dateRange={dateRange}
					dateRangeLabel={dateRangeLabel}
					enabledPdfTemplates={enabledPdfTemplates}
					exportUrl={exportUrl}
					onToggleColumnVisibility={(id, visible) =>
						table.getColumn(id)?.toggleVisibility(visible)
					}
					persistColumnOrder={persistColumnOrder}
					resetColumnOrder={resetColumnOrder}
					search={search}
					selectedIds={selectedIds}
					setDateRange={setDateRange}
					setSearch={setSearch}
					setStatus={setStatus}
					status={status}
				/>
			)}

			<div className="hidden sm:block">
				<SubmissionsTable
					columns={columns}
					handleHeaderDragEnd={handleHeaderDragEnd}
					hasFilters={hasFilters}
					headerDragSensors={headerDragSensors}
					isLoading={submissionsQuery.isLoading}
					onClearFilters={clearFilters}
					onRowClick={setActiveSubmissionId}
					table={table}
				/>
			</div>
			<div className="sm:hidden">
				{/* biome-ignore lint/suspicious/noUnnecessaryConditions: isLoading is a runtime query-status flag */}
				{submissionsQuery.isLoading ? (
					<div className="space-y-3">
						{[0, 1, 2, 3].map((i) => (
							<Skeleton className="h-24 w-full rounded-xl" key={i} />
						))}
					</div>
				) : (
					<SubmissionCardList
						fields={fields}
						hasFilters={hasFilters}
						items={items}
						onClearFilters={clearFilters}
						onSelect={setActiveSubmissionId}
					/>
				)}
			</div>

			<SubmissionsPagination
				page={page}
				pageCount={pageCount}
				perPage={perPage}
				setPage={setPage}
				setPerPage={setPerPage}
				total={total}
			/>

			{formQuery.data ? (
				<SubmissionModal
					fieldOrder={columnOrder}
					form={formQuery.data}
					hasNext={hasNextSubmission}
					hasPrev={hasPrevSubmission}
					onClose={() => setActiveSubmissionId(null)}
					onNext={goToNextSubmission}
					onPrev={goToPrevSubmission}
					positionLabel={positionLabel}
					submission={activeSubmission}
				/>
			) : null}

			<ConfirmDialog
				description={t(
					"This permanently removes the selected submissions. This can't be undone."
				)}
				loading={bulkDelete.isPending}
				onConfirm={() => bulkDelete.mutate({ formId, ids: selectedIds })}
				onOpenChange={setBulkDeleteOpen}
				open={bulkDeleteOpen}
				title={t(
					"Delete {count, plural, one {# submission} other {# submissions}}?",
					{ count: selectedIds.length }
				)}
			/>
		</div>
	);
}
