import type { FormField } from "@StryveForms/forms/types";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@StryveForms/ui/components/alert";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@StryveForms/ui/components/select";
import { Switch } from "@StryveForms/ui/components/switch";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ExternalLinkIcon, SearchIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { formatTrpcError } from "@/lib/format-trpc-error";
import { useTRPC } from "@/utils/trpc";

import {
	AttachPdfField,
	type IntegrationData,
	type PdfTemplateOption,
} from "./field-groups";

const SEARCH_DEBOUNCE_MS = 400;
const NOT_MAPPED = "none";
const FIXED_TEXT = "text";

/** Kept in sync with SYSTEM_SOURCES in packages/api/src/services/microsoft/values.ts. */
const SYSTEM_SOURCES = [
	{ key: "submission_id", label: "Submission ID" },
	{ key: "submitted_at", label: "Submitted at" },
	{ key: "form_title", label: "Form title" },
	{ key: "edit_link", label: "Edit submission link" },
] as const;

const TYPE_LABELS: Record<string, string> = {
	boolean: "Yes/No",
	choice: "Choice",
	currency: "Currency",
	dateTime: "Date",
	hyperlink: "Link",
	lookup: "Lookup",
	note: "Multiple lines",
	number: "Number",
	person: "Person",
	text: "Text",
};

type Source =
	| { id: string; kind: "field" }
	| { key: string; kind: "system" }
	| { kind: "text"; value: string };

interface Mapping {
	column: string;
	source: Source;
}

interface Column {
	displayName: string;
	lookup?: { columnName: string; listId: string };
	multiple?: boolean;
	name: string;
	required: boolean;
	type: string;
}

const str = (data: IntegrationData, key: string) =>
	typeof data[key] === "string" ? (data[key] as string) : "";

function mappingsOf(data: IntegrationData): Mapping[] {
	return Array.isArray(data.mappings) ? (data.mappings as Mapping[]) : [];
}

function sourceToValue(source: Source | undefined): string {
	if (!source) {
		return NOT_MAPPED;
	}
	if (source.kind === "field") {
		return `field:${source.id}`;
	}
	if (source.kind === "system") {
		return `system:${source.key}`;
	}
	return FIXED_TEXT;
}

function valueToSource(value: string, previous?: Source): Source | null {
	if (value === NOT_MAPPED) {
		return null;
	}
	if (value === FIXED_TEXT) {
		return {
			kind: "text",
			value: previous?.kind === "text" ? previous.value : "",
		};
	}
	const [kind, ...rest] = value.split(":");
	const id = rest.join(":");
	return kind === "field" ? { id, kind: "field" } : { key: id, kind: "system" };
}

/** A short note on how a column type is filled, where it isn't obvious. */
function columnHint(column: Column): string | null {
	switch (column.type) {
		case "lookup":
			return `Matched against "${column.lookup?.columnName ?? "Title"}" in the linked list (or an item ID).`;
		case "person":
			return "Needs an email address of someone in your organisation.";
		case "hyperlink":
			return "A URL. File links expire after 7 days: prefer attachments.";
		case "choice":
			return column.multiple
				? "Each selected option is added."
				: "Must match one of the column's choices.";
		default:
			return null;
	}
}

