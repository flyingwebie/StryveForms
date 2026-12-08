/**
 * Submission statistics: the per-question summaries the Summary page shows
 * (choice counts, numeric averages, recent text answers…) and the overview
 * numbers (views, completion rate, average time). Shared by the `stats`
 * tRPC router (routers/stats.ts) and the AI assistant's
 * `get_submission_stats` tool (services/ai/tools.ts) — pulled out here
 * rather than having the tool import the router, which would create a
 * routers/index.ts -> ai.ts -> stats.ts -> routers/index.ts import cycle.
 */
import type { Database } from "@StryveForms/db";
import {
	formStatistic,
	formSubmission,
	formView,
} from "@StryveForms/db/schema/forms";
import { blockForField } from "@StryveForms/forms/blocks";
import type { FormField } from "@StryveForms/forms/types";
import {
	answerFields,
	fileList,
	isCheckedAnswer,
} from "@StryveForms/forms/values";
import { and, avg, count, desc, eq, gte, lte, sql } from "drizzle-orm";

import type { FormRow } from "../lib/serialize";

const MAX_SUMMARY_SUBMISSIONS = 5000;
const TEXT_SAMPLE = 20;

type Bucket = Record<string, number>;

function bump(bucket: Bucket, key: string) {
	bucket[key] = (bucket[key] ?? 0) + 1;
}

function distribution(bucket: Bucket, total: number) {
	return Object.entries(bucket)
		.map(([value, n]) => ({
			count: n,
			percentage: total ? Math.round((n / total) * 1000) / 10 : 0,
			value,
		}))
		.sort((a, b) => b.count - a.count);
}

function numericStats(values: number[]) {
	if (values.length === 0) {
		return { average: null, count: 0, max: null, min: null };
	}
	const sum = values.reduce((a, b) => a + b, 0);
	return {
		average: Math.round((sum / values.length) * 100) / 100,
		count: values.length,
		max: Math.max(...values),
		min: Math.min(...values),
	};
}

type Summarizer = (
	field: FormField,
	answered: unknown[],
	all: unknown[]
) => Record<string, unknown>;

const SUMMARIZERS: Record<string, Summarizer> = {
	boolean: (_field, _answered, all) => {
		const bucket: Bucket = { No: 0, Yes: 0 };
		for (const a of all) {
			bump(bucket, isCheckedAnswer(a) ? "Yes" : "No");
		}
		return { distribution: distribution(bucket, all.length) };
	},
	date_summary: (_field, answered) => {
		const dates = answered
			.map((a) => String(Array.isArray(a) ? a[0] : a))
			.sort();
		return { earliest: dates[0] ?? null, latest: dates.at(-1) ?? null };
	},
	distribution: (_field, answered) => {
		const bucket: Bucket = {};
		for (const a of answered) {
			for (const v of Array.isArray(a) ? a : [a]) {
				bump(bucket, String(v));
			}
		}
		return { distribution: distribution(bucket, answered.length) };
	},
	matrix: (_field, answered) => {
		const rows: Record<string, Bucket> = {};
		for (const a of answered) {
			for (const [row, column] of Object.entries(
				(a ?? {}) as Record<string, unknown>
			)) {
				rows[row] ??= {};
				bump(rows[row], String(column));
			}
		}
		return {
			rows: Object.fromEntries(
				Object.entries(rows).map(([row, bucket]) => [
					row,
					distribution(bucket, answered.length),
				])
			),
		};
	},
	numeric_stats: (_field, answered) => {
		const numbers = answered.map(Number).filter(Number.isFinite);
		const bucket: Bucket = {};
		for (const n of numbers) {
			bump(bucket, String(n));
		}
		return {
			...numericStats(numbers),
			distribution: distribution(bucket, numbers.length),
		};
	},
	text_list: (field, answered) => {
		const isFile = field.type === "files" || field.type === "signature";
		const values = answered
			.slice(0, TEXT_SAMPLE)
			.map((a) => (isFile ? fileList(a).join(", ") : String(a)));
		return { total: answered.length, values };
	},
};

