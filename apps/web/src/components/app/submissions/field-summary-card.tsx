import { t } from "@StryveForms/i18n/t";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@StryveForms/ui/components/card";
import { format } from "date-fns";
import { InboxIcon, type LucideIcon, StarIcon } from "lucide-react";
import { dateLocale } from "@/lib/i18n";
import { countLabel } from "@/lib/labels";

interface DistributionItem {
	count: number;
	/** The folded "Other (n values)" row. */
	isOther?: boolean;
	percentage: number;
	value: string;
}

export type SummarySection = "charts" | "numbers" | "open" | "personal";

export interface FieldSummary {
	answeredCount: number;
	data: Record<string, unknown>;
	id: string;
	name: string;
	section?: SummarySection;
	summaryType: string;
	type: string;
}

/** Small centered placeholder for a card with nothing to show yet. */
function EmptyMini({
	icon: Icon = InboxIcon,
	text = t("No answers yet"),
}: {
	icon?: LucideIcon;
	text?: string;
}) {
	return (
		<div className="flex flex-col items-center gap-2 py-6 text-center">
			<span className="flex size-9 items-center justify-center rounded-full bg-muted">
				<Icon className="size-4 text-muted-foreground" />
			</span>
			<p className="text-muted-foreground text-sm">{text}</p>
		</div>
	);
}

/**
 * One answer's share: label and count above a thin bar. Bars are scaled to
 * the most common answer (not to 100%) so differences stay visible; the
 * percentage of respondents is printed, and the whole row is the hover target.
 */
function DistributionBar({
	item,
	max,
}: {
	item: DistributionItem;
	max: number;
}) {
	const width = max ? (item.count / max) * 100 : 0;
	return (
		<div
			className="group/bar space-y-1 rounded-md"
			title={t("{value}: {count} ({percentage}% of answers)", {
				value: item.value,
				count: item.count.toLocaleString(dateLocale()),
				percentage: item.percentage,
			})}
		>
			<div className="flex items-baseline justify-between gap-3 text-sm">
				<span
					className={`min-w-0 truncate ${item.isOther ? "text-muted-foreground italic" : ""}`}
				>
					{item.value}
				</span>
				<span className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums">
					{item.count.toLocaleString(dateLocale())} · {item.percentage}%
				</span>
			</div>
			<div className="h-2 w-full rounded-full bg-muted">
				<div
					className={`h-full rounded-full transition-opacity group-hover/bar:opacity-80 ${item.isOther ? "bg-muted-foreground/40" : "bg-primary"}`}
					style={{ width: `${Math.max(width, 1)}%` }}
				/>
			</div>
		</div>
	);
}

function DistributionBars({ items }: { items: DistributionItem[] }) {
	if (items.length === 0) {
		return <EmptyMini />;
	}
	const max = Math.max(...items.map((item) => item.count));
	return (
		<div className="space-y-2.5">
			{items.map((item) => (
				<DistributionBar item={item} key={item.value} max={max} />
			))}
		</div>
	);
}

/** Average/min/max only — no distribution bars (those are reserved for the rating card). */
function NumericStats({ data }: { data: Record<string, unknown> }) {
	const average = data.average as number | null;
	const min = data.min as number | null;
	const max = data.max as number | null;
	return (
		<div className="grid grid-cols-3 gap-2">
			<div className="space-y-1">
				<p className="text-muted-foreground text-xs">{t("Average")}</p>
				<p className="font-semibold text-lg">{average ?? "—"}</p>
			</div>
			<div className="space-y-1">
				<p className="text-muted-foreground text-xs">{t("Min")}</p>
				<p className="font-semibold text-lg">{min ?? "—"}</p>
			</div>
			<div className="space-y-1">
				<p className="text-muted-foreground text-xs">{t("Max")}</p>
				<p className="font-semibold text-lg">{max ?? "—"}</p>
			</div>
		</div>
	);
}

function RatingStarIcon({ filled }: { filled: boolean }) {
	return (
		<StarIcon
			className={
				filled
					? "size-3.5 fill-primary text-primary"
					: "size-3.5 text-muted-foreground/40"
			}
		/>
	);
}

/** The average shown as a 5-star mini glyph next to its numeric value, e.g. "★★★★☆ 4.2 avg". */
function RatingAverageBadge({ average }: { average: number }) {
	const rounded = Math.round(average);
	const stars = [0, 1, 2, 3, 4];
	return (
		<div className="flex items-center gap-1.5">
			<div className="flex items-center gap-0.5">
				{stars.map((i) => (
					<RatingStarIcon filled={i < rounded} key={i} />
				))}
			</div>
			<span className="font-medium text-sm">
				{t("{average} avg", { average })}
			</span>
		</div>
	);
}

