/**
 * Talking to SharePoint for one workspace: Microsoft Graph for finding
 * sites, lists and columns and for creating items, and SharePoint's own
 * REST API for the few things Graph can't do (attachments, link columns,
 * resolving a person by email).
 */
import type { Database } from "@StryveForms/db";

import type { Services } from "../../context";
import { GRAPH_SCOPE, microsoftAccessToken } from "./connection";
import type { SharePointColumn, SharePointColumnType } from "./values";

const GRAPH_URL = "https://graph.microsoft.com/v1.0";
const REQUEST_TIMEOUT_MS = 30_000;
const COLUMN_CACHE_MS = 5 * 60 * 1000;
const SITE_URL_PATH = /^\/(sites|teams)\/[^/]+/i;
const URL_START = /^https?:\/\//i;
const GUID = /^[0-9a-f-]{36}$/i;
const DIGITS_ONLY = /^\d+$/;

/** A SharePoint or Graph request that failed; `message` is Microsoft's own wording. */
export class SharePointError extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.name = "SharePointError";
		this.status = status;
	}
}

async function errorMessage(response: Response): Promise<string> {
	const text = await response.text().catch(() => "");
	try {
		const body = JSON.parse(text) as {
			error?: { message?: string | { value?: string } } | string;
			"odata.error"?: { message?: { value?: string } };
		};
		const err = body.error;
		if (typeof err === "object" && err) {
			const { message } = err;
			if (typeof message === "string") {
				return message;
			}
			if (message?.value) {
				return message.value;
			}
		}
		const odata = body["odata.error"]?.message?.value;
		if (odata) {
			return odata;
		}
	} catch {
		// not JSON
	}
	return text.slice(0, 300) || `HTTP ${response.status}`;
}

export interface SharePointClient {
	graph: <T>(path: string, init?: RequestInit) => Promise<T>;
	/** SharePoint REST, relative to a site's `/_api`. */
	rest: <T>(siteUrl: string, path: string, init?: RequestInit) => Promise<T>;
}

