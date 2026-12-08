import type { FormAvailability } from "@StryveForms/forms/availability";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@StryveForms/ui/components/card";
import {
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "@StryveForms/ui/components/chart";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@StryveForms/ui/components/tabs";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	CheckCircle2Icon,
	EyeIcon,
	FileTextIcon,
	InboxIcon,
	type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";

import { formatRelativeTime } from "@/components/app/forms/format";
import PageHeader, { PageBody } from "@/components/app/page-header";
import { useWorkspaces } from "@/lib/workspace";
import { useTRPC } from "@/utils/trpc";

export const Route = createFileRoute("/_auth/dashboard/overview")({
	component: RouteComponent,
});

const CHART_CONFIG = {
	submissions: { color: "var(--chart-2)", label: "Submissions" },
	views: { color: "var(--chart-1)", label: "Views" },
};

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];

const TOP_FORMS = 5;
const ATTENTION_LIMIT = 6;
const CLOSING_SOON_DAYS = 7;
const NEARLY_FULL_RATIO = 0.9;
const DAY_MS = 86_400_000;
const PERCENT = 100;

/** The fields of `form.list` this page reads. */
interface OverviewForm {
	availability: FormAvailability;
	closesAt: Date | string | null;
	id: string;
	maxSubmissionsCount?: number | null;
	submissionsCount: number;
	title: string;
	viewsCount: number;
}

interface AttentionItem {
	form: OverviewForm;
	reason: string;
}

/** Why a form needs a look, or null when it is fine. One reason per form, most urgent first. */
function attentionReason(form: OverviewForm, now: number): string | null {
	if (form.availability === "full") {
		return "Reached its submission limit";
	}
	if (form.availability === "draft") {
		return "Still a draft";
	}
	if (form.availability !== "open") {
		return null;
	}
	const limit = form.maxSubmissionsCount ?? 0;
	if (limit > 0 && form.submissionsCount >= limit * NEARLY_FULL_RATIO) {
		return `${form.submissionsCount} of ${limit} submissions`;
	}
	if (form.closesAt) {
		const daysLeft = (new Date(form.closesAt).getTime() - now) / DAY_MS;
		if (daysLeft >= 0 && daysLeft <= CLOSING_SOON_DAYS) {
			const days = Math.ceil(daysLeft);
			return days <= 1 ? "Closes within a day" : `Closes in ${days} days`;
		}
	}
	return null;
}

function needsAttention(forms: OverviewForm[]): AttentionItem[] {
	const now = Date.now();
	const items: AttentionItem[] = [];
	for (const form of forms) {
		const reason = attentionReason(form, now);
		if (reason) {
			items.push({ form, reason });
		}
	}
	return items.slice(0, ATTENTION_LIMIT);
}

/** "+12% vs previous 30 days", or null when there is nothing to compare against. */
function changeLabel(current: number, previous: number, days: number) {
	if (previous === 0) {
		return current > 0 ? `New this period (previous ${days} days: 0)` : null;
	}
	const change = Math.round(((current - previous) / previous) * PERCENT);
	const sign = change > 0 ? "+" : "";
	return `${sign}${change}% vs previous ${days} days`;
}

function Tile({
	hint,
	icon: Icon,
	label,
	value,
}: {
	hint?: string | null;
	icon: LucideIcon;
	label: string;
	value: string;
}) {
	return (
		<Card>
			<CardContent className="flex items-start justify-between gap-3">
				<div className="space-y-1.5">
					<p className="text-muted-foreground text-xs">{label}</p>
					<p className="font-semibold text-2xl tabular-nums">{value}</p>
					{hint ? (
						<p className="text-muted-foreground text-xs">{hint}</p>
					) : null}
				</div>
				<Icon className="size-4 text-muted-foreground" />
			</CardContent>
		</Card>
	);
}

function ChartLegendSwatch({
	colorVar,
	label,
}: {
	colorVar: string;
	label: string;
}) {
	return (
		<span className="flex items-center gap-1.5 text-sm">
			<span
				aria-hidden="true"
				className="size-2.5 rounded-sm"
				style={{ background: colorVar }}
			/>
			{label}
		</span>
	);
}