/**
 * Where a question goes on the Summary page:
 * - "charts": answers that share a few values (choices, ratings, yes/no,
 *   and free text that keeps repeating, like "Home institution").
 * - "numbers": numeric stats and date ranges.
 * - "open": open-ended text, shown as a few sample answers.
 * - "personal": names, emails, phones, signatures, files… — never charted
 *   or sampled, only counted, so personal data stays out of the overview.
 */
export type SummarySection = "charts" | "numbers" | "open" | "personal";

const PERSONAL_TYPES = new Set([
	"email",
	"files",
	"payment",
	"phone_number",
	"signature",
]);
const PERSONAL_NAME =
	/\b(first|last|full|given|family|sur)?\s*name\b|surname|e-?mail|phone|mobile|address|street|post(al)?\s*code|zip|date of birth|birthday|\bdob\b|passport|social security|\bssn\b|national id|signature/i;
/** Text answers this short and this repetitive are categories, not prose. */
const MIN_ANSWERS_FOR_REPEATS = 5;
const MAX_REPEAT_CATEGORIES = 15;
const MAX_DISTINCT_RATIO = 0.5;
/** Charts show this many values; the rest fold into "Other". */
const MAX_CHART_VALUES = 10;

/** True for fields that collect personal or identifying data. */
export function isPersonalField(field: FormField): boolean {
	if (PERSONAL_TYPES.has(field.type)) {
		return true;
	}
	const isTextLike = field.type === "text" || field.type === "url";
	return isTextLike && PERSONAL_NAME.test(field.name);
}

/**
 * Free-text answers that repeat enough to chart ("Liberty University" ×40),
 * grouped case- and whitespace-insensitively, or null when they're mostly
 * unique prose.
 */
export function repeatedTextDistribution(answered: unknown[]) {
	if (answered.length < MIN_ANSWERS_FOR_REPEATS) {
		return null;
	}
	const labels = new Map<string, string>();
	const bucket: Bucket = {};
	for (const answer of answered) {
		const text = String(answer).trim().replace(/\s+/g, " ");
		const key = text.toLowerCase();
		if (!labels.has(key)) {
			labels.set(key, text);
		}
		bump(bucket, labels.get(key) ?? text);
	}
	const distinct = Object.keys(bucket).length;
	if (
		distinct > MAX_REPEAT_CATEGORIES ||
		distinct / answered.length > MAX_DISTINCT_RATIO
	) {
		return null;
	}
	return distribution(bucket, answered.length);
}

/** Keeps the top values and folds the long tail into one "Other" row. */
function foldOther(items: ReturnType<typeof distribution>, total: number) {
	if (items.length <= MAX_CHART_VALUES) {
		return items;
	}
	const kept = items.slice(0, MAX_CHART_VALUES - 1);
	const rest = items.slice(MAX_CHART_VALUES - 1);
	const n = rest.reduce((sum, item) => sum + item.count, 0);
	return [
		...kept,
		{
			count: n,
			isOther: true,
			percentage: total ? Math.round((n / total) * 1000) / 10 : 0,
			value: `Other (${rest.length} values)`,
		},
	];
}

function sectionFor(summaryType: string): SummarySection {
	if (summaryType === "numeric_stats" || summaryType === "date_summary") {
		return "numbers";
	}
	return summaryType === "text_list" ? "open" : "charts";
}

/**
 * One question's summary: a choice distribution, numeric stats
 * (rating/scale/number/slider), a date range, matrix rows, or a sample of
 * recent text answers — whichever fits the field type — plus the Summary
 * page section it belongs in (see `SummarySection`).
 */
export interface FieldSummary {
	answeredCount: number;
	data: Record<string, unknown>;
	id: string;
	name: string;
	section: SummarySection;
	summaryType: string;
	type: string;
}