/** A client that signs every request with the workspace's Microsoft connection. */
export function sharePointClient(
	db: Database,
	services: Services,
	workspaceId: string
): SharePointClient {
	const send = async (url: string, scope: string, init: RequestInit = {}) => {
		const token = await microsoftAccessToken(db, services, workspaceId, scope);
		const response = await fetch(url, {
			...init,
			headers: {
				Accept: "application/json",
				Authorization: `Bearer ${token}`,
				...(typeof init.body === "string"
					? { "Content-Type": "application/json" }
					: {}),
				...init.headers,
			},
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (!response.ok) {
			throw new SharePointError(response.status, await errorMessage(response));
		}
		const text = await response.text();
		return text ? JSON.parse(text) : null;
	};
	return {
		graph: (path, init) => send(`${GRAPH_URL}${path}`, GRAPH_SCOPE, init),
		rest: (siteUrl, path, init) => {
			const { origin } = new URL(siteUrl);
			return send(`${siteUrl}/_api${path}`, `${origin}/.default`, {
				...init,
				headers: {
					Accept: "application/json;odata=nometadata",
					...init?.headers,
				},
			});
		},
	};
}

/* --------------------------------- Sites ---------------------------------- */

export interface SharePointSite {
	id: string;
	name: string;
	webUrl: string;
}

interface GraphSite {
	displayName?: string;
	id: string;
	name?: string;
	webUrl: string;
}

const toSite = (site: GraphSite): SharePointSite => ({
	id: site.id,
	name: site.displayName || site.name || site.webUrl,
	webUrl: site.webUrl,
});

/**
 * Sites matching a search, or the one site a pasted URL points to (any page
 * inside it works: the `/sites/<name>` part is kept).
 */
export async function findSites(
	client: SharePointClient,
	query: string
): Promise<SharePointSite[]> {
	const trimmed = query.trim();
	if (URL_START.test(trimmed)) {
		const url = new URL(trimmed);
		const sitePath = url.pathname.match(SITE_URL_PATH)?.[0] ?? "";
		const site = await client.graph<GraphSite>(
			`/sites/${url.hostname}:${sitePath || "/"}?$select=id,displayName,name,webUrl`
		);
		return [toSite(site)];
	}
	const search = encodeURIComponent(trimmed || "*");
	const result = await client.graph<{ value: GraphSite[] }>(
		`/sites?search=${search}&$select=id,displayName,name,webUrl&$top=25`
	);
	return result.value.map(toSite);
}

/* --------------------------------- Lists ---------------------------------- */

export interface SharePointList {
	id: string;
	name: string;
	webUrl: string;
}

/** The site's lists (not document libraries or hidden system lists). */
export async function listLists(
	client: SharePointClient,
	siteId: string
): Promise<SharePointList[]> {
	const result = await client.graph<{
		value: {
			displayName: string;
			id: string;
			list?: { hidden?: boolean; template?: string };
			webUrl: string;
		}[];
	}>(`/sites/${siteId}/lists?$select=id,displayName,webUrl,list&$top=200`);
	return result.value
		.filter(
			(list) =>
				!(
					list.list?.hidden ||
					(list.list?.template ?? "").toLowerCase().includes("library")
				)
		)
		.map((list) => ({
			id: list.id,
			name: list.displayName,
			webUrl: list.webUrl,
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
}

/* -------------------------------- Columns --------------------------------- */

interface GraphColumn {
	boolean?: object;
	choice?: {
		allowTextEntry?: boolean;
		choices?: string[];
		displayAs?: string;
	};
	currency?: object;
	dateTime?: { format?: string };
	displayName: string;
	hidden?: boolean;
	hyperlinkOrPicture?: object;
	lookup?: {
		allowMultipleValues?: boolean;
		columnName?: string;
		listId?: string;
	};
	name: string;
	number?: object;
	personOrGroup?: { allowMultipleSelection?: boolean };
	readOnly?: boolean;
	required?: boolean;
	text?: { allowMultipleLines?: boolean };
}

/** Columns SharePoint keeps for itself even though Graph reports them as writable. */
const SYSTEM_COLUMNS = new Set(["ContentType", "Attachments", "_ColorTag"]);

function columnType(column: GraphColumn): SharePointColumnType | null {
	if (column.text) {
		return column.text.allowMultipleLines ? "note" : "text";
	}
	const checks: [keyof GraphColumn, SharePointColumnType][] = [
		["number", "number"],
		["currency", "currency"],
		["boolean", "boolean"],
		["dateTime", "dateTime"],
		["choice", "choice"],
		["lookup", "lookup"],
		["personOrGroup", "person"],
		["hyperlinkOrPicture", "hyperlink"],
	];
	return checks.find(([facet]) => column[facet])?.[1] ?? null;
}

/** Converts Graph's column definition; null for columns the integration can't write. */
export function toSharePointColumn(
	column: GraphColumn
): SharePointColumn | null {
	if (column.readOnly || column.hidden || SYSTEM_COLUMNS.has(column.name)) {
		return null;
	}
	const type = columnType(column);
	if (!type) {
		return null;
	}
	const result: SharePointColumn = {
		displayName: column.displayName,
		name: column.name,
		required: Boolean(column.required),
		type,
	};
	if (column.choice) {
		result.choices = column.choice.choices ?? [];
		result.multiple = column.choice.displayAs === "checkBoxes";
		result.fillIn = Boolean(column.choice.allowTextEntry);
	}
	if (column.dateTime) {
		result.dateOnly = column.dateTime.format === "dateOnly";
	}
	if (column.lookup) {
		if (!(column.lookup.listId && GUID.test(column.lookup.listId))) {
			return null;
		}
		result.lookup = {
			columnName: column.lookup.columnName ?? "Title",
			listId: column.lookup.listId,
		};
		result.multiple = Boolean(column.lookup.allowMultipleValues);
	}
	if (column.personOrGroup) {
		result.multiple = Boolean(column.personOrGroup.allowMultipleSelection);
	}
	return result;
}

const columnCache = new Map<
	string,
	{ columns: SharePointColumn[]; expiresAt: number }
>();

/** The list's writable columns, Title first. Cached for a few minutes at delivery time. */
export async function listColumns(
	client: SharePointClient,
	siteId: string,
	listId: string,
	{ fresh = false }: { fresh?: boolean } = {}
): Promise<SharePointColumn[]> {
	const key = `${siteId}|${listId}`;
	const cached = columnCache.get(key);
	if (!fresh && cached && cached.expiresAt > Date.now()) {
		return cached.columns;
	}
	const result = await client.graph<{ value: GraphColumn[] }>(
		`/sites/${siteId}/lists/${listId}/columns`
	);
	const columns = result.value
		.map(toSharePointColumn)
		.filter((c): c is SharePointColumn => c !== null)
		.sort((a, b) => Number(b.name === "Title") - Number(a.name === "Title"));
	columnCache.set(key, { columns, expiresAt: Date.now() + COLUMN_CACHE_MS });
	return columns;
}

/* --------------------------------- Items ---------------------------------- */

export async function createListItem(
	client: SharePointClient,
	siteId: string,
	listId: string,
	fields: Record<string, unknown>
): Promise<{ id: string; webUrl: string }> {
	return await client.graph(`/sites/${siteId}/lists/${listId}/items`, {
		body: JSON.stringify({ fields }),
		method: "POST",
	});
}

const escapeOData = (value: string) => value.replaceAll("'", "''");

/**
 * The id of the item in a lookup list whose `columnName` equals `value`.
 * A number is taken as the item id itself. Null when nothing matches.
 */
export async function findLookupItemId(
	client: SharePointClient,
	siteId: string,
	lookup: { columnName: string; listId: string },
	value: string
): Promise<number | null> {
	const trimmed = value.trim();
	if (DIGITS_ONLY.test(trimmed)) {
		return Number(trimmed);
	}
	const filter = encodeURIComponent(
		`fields/${lookup.columnName} eq '${escapeOData(trimmed)}'`
	);
	const result = await client.graph<{ value: { id: string }[] }>(
		`/sites/${siteId}/lists/${lookup.listId}/items?$select=id&$filter=${filter}&$top=1`,
		// Lookup targets are rarely indexed; let SharePoint scan small lists anyway.
		{ headers: { Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" } }
	);
	const id = result.value[0]?.id;
	return id ? Number(id) : null;
}

/** The site's user id for an email address, adding them to the site's user list if needed. */
export async function ensureSiteUser(
	client: SharePointClient,
	siteUrl: string,
	email: string
): Promise<number> {
	const result = await client.rest<{ Id: number }>(siteUrl, "/web/ensureuser", {
		body: JSON.stringify({ logonName: email }),
		headers: { "Content-Type": "application/json;odata=nometadata" },
		method: "POST",
	});
	return result.Id;
}

const listPath = (listId: string, itemId: string) =>
	`/web/lists(guid'${listId}')/items(${Number(itemId)})`;

/** Sets link columns, which Graph can't write, from "url, description" text. */
export async function setLinkColumns(
	client: SharePointClient,
	siteUrl: string,
	listId: string,
	itemId: string,
	links: { column: string; description: string; url: string }[]
): Promise<string[]> {
	if (links.length === 0) {
		return [];
	}
	const result = await client.rest<{
		value: {
			ErrorMessage: string | null;
			FieldName: string;
			HasException: boolean;
		}[];
	}>(siteUrl, `${listPath(listId, itemId)}/ValidateUpdateListItem`, {
		body: JSON.stringify({
			bNewDocumentUpdate: false,
			formValues: links.map((link) => ({
				FieldName: link.column,
				FieldValue: `${link.url.replaceAll(",", "%2C")}, ${link.description.replaceAll(",", " ")}`,
			})),
		}),
		headers: { "Content-Type": "application/json;odata=nometadata" },
		method: "POST",
	});
	return result.value
		.filter((v) => v.HasException)
		.map((v) => `${v.FieldName}: ${v.ErrorMessage ?? "not saved"}`);
}

/** Uploads one file as an attachment of a list item. */
export async function addAttachment(
	client: SharePointClient,
	siteUrl: string,
	listId: string,
	itemId: string,
	fileName: string,
	bytes: Uint8Array
): Promise<void> {
	const name = encodeURIComponent(fileName.replaceAll("'", "''"));
	await client.rest(
		siteUrl,
		`${listPath(listId, itemId)}/AttachmentFiles/add(FileName='${name}')`,
		{
			body: new Blob([new Uint8Array(bytes)]),
			headers: { "Content-Type": "application/octet-stream" },
			method: "POST",
		}
	);
}
