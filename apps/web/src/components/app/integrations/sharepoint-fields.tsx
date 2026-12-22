import { escapeHtml, mentionHtml } from "@StryveForms/forms/mentions";
import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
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
	type MentionItem,
	RichTextEditor,
} from "@StryveForms/ui/components/rich-text-editor";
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
import { cn } from "@StryveForms/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	ArrowLeftIcon,
	CheckIcon,
	ExternalLinkIcon,
	SearchIcon,
	TriangleAlertIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { formatTrpcError } from "@/lib/format-trpc-error";
import { useTRPC } from "@/utils/trpc";

import {
	AttachPdfField,
	type IntegrationData,
	type PdfTemplateOption,
} from "./field-groups";
import {
	type Column,
	fieldCheck,
	fieldKind,
	fixedValues,
	hasFixedValues,
	type MappingCheck,
	SYSTEM_SOURCES,
	suitsColumn,
	TYPE_LABELS,
} from "./sharepoint-mapping";

const SEARCH_DEBOUNCE_MS = 400;
const NOT_MAPPED = "none";
const FIXED = "fixed";
const TEMPLATE = "template";

type Source =
	| { id: string; kind: "field" }
	| { key: string; kind: "system" }
	| { kind: "text"; value: string }
	| { kind: "template"; value: string };

interface Mapping {
	column: string;
	source: Source;
}

const str = (data: IntegrationData, key: string) =>
	typeof data[key] === "string" ? (data[key] as string) : "";

function mappingsOf(data: IntegrationData): Mapping[] {
	return Array.isArray(data.mappings) ? (data.mappings as Mapping[]) : [];
}

function sourceToValue(column: Column, source: Source | undefined): string {
	if (!source) {
		return NOT_MAPPED;
	}
	if (source.kind === "field") {
		return `field:${source.id}`;
	}
	if (source.kind === "system") {
		return `system:${source.key}`;
	}
	// Older mappings saved fixed text for any column; it opens in the text editor.
	return source.kind === "text" && hasFixedValues(column) ? FIXED : TEMPLATE;
}

/** What a source becomes when switched to "text and fields": a picked field keeps its answer. */
function templateFrom(
	previous: Source | undefined,
	fields: FormField[]
): string {
	if (previous?.kind === "template") {
		return previous.value;
	}
	if (previous?.kind === "text") {
		return previous.value ? `<p>${escapeHtml(previous.value)}</p>` : "";
	}
	if (previous?.kind === "field") {
		const field = fields.find((f) => f.id === previous.id);
		return field ? `<p>${mentionHtml(field)} </p>` : "";
	}
	return "";
}

function valueToSource(
	value: string,
	column: Column,
	fields: FormField[],
	previous?: Source
): Source | null {
	if (value === NOT_MAPPED) {
		return null;
	}
	if (value === FIXED) {
		return {
			kind: "text",
			value:
				previous?.kind === "text"
					? previous.value
					: (fixedValues(column)[0] ?? ""),
		};
	}
	if (value === TEMPLATE) {
		return { kind: "template", value: templateFrom(previous, fields) };
	}
	const [kind, ...rest] = value.split(":");
	const id = rest.join(":");
	return kind === "field" ? { id, kind: "field" } : { key: id, kind: "system" };
}