/** Step 1: find the SharePoint site by name, or by pasting its URL. */
function SitePicker({
	onPick,
	workspaceId,
}: {
	onPick: (site: { id: string; name: string; webUrl: string }) => void;
	workspaceId: string;
}) {
	const trpc = useTRPC();
	const [query, setQuery] = useState("");
	const [debounced, setDebounced] = useState("");
	useEffect(() => {
		const timer = setTimeout(() => setDebounced(query), SEARCH_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [query]);
	const sites = useQuery({
		...trpc.microsoft.sites.queryOptions({ query: debounced, workspaceId }),
		retry: false,
	});
	return (
		<div className="space-y-2">
			<div className="relative">
				<SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
				<Input
					aria-label="Search SharePoint sites"
					className="pl-8"
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Search sites, or paste a SharePoint URL"
					value={query}
				/>
			</div>
			{sites.error ? (
				<p className="text-destructive text-sm">
					{formatTrpcError(sites.error)}
				</p>
			) : null}
			<div className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border">
				{sites.isFetching && !sites.data ? (
					<p className="p-3 text-muted-foreground text-sm">Searching…</p>
				) : null}
				{sites.data?.length === 0 ? (
					<p className="p-3 text-muted-foreground text-sm">No sites found.</p>
				) : null}
				{(sites.data ?? []).map((site) => (
					<button
						className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-muted"
						key={site.id}
						onClick={() => onPick(site)}
						type="button"
					>
						<span className="font-medium text-sm">{site.name}</span>
						<span className="truncate text-muted-foreground text-xs">
							{site.webUrl}
						</span>
					</button>
				))}
			</div>
		</div>
	);
}

function SourceSelect({
	fields,
	onChange,
	source,
}: {
	fields: FormField[];
	onChange: (source: Source | null) => void;
	source: Source | undefined;
}) {
	const items = [
		{ label: "Not mapped", value: NOT_MAPPED },
		...fields.map((f) => ({ label: f.name, value: `field:${f.id}` })),
		...SYSTEM_SOURCES.map((s) => ({
			label: s.label,
			value: `system:${s.key}`,
		})),
		{ label: "Fixed text…", value: FIXED_TEXT },
	];
	return (
		<Select
			items={items}
			onValueChange={(next) => onChange(valueToSource(String(next), source))}
			value={sourceToValue(source)}
		>
			<SelectTrigger className="w-full">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				<SelectItem value={NOT_MAPPED}>Not mapped</SelectItem>
				<SelectGroup>
					<SelectLabel>Form fields</SelectLabel>
					{fields.map((f) => (
						<SelectItem key={f.id} value={`field:${f.id}`}>
							{f.name}
						</SelectItem>
					))}
				</SelectGroup>
				<SelectGroup>
					<SelectLabel>Submission</SelectLabel>
					{SYSTEM_SOURCES.map((s) => (
						<SelectItem key={s.key} value={`system:${s.key}`}>
							{s.label}
						</SelectItem>
					))}
				</SelectGroup>
				<SelectItem value={FIXED_TEXT}>Fixed text…</SelectItem>
			</SelectContent>
		</Select>
	);
}

/** Step 3: one row per writable column, each filled from a form field (or fixed text). */
function ColumnMapping({
	columns,
	fields,
	mappings,
	onChange,
}: {
	columns: Column[];
	fields: FormField[];
	mappings: Mapping[];
	onChange: (mappings: Mapping[]) => void;
}) {
	const byColumn = new Map(mappings.map((m) => [m.column, m.source]));
	const setSource = (column: string, source: Source | null) => {
		const rest = mappings.filter((m) => m.column !== column);
		onChange(source ? [...rest, { column, source }] : rest);
	};
	const missingRequired = columns.filter(
		(c) => c.required && !byColumn.has(c.name)
	);
	return (
		<div className="space-y-2">
			<div className="divide-y divide-border rounded-lg border border-border">
				{columns.map((column) => {
					const source = byColumn.get(column.name);
					const hint = columnHint(column);
					return (
						<div
							className="grid gap-2 px-3 py-2.5 sm:grid-cols-[1fr_1.2fr] sm:items-start"
							key={column.name}
						>
							<div className="min-w-0 space-y-0.5">
								<p className="flex items-center gap-1.5 font-medium text-sm">
									<span className="truncate">{column.displayName}</span>
									{column.required ? (
										<span className="text-destructive">*</span>
									) : null}
									<Badge variant="neutral">
										{TYPE_LABELS[column.type] ?? column.type}
									</Badge>
								</p>
								{hint ? (
									<p className="text-muted-foreground text-xs">{hint}</p>
								) : null}
							</div>
							<div className="space-y-1.5">
								<SourceSelect
									fields={fields}
									onChange={(next) => setSource(column.name, next)}
									source={source}
								/>
								{source?.kind === "text" ? (
									<Input
										aria-label={`Fixed text for ${column.displayName}`}
										onChange={(event) =>
											setSource(column.name, {
												kind: "text",
												value: event.target.value,
											})
										}
										placeholder="Same value on every item"
										value={source.value}
									/>
								) : null}
							</div>
						</div>
					);
				})}
			</div>
			{missingRequired.length > 0 ? (
				<p className="text-warning text-xs">
					Required in SharePoint but not mapped:{" "}
					{missingRequired.map((c) => c.displayName).join(", ")}. Items will be
					rejected until these are filled.
				</p>
			) : null}
		</div>
	);
}

function NotConnected({ status }: { status: string | undefined }) {
	const lost = status === "needs_reconnect";
	return (
		<Alert variant={lost ? "destructive" : "default"}>
			<TriangleAlertIcon />
			<AlertTitle>
				{lost
					? "Microsoft 365 needs to be reconnected"
					: "Connect Microsoft 365 first"}
			</AlertTitle>
			<AlertDescription>
				<p>
					{lost
						? "Deliveries to SharePoint are paused until a workspace admin reconnects it."
						: "A workspace admin registers your organisation's Entra app and signs in once. The settings page walks through it step by step."}
				</p>
				<Link
					className="mt-1 inline-flex items-center gap-1 text-primary hover:underline"
					search={{ tab: "microsoft" }}
					to="/dashboard/settings"
				>
					Open Microsoft 365 settings <ExternalLinkIcon className="size-3" />
				</Link>
			</AlertDescription>
		</Alert>
	);
}

interface SectionProps {
	data: IntegrationData;
	setData: (data: IntegrationData) => void;
	workspaceId: string;
}

function SiteSection({
	changing,
	data,
	setChanging,
	setData,
	workspaceId,
}: SectionProps & { changing: boolean; setChanging: (v: boolean) => void }) {
	const siteId = str(data, "site_id");
	return (
		<div className="space-y-2">
			<Label>SharePoint site</Label>
			{siteId && !changing ? (
				<div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
					<div className="min-w-0">
						<p className="font-medium text-sm">{str(data, "site_name")}</p>
						<p className="truncate text-muted-foreground text-xs">
							{str(data, "site_url")}
						</p>
					</div>
					<Button
						onClick={() => setChanging(true)}
						size="sm"
						type="button"
						variant="ghost"
					>
						Change
					</Button>
				</div>
			) : (
				<SitePicker
					onPick={(site) => {
						setChanging(false);
						setData({
							...data,
							list_id: "",
							list_name: "",
							mappings: [],
							site_id: site.id,
							site_name: site.name,
							site_url: site.webUrl,
						});
					}}
					workspaceId={workspaceId}
				/>
			)}
		</div>
	);
}

function ListSection({ data, setData, workspaceId }: SectionProps) {
	const trpc = useTRPC();
	const siteId = str(data, "site_id");
	const listId = str(data, "list_id");
	const lists = useQuery({
		...trpc.microsoft.lists.queryOptions({ siteId, workspaceId }),
		retry: false,
	});
	const options = lists.data ?? [];
	return (
		<div className="space-y-2">
			<Label>List</Label>
			<Select
				items={options.map((l) => ({ label: l.name, value: l.id }))}
				onValueChange={(next) => {
					const list = options.find((l) => l.id === next);
					setData({
						...data,
						list_id: String(next),
						list_name: list?.name ?? "",
						mappings: [],
					});
				}}
				value={listId || null}
			>
				<SelectTrigger className="w-full">
					<SelectValue
						placeholder={
							lists.isFetching && !lists.data ? "Loading lists…" : "Pick a list"
						}
					/>
				</SelectTrigger>
				<SelectContent>
					{options.map((list) => (
						<SelectItem key={list.id} value={list.id}>
							{list.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			{lists.error ? (
				<p className="text-destructive text-sm">
					{formatTrpcError(lists.error)}
				</p>
			) : null}
		</div>
	);
}

function ColumnsSection({
	data,
	fields,
	setData,
	workspaceId,
}: SectionProps & { fields: FormField[] }) {
	const trpc = useTRPC();
	const siteId = str(data, "site_id");
	const listId = str(data, "list_id");
	const columns = useQuery({
		...trpc.microsoft.columns.queryOptions({
			fields: fields.map((f) => ({ id: f.id, name: f.name })),
			listId,
			siteId,
			workspaceId,
		}),
		retry: false,
	});
	const suggested = columns.data?.suggested ?? [];

	// A newly picked list starts from the suggested mapping (same-name fields).
	const suggestedFor = useRef<string | null>(null);
	useEffect(() => {
		if (!columns.data || suggestedFor.current === listId) {
			return;
		}
		suggestedFor.current = listId;
		if (mappingsOf(data).length === 0 && columns.data.suggested.length > 0) {
			setData({ ...data, mappings: columns.data.suggested });
		}
	}, [columns.data, data, listId, setData]);

	return (
		<div className="space-y-2">
			<div className="flex items-center justify-between gap-2">
				<Label>Columns</Label>
				{suggested.length > 0 ? (
					<Button
						onClick={() => setData({ ...data, mappings: suggested })}
						size="sm"
						type="button"
						variant="ghost"
					>
						Match by name
					</Button>
				) : null}
			</div>
			{columns.data || columns.error ? null : (
				<p className="text-muted-foreground text-sm">Loading columns…</p>
			)}
			{columns.error ? (
				<p className="text-destructive text-sm">
					{formatTrpcError(columns.error)}
				</p>
			) : null}
			{columns.data ? (
				<ColumnMapping
					columns={columns.data.columns}
					fields={fields}
					mappings={mappingsOf(data)}
					onChange={(next) => setData({ ...data, mappings: next })}
				/>
			) : null}
		</div>
	);
}

function AttachmentsSection({
	data,
	pdfTemplates,
	setData,
}: {
	data: IntegrationData;
	pdfTemplates: PdfTemplateOption[];
	setData: (data: IntegrationData) => void;
}) {
	return (
		<div className="space-y-4 border-border border-t pt-4">
			<div className="flex items-start justify-between gap-3">
				<div className="space-y-0.5">
					<Label htmlFor="sharepoint-attach-files">Attach uploaded files</Label>
					<p className="text-muted-foreground text-xs">
						Files from upload and signature fields are added as attachments of
						the new item. Attachments must be enabled on the list.
					</p>
				</div>
				<Switch
					checked={data.attach_files !== false}
					id="sharepoint-attach-files"
					onCheckedChange={(checked) =>
						setData({ ...data, attach_files: checked })
					}
				/>
			</div>
			<AttachPdfField
				data={data}
				pdfTemplates={pdfTemplates}
				setData={setData}
			/>
		</div>
	);
}

/** The SharePoint list integration's setup: site → list → column mapping → attachments. */
export function SharePointFields({
	data,
	fields,
	pdfTemplates,
	setData,
	workspaceId,
}: SectionProps & {
	fields: FormField[];
	pdfTemplates: PdfTemplateOption[];
}) {
	const trpc = useTRPC();
	const connection = useQuery(trpc.microsoft.get.queryOptions({ workspaceId }));
	const [changingSite, setChangingSite] = useState(false);

	if (!(connection.data || connection.error)) {
		return null;
	}
	if (connection.data?.status !== "connected") {
		return <NotConnected status={connection.data?.status} />;
	}
	const hasSite = Boolean(str(data, "site_id")) && !changingSite;
	const hasList = hasSite && Boolean(str(data, "list_id"));
	const section = { data, setData, workspaceId };

	return (
		<div className="space-y-5">
			<SiteSection
				{...section}
				changing={changingSite}
				setChanging={setChangingSite}
			/>
			{hasSite ? <ListSection {...section} /> : null}
			{hasList ? <ColumnsSection {...section} fields={fields} /> : null}
			{hasList ? (
				<AttachmentsSection
					data={data}
					pdfTemplates={pdfTemplates}
					setData={setData}
				/>
			) : null}
		</div>
	);
}
