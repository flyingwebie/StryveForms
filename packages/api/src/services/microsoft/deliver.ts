/**
 * The SharePoint list integration: one new list item per submission, with
 * each mapped column filled from an answer, then the submission's uploaded
 * files (and optionally a PDF) attached to the item.
 *
 * A problem with one column (a lookup with no match, a person SharePoint
 * doesn't know, a file it refuses) doesn't drop the whole submission: the
 * item is still created and the problem is recorded with the delivery.
 */

import { evaluateComputedVariables } from "@StryveForms/forms/computed";
import type { ComputedVariable, FormField } from "@StryveForms/forms/types";
import {
	displayFileName,
	fileList,
	isFileField,
} from "@StryveForms/forms/values";

import { submissionFileKey } from "../../lib/files";
import type { IntegrationRun } from "../integrations/handlers";
import {
	editSubmissionUrl,
	formatSubmissionFields,
	mentionValues,
	systemVariables,
} from "../integrations/payload";
import {
	addAttachment,
	createListItem,
	ensureSiteUser,
	findLookupItemId,
	listColumns,
	type SharePointClient,
	setLinkColumns,
	sharePointClient,
} from "./sharepoint";
import {
	attachmentName,
	type ColumnWrite,
	columnWrite,
	parseSharePointData,
	resolveSource,
	type SharePointColumn,
	type SharePointIntegrationData,
} from "./values";

const URL_LIKE = /^https?:\/\//i;

const errorText = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

type PdfRenderer = (
	run: IntegrationRun
) => Promise<{ content: Buffer | string; filename?: string }[] | undefined>;

interface ItemDraft {
	fields: Record<string, unknown>;
	links: { column: string; description: string; url: string }[];
	warnings: string[];
}

/** Lookup and person columns hold item ids: one, or a collection when multi-select. */
function setIds(
	fields: Record<string, unknown>,
	column: SharePointColumn,
	ids: number[]
) {
	if (ids.length === 0) {
		return;
	}
	const key = `${column.name}LookupId`;
	if (column.multiple) {
		fields[`${key}@odata.type`] = "Collection(Edm.Int32)";
		fields[key] = ids;
	} else {
		fields[key] = ids[0];
	}
}

/** Item ids in the lookup list for each value; values with no match become warnings. */
async function lookupIds(
	client: SharePointClient,
	siteId: string,
	column: SharePointColumn,
	values: string[],
	warnings: string[]
): Promise<number[]> {
	const { lookup } = column;
	if (!lookup) {
		return [];
	}
	const ids: number[] = [];
	for (const value of values) {
		// biome-ignore lint/performance/noAwaitInLoops: usually one value; keeps request order predictable
		const id = await findLookupItemId(client, siteId, lookup, value);
		if (id === null) {
			warnings.push(
				`${column.displayName}: no item matches "${value}", left empty`
			);
		} else {
			ids.push(id);
		}
	}
	return ids;
}

/** Site user ids for each email; unknown people become warnings. */
async function personIds(
	client: SharePointClient,
	siteUrl: string,
	column: SharePointColumn,
	emails: string[],
	warnings: string[]
): Promise<number[]> {
	const ids: number[] = [];
	for (const email of emails) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: usually one person
			ids.push(await ensureSiteUser(client, siteUrl, email));
		} catch (error) {
			warnings.push(
				`${column.displayName}: SharePoint doesn't know ${email} (${errorText(error)})`
			);
		}
	}
	return ids;
}

async function applyWrite(
	client: SharePointClient,
	data: SharePointIntegrationData,
	column: SharePointColumn,
	write: ColumnWrite,
	draft: ItemDraft
) {
	switch (write.kind) {
		case "field":
			if (Array.isArray(write.value)) {
				draft.fields[`${column.name}@odata.type`] = "Collection(Edm.String)";
			}
			draft.fields[column.name] = write.value;
			return;
		case "hyperlink":
			draft.links.push({
				column: column.name,
				description: write.description,
				url: write.url,
			});
			return;
		case "lookup":
			setIds(
				draft.fields,
				column,
				await lookupIds(
					client,
					data.siteId,
					column,
					write.values,
					draft.warnings
				)
			);
			return;
		case "person":
			setIds(
				draft.fields,
				column,
				await personIds(
					client,
					data.siteUrl,
					column,
					write.emails,
					draft.warnings
				)
			);
			return;
		default:
			if (write.reason) {
				draft.warnings.push(
					`${column.displayName}: ${write.reason}, left empty`
				);
			}
	}
}

/** The submission's uploaded files, as storage keys with a readable name. */
function uploadedFiles(run: IntegrationRun): { key: string; name: string }[] {
	const fields = (run.form.properties ?? []) as FormField[];
	return fields.filter(isFileField).flatMap((field) =>
		fileList(run.submission.data[field.id])
			.filter((stored) => !URL_LIKE.test(stored))
			.map((stored) => ({
				key: submissionFileKey(run.form.id, stored),
				name: displayFileName(stored),
			}))
	);
}

interface PendingFile {
	bytes: Uint8Array | null;
	name: string;
}

async function storedFiles(run: IntegrationRun): Promise<PendingFile[]> {
	const { storage } = run;
	if (!storage) {
		return [];
	}
	const files: PendingFile[] = [];
	for (const file of uploadedFiles(run)) {
		// biome-ignore lint/performance/noAwaitInLoops: one file in memory at a time
		const blob = await storage.get(file.key);
		files.push({
			bytes: blob ? new Uint8Array(await blob.arrayBuffer()) : null,
			name: file.name,
		});
	}
	return files;
}