export function summarizeField(
	field: FormField,
	answers: unknown[]
): FieldSummary {
	const answered = answers.filter(
		(a) =>
			a !== undefined &&
			a !== null &&
			a !== "" &&
			!(Array.isArray(a) && a.length === 0)
	);
	const base = {
		answeredCount: answered.length,
		id: field.id,
		name: field.name,
		type: field.type,
	};
	if (isPersonalField(field)) {
		// Counted only: no samples or charts of personal data.
		return {
			...base,
			data: { total: answered.length },
			section: "personal",
			summaryType: "personal",
		};
	}
	const blockType = blockForField(field)?.summaryType ?? "text_list";
	if (blockType === "text_list" && field.type === "text") {
		const repeated = repeatedTextDistribution(answered);
		if (repeated) {
			return {
				...base,
				data: {
					distinctCount: repeated.length,
					distribution: foldOther(repeated, answered.length),
					fromText: true,
				},
				section: "charts",
				summaryType: "distribution",
			};
		}
	}
	const summarize =
		SUMMARIZERS[blockType === "rating" ? "numeric_stats" : blockType] ??
		SUMMARIZERS.text_list;
	const data = summarize ? summarize(field, answered, answers) : {};
	if (blockType === "distribution" && Array.isArray(data.distribution)) {
		data.distribution = foldOther(
			data.distribution as ReturnType<typeof distribution>,
			answered.length
		);
	}
	return {
		...base,
		data,
		section: sectionFor(blockType),
		summaryType: blockType,
	};
}

export interface FormOverview {
	averageCompletionSeconds: number | null;
	completionRate: number;
	partialSubmissions: number;
	submissions: number;
	views: number;
}

/** Views, completion rate, and submission counts — the top numbers on the Summary page. */
export async function buildFormOverview(
	db: Database,
	formId: string
): Promise<FormOverview> {
	const completed = and(
		eq(formSubmission.formId, formId),
		eq(formSubmission.status, "completed")
	);
	const [[views], [archived], [subs], [partial], [time]] = await Promise.all([
		db.select({ n: count() }).from(formView).where(eq(formView.formId, formId)),
		db
			.select({
				n: sql<number>`coalesce(sum((${formStatistic.data}->>'views')::int), 0)::int`,
			})
			.from(formStatistic)
			.where(eq(formStatistic.formId, formId)),
		db.select({ n: count() }).from(formSubmission).where(completed),
		db
			.select({ n: count() })
			.from(formSubmission)
			.where(
				and(
					eq(formSubmission.formId, formId),
					eq(formSubmission.status, "partial")
				)
			),
		db
			.select({ seconds: avg(formSubmission.completionTime) })
			.from(formSubmission)
			.where(completed),
	]);
	const totalViews = (views?.n ?? 0) + (archived?.n ?? 0);
	const submissions = subs?.n ?? 0;
	return {
		averageCompletionSeconds: time?.seconds
			? Math.round(Number(time.seconds))
			: null,
		completionRate: totalViews
			? Math.round((submissions / totalViews) * 1000) / 10
			: 0,
		partialSubmissions: partial?.n ?? 0,
		submissions,
		views: totalViews,
	};
}

export interface FormSummary {
	fields: FieldSummary[];
	isLimited: boolean;
	totalSubmissions: number;
}

/** Per-question summaries over completed submissions, optionally in a date range. */
export async function buildFormSummary(
	db: Database,
	form: FormRow,
	options: { from?: string; to?: string } = {}
): Promise<FormSummary> {
	const filters = [
		eq(formSubmission.formId, form.id),
		eq(formSubmission.status, "completed"),
	];
	if (options.from) {
		filters.push(gte(formSubmission.createdAt, new Date(options.from)));
	}
	if (options.to) {
		filters.push(lte(formSubmission.createdAt, new Date(options.to)));
	}
	const rows = await db
		.select({ data: formSubmission.data })
		.from(formSubmission)
		.where(and(...filters))
		.orderBy(desc(formSubmission.createdAt))
		.limit(MAX_SUMMARY_SUBMISSIONS);
	const fields = answerFields(form.properties as FormField[]);
	return {
		fields: fields.map((field) =>
			summarizeField(
				field,
				rows.map((r) => r.data[field.id])
			)
		),
		isLimited: rows.length === MAX_SUMMARY_SUBMISSIONS,
		totalSubmissions: rows.length,
	};
}