function TopForms({ forms }: { forms: OverviewForm[] }) {
	const top = [...forms]
		.filter((form) => form.submissionsCount > 0)
		.sort((a, b) => b.submissionsCount - a.submissionsCount)
		.slice(0, TOP_FORMS);
	if (top.length === 0) {
		return <p className="text-muted-foreground text-sm">No submissions yet</p>;
	}
	const max = top[0]?.submissionsCount ?? 1;
	return (
		<div className="space-y-3">
			{top.map((form) => (
				<Link
					className="block space-y-1.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
					key={form.id}
					params={{ formId: form.id }}
					to="/dashboard/forms/$formId"
				>
					<div className="flex items-center justify-between gap-2 text-sm">
						<span className="truncate hover:underline">{form.title}</span>
						<span className="shrink-0 font-mono tabular-nums">
							{form.submissionsCount.toLocaleString()}
						</span>
					</div>
					<div className="h-1.5 w-full rounded-full bg-muted">
						<div
							className="h-full rounded-full bg-primary"
							style={{
								width: `${(form.submissionsCount / max) * PERCENT}%`,
							}}
						/>
					</div>
				</Link>
			))}
		</div>
	);
}

function AttentionList({ items }: { items: AttentionItem[] }) {
	if (items.length === 0) {
		return (
			<p className="text-muted-foreground text-sm">
				Nothing needs your attention.
			</p>
		);
	}
	return (
		<ul className="divide-y divide-border">
			{items.map(({ form, reason }) => (
				<li className="py-2 first:pt-0 last:pb-0" key={form.id}>
					<Link
						className="flex items-center justify-between gap-3 text-sm hover:underline"
						params={{ formId: form.id }}
						to="/dashboard/forms/$formId"
					>
						<span className="truncate">{form.title}</span>
						<Badge className="shrink-0" variant="neutral">
							{reason}
						</Badge>
					</Link>
				</li>
			))}
		</ul>
	);
}