/** A "rating" field's summary: average (as stars) plus a per-star-value distribution, high to low. */
function RatingSummary({ data }: { data: Record<string, unknown> }) {
	const items = (data.distribution as DistributionItem[] | undefined) ?? [];
	if (items.length === 0) {
		return <EmptyMini icon={StarIcon} />;
	}
	const sorted = [...items].sort((a, b) => Number(b.value) - Number(a.value));
	const max = Math.max(...sorted.map((item) => item.count));
	return (
		<div className="space-y-2.5">
			{sorted.map((item) => (
				<DistributionBar
					item={{
						...item,
						value: `${item.value} ${item.value === "1" ? "star" : "stars"}`,
					}}
					key={item.value}
					max={max}
				/>
			))}
		</div>
	);
}

function MatrixSummary({ data }: { data: Record<string, unknown> }) {
	const rows =
		(data.rows as Record<string, DistributionItem[]> | undefined) ?? {};
	const rowNames = Object.keys(rows);
	if (rowNames.length === 0) {
		return <EmptyMini />;
	}
	return (
		<div className="space-y-4">
			{rowNames.map((rowName) => (
				<div key={rowName}>
					<p className="mb-1.5 font-medium text-sm">{rowName}</p>
					<DistributionBars items={rows[rowName] ?? []} />
				</div>
			))}
		</div>
	);
}

function TextSamples({ data }: { data: Record<string, unknown> }) {
	const values = (data.values as string[] | undefined) ?? [];
	const total = (data.total as number | undefined) ?? 0;
	if (values.length === 0) {
		return <EmptyMini />;
	}
	return (
		<div className="space-y-2">
			<ul className="space-y-1.5">
				{values.map((value) => (
					<li
						className="truncate rounded-lg bg-muted px-3 py-2 text-sm"
						key={value}
					>
						{value || (
							<span className="text-muted-foreground">{t("(empty)")}</span>
						)}
					</li>
				))}
			</ul>
			{total > values.length ? (
				<p className="text-muted-foreground text-xs">
					{t("+{total} more", { total: total - values.length })}
				</p>
			) : null}
		</div>
	);
}

/** Formats an ISO date string for display, including the time only if it isn't midnight UTC. */
function formatSummaryDate(iso: string | undefined): string {
	if (!iso) {
		return "—";
	}
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) {
		return iso;
	}
	const hasTime = date.getUTCHours() !== 0 || date.getUTCMinutes() !== 0;
	return format(date, hasTime ? "PPp" : "PP");
}

function DateSummary({ data }: { data: Record<string, unknown> }) {
	return (
		<dl className="grid grid-cols-2 gap-2 text-sm">
			<div>
				<dt className="text-muted-foreground text-xs">{t("Earliest")}</dt>
				<dd>{formatSummaryDate(data.earliest as string | undefined)}</dd>
			</div>
			<div>
				<dt className="text-muted-foreground text-xs">{t("Latest")}</dt>
				<dd>{formatSummaryDate(data.latest as string | undefined)}</dd>
			</div>
		</dl>
	);
}

function SummaryBody({ summary }: { summary: FieldSummary }) {
	switch (summary.summaryType) {
		case "boolean":
		case "distribution":
			return (
				<DistributionBars
					items={
						(summary.data.distribution as DistributionItem[] | undefined) ?? []
					}
				/>
			);
		case "rating":
			return <RatingSummary data={summary.data} />;
		case "numeric_stats":
			return <NumericStats data={summary.data} />;
		case "matrix":
			return <MatrixSummary data={summary.data} />;
		case "date_summary":
			return <DateSummary data={summary.data} />;
		default:
			return <TextSamples data={summary.data} />;
	}
}

export default function FieldSummaryCard({
	summary,
}: {
	summary: FieldSummary;
}) {
	const average =
		summary.summaryType === "rating"
			? (summary.data.average as number | null)
			: null;
	const fromText = summary.data.fromText === true;
	return (
		<Card>
			<CardHeader className="flex-row items-start justify-between gap-3">
				<div className="min-w-0 space-y-0.5">
					<CardTitle className="leading-snug">{summary.name}</CardTitle>
					<p className="text-muted-foreground text-xs">
						{countLabel(summary.answeredCount, "answer")}
						{fromText
							? ` ${t("· grouped from free-text answers ({distinctCount} distinct)", { distinctCount: summary.data.distinctCount as number })}`
							: ""}
					</p>
				</div>
				{average === null ? null : <RatingAverageBadge average={average} />}
			</CardHeader>
			<CardContent>
				<SummaryBody summary={summary} />
			</CardContent>
		</Card>
	);
}