async function pdfFiles(
	run: IntegrationRun,
	templateId: string,
	renderPdf: PdfRenderer,
	warnings: string[]
): Promise<PendingFile[]> {
	try {
		const pdfs = await renderPdf({
			...run,
			data: { attach_pdf_template_id: templateId },
		});
		return (pdfs ?? []).map((pdf) => ({
			bytes:
				typeof pdf.content === "string"
					? new TextEncoder().encode(pdf.content)
					: new Uint8Array(pdf.content),
			name: pdf.filename ?? "submission.pdf",
		}));
	} catch (error) {
		warnings.push(`PDF: ${errorText(error)}`);
		return [];
	}
}

async function uploadAttachments(
	client: SharePointClient,
	data: SharePointIntegrationData,
	itemId: string,
	files: PendingFile[],
	warnings: string[]
): Promise<number> {
	const taken = new Set<string>();
	let attached = 0;
	for (const file of files) {
		if (!file.bytes) {
			warnings.push(
				`Attachment ${file.name}: the file is missing from storage`
			);
			continue;
		}
		const name = attachmentName(file.name, taken);
		try {
			// biome-ignore lint/performance/noAwaitInLoops: SharePoint throttles parallel uploads to one item
			await addAttachment(
				client,
				data.siteUrl,
				data.listId,
				itemId,
				name,
				file.bytes
			);
			attached += 1;
		} catch (error) {
			warnings.push(`Attachment ${name}: ${errorText(error)}`);
		}
	}
	return attached;
}

async function attachFiles(
	run: IntegrationRun,
	client: SharePointClient,
	data: SharePointIntegrationData,
	itemId: string,
	renderPdf: PdfRenderer,
	warnings: string[]
): Promise<number> {
	const files = [
		...(data.attachFiles ? await storedFiles(run) : []),
		...(data.attachPdfTemplateId
			? await pdfFiles(run, data.attachPdfTemplateId, renderPdf, warnings)
			: []),
	];
	return await uploadAttachments(client, data, itemId, files, warnings);
}

/** Fills the new item's columns from the mapping. */
async function buildDraft(
	run: IntegrationRun,
	client: SharePointClient,
	data: SharePointIntegrationData,
	columns: SharePointColumn[]
): Promise<ItemDraft> {
	const byName = new Map(columns.map((c) => [c.name, c]));
	const fields = formatSubmissionFields(run.form, run.submission, run.config, {
		includeHidden: true,
	});
	const context = {
		editLink: run.form.editableSubmissions
			? editSubmissionUrl(run.form, run.submission, run.config)
			: null,
		fields,
		formTitle: run.form.title,
		mentions: {
			computed: {
				...systemVariables(run),
				...evaluateComputedVariables(
					run.form.computedVariables as ComputedVariable[],
					run.submission.data
				),
			},
			values: mentionValues(fields),
		},
		submissionId: run.submission.publicId,
		submittedAt: run.submission.createdAt,
	};
	const draft: ItemDraft = { fields: {}, links: [], warnings: [] };
	for (const mapping of data.mappings) {
		const column = byName.get(mapping.column);
		if (!column) {
			draft.warnings.push(
				`Column "${mapping.column}" no longer exists in ${data.listName || "the list"}`
			);
			continue;
		}
		const write = columnWrite(column, resolveSource(mapping.source, context));
		// biome-ignore lint/performance/noAwaitInLoops: lookups run one column at a time
		await applyWrite(client, data, column, write, draft);
	}
	if (run.test && byName.has("Title")) {
		const title =
			typeof draft.fields.Title === "string"
				? draft.fields.Title
				: run.form.title;
		draft.fields.Title = `[Test] ${title}`.slice(0, 255);
	}
	return draft;
}

function summary(
	listName: string,
	itemId: string,
	attachments: number,
	warnings: string[]
): string {
	const files =
		attachments > 0
			? ` with ${attachments} attachment${attachments === 1 ? "" : "s"}`
			: "";
	const problems = warnings.length > 0 ? `. ${warnings.join("; ")}` : "";
	return `Created item ${itemId} in ${listName || "the list"}${files}${problems}`;
}

/** Creates the list item for one submission. Returns what to record with the delivery. */
export async function deliverToSharePoint(
	run: IntegrationRun,
	renderPdf: PdfRenderer
): Promise<Record<string, unknown>> {
	if (!(run.db && run.services)) {
		throw new Error("SharePoint delivery needs the database and services");
	}
	const data = parseSharePointData(run.data);
	if (!(data.siteId && data.listId && data.siteUrl)) {
		throw new Error("Pick a SharePoint site and list for this integration.");
	}
	const client = sharePointClient(run.db, run.services, run.form.workspaceId);
	const columns = await listColumns(client, data.siteId, data.listId);
	const draft = await buildDraft(run, client, data, columns);
	const item = await createListItem(
		client,
		data.siteId,
		data.listId,
		draft.fields
	);
	try {
		draft.warnings.push(
			...(await setLinkColumns(
				client,
				data.siteUrl,
				data.listId,
				item.id,
				draft.links
			))
		);
	} catch (error) {
		draft.warnings.push(`Links: ${errorText(error)}`);
	}
	const attachments = await attachFiles(
		run,
		client,
		data,
		item.id,
		renderPdf,
		draft.warnings
	);
	return {
		attachments,
		itemId: item.id,
		itemUrl: item.webUrl,
		response: summary(data.listName, item.id, attachments, draft.warnings),
		...(draft.warnings.length > 0 ? { warnings: draft.warnings } : {}),
	};
}