function RecentSubmissions({
	isLoading,
	items,
}: {
	isLoading: boolean;
	items: {
		createdAt: Date | string;
		formId: string;
		formTitle: string;
		id: string;
	}[];
}) {
	if (isLoading) {
		return <Skeleton className="h-40 w-full" />;
	}
	if (items.length === 0) {
		return <p className="text-muted-foreground text-sm">No submissions yet</p>;
	}
	return (
		<ul className="divide-y divide-border">
			{items.map((item) => (
				<li className="py-2 first:pt-0 last:pb-0" key={item.id}>
					<Link
						className="flex items-center justify-between gap-3 text-sm hover:underline"
						params={{ formId: item.formId }}
						to="/dashboard/forms/$formId"
					>
						<span className="truncate">{item.formTitle}</span>
						<span className="shrink-0 text-muted-foreground text-xs">
							{formatRelativeTime(item.createdAt)}
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

function RouteComponent() {
	const trpc = useTRPC();
	const { activeWorkspaceId, workspaces } = useWorkspaces();
	const [days, setDays] = useState<Range>(30);
	const workspaceId = activeWorkspaceId ?? "";

	const statsQuery = useQuery({
		...trpc.stats.workspace.queryOptions({ days, workspaceId }),
		enabled: Boolean(activeWorkspaceId),
	});
	const formsQuery = useQuery({
		...trpc.form.list.queryOptions({ workspaceId }),
		enabled: Boolean(activeWorkspaceId),
	});

	if (!activeWorkspaceId) {
		return (
			<PageBody className="gap-3">
				<Skeleton className="h-8 w-48" />
				<Skeleton className="h-24 w-full" />
				<Skeleton className="h-64 w-full" />
			</PageBody>
		);
	}

	const workspaceName = workspaces.find(
		(w) => w.id === activeWorkspaceId
	)?.name;
	const forms = (formsQuery.data ?? []) as OverviewForm[];
	const liveForms = forms.filter((form) => form.availability === "open").length;
	const stats = statsQuery.data;
	const completionRate =
		stats && stats.totals.views > 0
			? `${Math.round((stats.totals.submissions / stats.totals.views) * PERCENT)}%`
			: "—";

	return (
		<PageBody>
			<PageHeader
				actions={
					<Button render={<Link to="/dashboard" />} variant="outline">
						<FileTextIcon /> All forms
					</Button>
				}
				description={
					workspaceName
						? `Everything in ${workspaceName} at a glance.`
						: undefined
				}
				title="Dashboard"
			/>

			<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				<Tile
					hint={formsQuery.data ? `${liveForms} taking responses` : null}
					icon={FileTextIcon}
					label="Forms"
					value={formsQuery.data ? String(forms.length) : "—"}
				/>
				<Tile
					hint={
						stats
							? changeLabel(
									stats.totals.submissions,
									stats.previous.submissions,
									days
								)
							: null
					}
					icon={InboxIcon}
					label={`Submissions · ${days} days`}
					value={stats ? stats.totals.submissions.toLocaleString() : "—"}
				/>
				<Tile
					hint={
						stats
							? changeLabel(stats.totals.views, stats.previous.views, days)
							: null
					}
					icon={EyeIcon}
					label={`Views · ${days} days`}
					value={stats ? stats.totals.views.toLocaleString() : "—"}
				/>
				<Tile
					hint="Submissions per view"
					icon={CheckCircle2Icon}
					label="Completion rate"
					value={completionRate}
				/>
			</div>

			<Card>
				<CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
					<CardTitle>Activity across all forms</CardTitle>
					<Tabs
						onValueChange={(value) => setDays(Number(value) as Range)}
						value={String(days)}
					>
						<TabsList>
							{RANGES.map((range) => (
								<TabsTrigger key={range} value={String(range)}>
									{range} days
								</TabsTrigger>
							))}
						</TabsList>
					</Tabs>
				</CardHeader>
				<CardContent className="space-y-4">
					<div className="flex items-center gap-4">
						<ChartLegendSwatch
							colorVar={CHART_CONFIG.views.color}
							label="Views"
						/>
						<ChartLegendSwatch
							colorVar={CHART_CONFIG.submissions.color}
							label="Submissions"
						/>
					</div>
					{stats ? (
						<ChartContainer
							className="aspect-auto h-64 w-full"
							config={CHART_CONFIG}
						>
							<BarChart data={stats.points}>
								<CartesianGrid vertical={false} />
								<XAxis
									axisLine={false}
									dataKey="date"
									tickFormatter={(value: string) =>
										new Date(value).toLocaleDateString(undefined, {
											day: "numeric",
											month: "short",
										})
									}
									tickLine={false}
								/>
								<ChartTooltip
									content={<ChartTooltipContent indicator="dot" />}
								/>
								<Bar
									dataKey="views"
									fill="var(--color-views)"
									radius={[4, 4, 0, 0]}
								/>
								<Bar
									dataKey="submissions"
									fill="var(--color-submissions)"
									radius={[4, 4, 0, 0]}
								/>
							</BarChart>
						</ChartContainer>
					) : (
						<Skeleton className="h-64 w-full" />
					)}
				</CardContent>
			</Card>

			<div className="grid gap-4 lg:grid-cols-3">
				<Card>
					<CardHeader>
						<CardTitle>Top forms</CardTitle>
						<CardDescription>By submissions, all time</CardDescription>
					</CardHeader>
					<CardContent>
						{formsQuery.data ? (
							<TopForms forms={forms} />
						) : (
							<Skeleton className="h-40 w-full" />
						)}
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle>Needs attention</CardTitle>
						<CardDescription>
							Drafts, full forms and forms closing soon
						</CardDescription>
					</CardHeader>
					<CardContent>
						{formsQuery.data ? (
							<AttentionList items={needsAttention(forms)} />
						) : (
							<Skeleton className="h-40 w-full" />
						)}
					</CardContent>
				</Card>
				<Card>
					<CardHeader>
						<CardTitle>Recent submissions</CardTitle>
						<CardDescription>Latest across every form</CardDescription>
					</CardHeader>
					<CardContent>
						<RecentSubmissions isLoading={!stats} items={stats?.recent ?? []} />
					</CardContent>
				</Card>
			</div>
		</PageBody>
	);
}