/** A short note on how a column type is filled, where it isn't obvious. */
function columnHint(column: Column): string | null {
	switch (column.type) {
		case "lookup":
			return t('Looks up "{columnName}" in another list.', {
				columnName: column.lookup?.columnName ?? "Title",
			});
		case "person":
			return t("A person in your organisation, found by email address.");
		case "hyperlink":
			return t("A URL. File links expire after 7 days: prefer attachments.");
		case "choice": {
			const choices = column.choices ?? [];
			const prefix = column.multiple ? t("One or more of") : t("One of");
			const other = column.fillIn ? t(", or any other value") : "";
			return choices.length > 0
				? `${prefix}: ${choices.join(", ")}${other}.`
				: null;
		}
		case "dateTime":
			return column.dateOnly ? t("Date only.") : t("Date and time.");
		case "text":
			return t("Single line, up to 255 characters.");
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
					aria-label={t("Search SharePoint sites")}
					className="pl-8"
					onChange={(event) => setQuery(event.target.value)}
					placeholder={t("Search sites, or paste a SharePoint URL")}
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
					<p className="p-3 text-muted-foreground text-sm">{t("Searching…")}</p>
				) : null}
				{sites.data?.length === 0 ? (
					<p className="p-3 text-muted-foreground text-sm">
						{t("No sites found.")}
					</p>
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

function FieldItem({ field, value }: { field: FormField; value: string }) {
	return (
		<SelectItem value={value}>
			<span className="flex w-full min-w-0 items-center justify-between gap-3">
				<span className="truncate">{field.name}</span>
				<span className="shrink-0 text-muted-foreground text-xs">
					{fieldKind(field)}
				</span>
			</span>
		</SelectItem>
	);
}

/** Where a column's value comes from: fields that suit its type first, then the rest. */
function SourceSelect({
	column,
	fields,
	onChange,
	source,
}: {
	column: Column;
	fields: FormField[];
	onChange: (source: Source | null) => void;
	source: Source | undefined;
}) {
	const suited = fields.filter((f) => suitsColumn(column, f));
	const others = fields.filter((f) => !suitsColumn(column, f));
	const systemSuited = SYSTEM_SOURCES.filter((s) =>
		(s.suits as readonly string[]).includes(column.type)
	);
	const systemOthers = SYSTEM_SOURCES.filter((s) => !systemSuited.includes(s));
	const fixed = hasFixedValues(column);
	const items = [
		{ label: t("Not mapped"), value: NOT_MAPPED },
		...fields.map((f) => ({ label: f.name, value: `field:${f.id}` })),
		...SYSTEM_SOURCES.map((s) => ({
			label: s.label,
			value: `system:${s.key}`,
		})),
		{ label: t("Always the same choice"), value: FIXED },
		{ label: t("Text and fields"), value: TEMPLATE },
	];
	return (
		<Select
			items={items}
			onValueChange={(next) =>
				onChange(valueToSource(String(next), column, fields, source))
			}
			value={sourceToValue(column, source)}
		>
			<SelectTrigger
				aria-label={t("Source for {displayName}", {
					displayName: column.displayName,
				})}
				className="w-full"
			>
				<SelectValue />
			</SelectTrigger>
			<SelectContent className="min-w-80">
				<SelectItem value={NOT_MAPPED}>{t("Not mapped")}</SelectItem>
				{suited.length + systemSuited.length > 0 ? (
					<SelectGroup>
						<SelectLabel>
							{t("Best match for a {value} column", {
								value: TYPE_LABELS[column.type] ?? column.type,
							})}
						</SelectLabel>
						{suited.map((f) => (
							<FieldItem field={f} key={f.id} value={`field:${f.id}`} />
						))}
						{systemSuited.map((s) => (
							<SelectItem key={s.key} value={`system:${s.key}`}>
								<span className="flex w-full items-center justify-between gap-3">
									<span>{s.label}</span>
									<span className="text-muted-foreground text-xs">
										{t("Submission")}
									</span>
								</span>
							</SelectItem>
						))}
					</SelectGroup>
				) : null}
				{others.length > 0 ? (
					<SelectGroup>
						<SelectLabel>
							{suited.length > 0 ? t("Other form fields") : t("Form fields")}
						</SelectLabel>
						{others.map((f) => (
							<FieldItem field={f} key={f.id} value={`field:${f.id}`} />
						))}
					</SelectGroup>
				) : null}
				{systemOthers.length > 0 ? (
					<SelectGroup>
						<SelectLabel>{t("Submission details")}</SelectLabel>
						{systemOthers.map((s) => (
							<SelectItem key={s.key} value={`system:${s.key}`}>
								{s.label}
							</SelectItem>
						))}
					</SelectGroup>
				) : null}
				<SelectGroup>
					<SelectLabel>{t("Custom")}</SelectLabel>
					{fixed ? (
						<SelectItem value={FIXED}>
							{t("Always the same choice…")}
						</SelectItem>
					) : null}
					<SelectItem value={TEMPLATE}>{t("Text and fields…")}</SelectItem>
				</SelectGroup>
			</SelectContent>
		</Select>
	);
}

/** The editor under the source picker, for fixed values and text templates. */
function SourceEditor({
	column,
	mentions,
	onChange,
	source,
}: {
	column: Column;
	mentions: MentionItem[];
	onChange: (source: Source) => void;
	source: Source | undefined;
}) {
	const mode = source ? sourceToValue(column, source) : NOT_MAPPED;
	if (mode === FIXED && source?.kind === "text") {
		const options = fixedValues(column);
		return (
			<Select
				items={options.map((o) => ({ label: o, value: o }))}
				onValueChange={(next) =>
					onChange({ kind: "text", value: String(next ?? "") })
				}
				value={source.value || null}
			>
				<SelectTrigger
					aria-label={t("Value for {displayName}", {
						displayName: column.displayName,
					})}
					className="w-full"
				>
					<SelectValue placeholder={t("Pick a choice")} />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option} value={option}>
							{option}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		);
	}
	if (mode !== TEMPLATE || !source) {
		return null;
	}
	const value =
		source.kind === "template" ? source.value : templateFrom(source, []);
	const multiLine = column.type === "note";
	return (
		<div className="space-y-1">
			<RichTextEditor
				aria-label={t("Text for {displayName}", {
					displayName: column.displayName,
				})}
				mentions={mentions}
				minHeight={multiLine ? 72 : undefined}
				onChange={(html) => onChange({ kind: "template", value: html })}
				placeholder={t('Type text, or "@" to insert a field')}
				singleLine={!multiLine}
				toolbar="none"
				value={value}
			/>
			<p className="text-muted-foreground text-xs">
				{t(
					'Type "@" to insert a form field or submission detail, e.g. First Name, a space, then Last Name.'
				)}
			</p>
		</div>
	);
}

function CheckNote({ check }: { check: MappingCheck }) {
	const warn = check.tone === "warn";
	const Icon = warn ? TriangleAlertIcon : CheckIcon;
	return (
		<p
			className={cn(
				"flex items-start gap-1.5 text-xs",
				warn ? "text-warning" : "text-muted-foreground"
			)}
		>
			<Icon className="mt-0.5 size-3 shrink-0" />
			<span>{check.message}</span>
		</p>
	);
}

function ColumnRow({
	column,
	fields,
	mentions,
	onChange,
	showOptional,
	source,
}: {
	column: Column;
	fields: FormField[];
	mentions: MentionItem[];
	onChange: (source: Source | null) => void;
	/** Only worth saying when some of the list's columns are required. */
	showOptional: boolean;
	source: Source | undefined;
}) {
	const hint = columnHint(column);
	const field =
		source?.kind === "field"
			? fields.find((f) => f.id === source.id)
			: undefined;
	const check = field ? fieldCheck(column, field) : null;
	return (
		<div className="grid gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_1rem_minmax(0,1.25fr)] md:items-start">
			<div className="min-w-0 space-y-1">
				<p
					className="line-clamp-2 font-medium text-sm"
					title={column.displayName}
				>
					{column.displayName}
				</p>
				<div className="flex flex-wrap items-center gap-1.5">
					<Badge variant="neutral">
						{TYPE_LABELS[column.type] ?? column.type}
						{column.multiple ? ` ${t("(multiple)")}` : ""}
					</Badge>
					{column.required ? (
						<Badge variant="destructive">{t("Required")}</Badge>
					) : null}
					{!column.required && showOptional ? (
						<span className="text-muted-foreground text-xs">
							{t("Optional")}
						</span>
					) : null}
				</div>
				{hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
			</div>
			<ArrowLeftIcon className="mt-2.5 hidden size-4 text-muted-foreground md:block" />
			<div className="min-w-0 space-y-1.5">
				<SourceSelect
					column={column}
					fields={fields}
					onChange={onChange}
					source={source}
				/>
				<SourceEditor
					column={column}
					mentions={mentions}
					onChange={onChange}
					source={source}
				/>
				{check ? <CheckNote check={check} /> : null}
			</div>
		</div>
	);
}

/** Step 3: one row per writable column, each filled from a form field, a detail or text. */
function ColumnMapping({
	columns,
	fields,
	mappings,
	mentions,
	onChange,
}: {
	columns: Column[];
	fields: FormField[];
	mappings: Mapping[];
	mentions: MentionItem[];
	onChange: (mappings: Mapping[]) => void;
}) {
	const byColumn = new Map(mappings.map((m) => [m.column, m.source]));
	const setSource = (column: string, source: Source | null) => {
		const next = mappings.map((m) =>
			m.column === column && source ? { column, source } : m
		);
		if (!source) {
			onChange(mappings.filter((m) => m.column !== column));
		} else if (byColumn.has(column)) {
			onChange(next);
		} else {
			onChange([...mappings, { column, source }]);
		}
	};
	const required = columns.filter((c) => c.required);
	const optional = columns.filter((c) => !c.required);
	const missingRequired = required.filter((c) => !byColumn.has(c.name));
	const mapped = columns.filter((c) => byColumn.has(c.name)).length;
	const hasRequired = required.length > 0;
	const group = (title: string | null, items: Column[]) =>
		items.length > 0 ? (
			<div className="space-y-1.5">
				{title ? (
					<p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
						{title}
					</p>
				) : null}
				<div className="divide-y divide-border rounded-lg border border-border">
					{items.map((column) => (
						<ColumnRow
							column={column}
							fields={fields}
							key={column.name}
							mentions={mentions}
							onChange={(next) => setSource(column.name, next)}
							showOptional={hasRequired}
							source={byColumn.get(column.name)}
						/>
					))}
				</div>
			</div>
		) : null;
	return (
		<div className="space-y-4">
			<p className="text-muted-foreground text-xs">
				{t(
					"{mapped} of {count} columns filled. {value} Empty answers leave a column blank.",
					{
						mapped,
						count: columns.length,
						value: hasRequired
							? t("{count} required by SharePoint.", { count: required.length })
							: t("None are required by SharePoint: fill the ones you need."),
					}
				)}
			</p>
			{group(t("Required columns"), required)}
			{group(hasRequired ? t("Optional columns") : null, optional)}
			{missingRequired.length > 0 ? (
				<p className="text-warning text-xs">
					{t(
						"Required in SharePoint but not mapped: {value}. Items will be rejected until these are filled.",
						{ value: missingRequired.map((c) => c.displayName).join(", ") }
					)}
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
					? t("Microsoft 365 needs to be reconnected")
					: t("Connect Microsoft 365 first")}
			</AlertTitle>
			<AlertDescription>
				<p>
					{lost
						? t(
								"Deliveries to SharePoint are paused until a workspace admin reconnects it."
							)
						: t(
								"A workspace admin registers your organisation's Entra app and signs in once. The settings page walks through it step by step."
							)}
				</p>
				<Link
					className="mt-1 inline-flex items-center gap-1 text-primary hover:underline"
					search={{ tab: "microsoft" }}
					to="/dashboard/settings"
				>
					{t("Open Microsoft 365 settings")}{" "}
					<ExternalLinkIcon className="size-3" />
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
			<Label>{t("SharePoint site")}</Label>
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
						{t("Change")}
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
			<Label>{t("List")}</Label>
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
							lists.isFetching && !lists.data
								? t("Loading lists…")
								: t("Pick a list")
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
	mentions,
	setData,
	workspaceId,
}: SectionProps & { fields: FormField[]; mentions: MentionItem[] }) {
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
				<Label>{t("Columns")}</Label>
				{suggested.length > 0 ? (
					<Button
						onClick={() => setData({ ...data, mappings: suggested })}
						size="sm"
						type="button"
						variant="ghost"
					>
						{t("Match by name")}
					</Button>
				) : null}
			</div>
			{columns.data || columns.error ? null : (
				<p className="text-muted-foreground text-sm">{t("Loading columns…")}</p>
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
					mentions={mentions}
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
					<Label htmlFor="sharepoint-attach-files">
						{t("Attach uploaded files")}
					</Label>
					<p className="text-muted-foreground text-xs">
						{t(
							"Files from upload and signature fields are added as attachments of the new item. Attachments must be enabled on the list."
						)}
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
	mentions,
	pdfTemplates,
	setData,
	workspaceId,
}: SectionProps & {
	fields: FormField[];
	/** Fields, computed variables and submission details a text value can insert with "@". */
	mentions: MentionItem[];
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
			{hasList ? (
				<ColumnsSection {...section} fields={fields} mentions={mentions} />
			) : null}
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
