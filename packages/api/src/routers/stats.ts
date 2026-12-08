import {
	formStatistic,
	formSubmission,
	form as formTable,
	formView,
} from "@StryveForms/db/schema/forms";
import {
	type AnyColumn,
	and,
	count,
	desc,
	eq,
	gte,
	inArray,
	isNull,
	lt,
	sql,
} from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure, router } from "../index";
import { requireForm, requireWorkspace } from "../lib/access";
import { buildFormOverview, buildFormSummary } from "../services/stats";

const DAY_MS = 86_400_000;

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

const RECENT_SUBMISSIONS = 8;

/** Day keys (YYYY-MM-DD) for the last `days` days, oldest first, starting at local midnight. */
function dayRange(days: number) {
	const since = new Date(Date.now() - (days - 1) * DAY_MS);
	since.setHours(0, 0, 0, 0);
	const keys = Array.from({ length: days }, (_, i) =>
		new Date(since.getTime() + i * DAY_MS).toISOString().slice(0, 10)
	);
	return { keys, since };
}

const dayOf = (column: AnyColumn) =>
	sql<string>`to_char(${column}, 'YYYY-MM-DD')`;

export const statsRouter = router({
	/**
	 * The workspace Dashboard: submissions and views per day across every
	 * form, totals for this period and the one before it (for the trend),
	 * and the latest submissions (form + time only — no answers).
	 */
	workspace: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				days: z.number().int().min(1).max(365).default(30),
			})
		)
		.query(async ({ ctx, input }) => {
			await requireWorkspace(ctx.db, input.workspaceId, ctx.session.user.id);
			const forms = await ctx.db
				.select({ id: formTable.id, title: formTable.title })
				.from(formTable)
				.where(
					and(
						eq(formTable.workspaceId, input.workspaceId),
						isNull(formTable.deletedAt)
					)
				);
			const { keys, since } = dayRange(input.days);
			const previousSince = new Date(since.getTime() - input.days * DAY_MS);
			const points = keys.map((date) => ({ date, submissions: 0, views: 0 }));
			if (forms.length === 0) {
				return {
					points,
					previous: { submissions: 0, views: 0 },
					recent: [],
					totals: { submissions: 0, views: 0 },
				};
			}
			const ids = forms.map((f) => f.id);
			const completedIn = and(
				inArray(formSubmission.formId, ids),
				eq(formSubmission.status, "completed")
			);
			const [subs, views, archived, [prevSubs], [prevViews], recent] =
				await Promise.all([
					ctx.db
						.select({ date: dayOf(formSubmission.createdAt), n: count() })
						.from(formSubmission)
						.where(and(completedIn, gte(formSubmission.createdAt, since)))
						.groupBy(dayOf(formSubmission.createdAt)),
					ctx.db
						.select({ date: dayOf(formView.createdAt), n: count() })
						.from(formView)
						.where(
							and(inArray(formView.formId, ids), gte(formView.createdAt, since))
						)
						.groupBy(dayOf(formView.createdAt)),
					ctx.db
						.select({
							date: formStatistic.date,
							n: sql<number>`sum((${formStatistic.data}->>'views')::int)::int`,
						})
						.from(formStatistic)
						.where(
							and(
								inArray(formStatistic.formId, ids),
								gte(formStatistic.date, keys[0] ?? "")
							)
						)
						.groupBy(formStatistic.date),
					ctx.db
						.select({ n: count() })
						.from(formSubmission)
						.where(
							and(
								completedIn,
								gte(formSubmission.createdAt, previousSince),
								lt(formSubmission.createdAt, since)
							)
						),
					ctx.db
						.select({ n: count() })
						.from(formView)
						.where(
							and(
								inArray(formView.formId, ids),
								gte(formView.createdAt, previousSince),
								lt(formView.createdAt, since)
							)
						),
					ctx.db
						.select({
							createdAt: formSubmission.createdAt,
							formId: formSubmission.formId,
							id: formSubmission.id,
						})
						.from(formSubmission)
						.where(completedIn)
						.orderBy(desc(formSubmission.createdAt))
						.limit(RECENT_SUBMISSIONS),
				]);
			const byDate = new Map(points.map((p) => [p.date, p]));
			for (const row of subs) {
				const point = byDate.get(row.date);
				if (point) {
					point.submissions += Number(row.n);
				}
			}
			for (const row of [...views, ...archived]) {
				const point = byDate.get(row.date);
				if (point) {
					point.views += Number(row.n);
				}
			}
			const titles = new Map(forms.map((f) => [f.id, f.title]));
			return {
				points,
				previous: {
					submissions: prevSubs?.n ?? 0,
					views: prevViews?.n ?? 0,
				},
				recent: recent.map((r) => ({
					...r,
					formTitle: titles.get(r.formId) ?? "Untitled form",
				})),
				totals: {
					submissions: points.reduce((sum, p) => sum + p.submissions, 0),
					views: points.reduce((sum, p) => sum + p.views, 0),
				},
			};
		}),

	overview: protectedProcedure
		.input(z.object({ formId: z.string() }))
		.query(async ({ ctx, input }) => {
			await requireForm(ctx.db, input.formId, ctx.session.user.id);
			return buildFormOverview(ctx.db, input.formId);
		}),

	timeline: protectedProcedure
		.input(
			z.object({
				formId: z.string(),
				days: z.number().int().min(1).max(365).default(30),
			})
		)
		.query(async ({ ctx, input }) => {
			await requireForm(ctx.db, input.formId, ctx.session.user.id);
			const since = new Date(Date.now() - (input.days - 1) * DAY_MS);
			since.setHours(0, 0, 0, 0);
			const day = (column: AnyColumn) =>
				sql<string>`to_char(${column}, 'YYYY-MM-DD')`;
			const [views, archived, submissions] = await Promise.all([
				ctx.db
					.select({ date: day(formView.createdAt), n: count() })
					.from(formView)
					.where(
						and(
							eq(formView.formId, input.formId),
							gte(formView.createdAt, since)
						)
					)
					.groupBy(day(formView.createdAt)),
				ctx.db
					.select({
						date: formStatistic.date,
						n: sql<number>`(${formStatistic.data}->>'views')::int`,
					})
					.from(formStatistic)
					.where(
						and(
							eq(formStatistic.formId, input.formId),
							gte(formStatistic.date, since.toISOString().slice(0, 10))
						)
					),
				ctx.db
					.select({
						date: day(formSubmission.createdAt),
						n: count(),
						status: formSubmission.status,
					})
					.from(formSubmission)
					.where(
						and(
							eq(formSubmission.formId, input.formId),
							gte(formSubmission.createdAt, since)
						)
					)
					.groupBy(day(formSubmission.createdAt), formSubmission.status),
			]);
			const points = Array.from({ length: input.days }, (_, i) => {
				const date = new Date(since.getTime() + i * DAY_MS)
					.toISOString()
					.slice(0, 10);
				return { date, partial: 0, submissions: 0, views: 0 };
			});
			const byDate = new Map(points.map((p) => [p.date, p]));
			for (const v of [...views, ...archived]) {
				const point = byDate.get(v.date);
				if (point) {
					point.views += Number(v.n);
				}
			}
			for (const s of submissions) {
				const point = byDate.get(s.date);
				if (point) {
					point[s.status === "completed" ? "submissions" : "partial"] += Number(
						s.n
					);
				}
			}
			return points;
		}),

	traffic: protectedProcedure
		.input(z.object({ formId: z.string() }))
		.query(async ({ ctx, input }) => {
			await requireForm(ctx.db, input.formId, ctx.session.user.id);
			const rows = await ctx.db
				.select({ meta: formView.meta })
				.from(formView)
				.where(eq(formView.formId, input.formId))
				.orderBy(desc(formView.createdAt))
				.limit(10_000);
			const sources: Bucket = {};
			const countries: Bucket = {};
			for (const { meta } of rows) {
				bump(sources, String(meta?.source ?? "Unknown"));
				bump(countries, String(meta?.country ?? "Unknown"));
			}
			return {
				countries: distribution(countries, rows.length),
				sources: distribution(sources, rows.length),
			};
		}),

	summary: protectedProcedure
		.input(
			z.object({
				formId: z.string(),
				from: z.string().datetime().optional(),
				to: z.string().datetime().optional(),
			})
		)
		.query(async ({ ctx, input }) => {
			const { form } = await requireForm(
				ctx.db,
				input.formId,
				ctx.session.user.id
			);
			return buildFormSummary(ctx.db, form, { from: input.from, to: input.to });
		}),
});
