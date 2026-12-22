import { t, tr } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@StryveForms/ui/components/card";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@StryveForms/ui/components/collapsible";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import {
	BarChart3Icon,
	ChevronDownIcon,
	HashIcon,
	MessageSquareTextIcon,
	ShieldIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import FieldSummaryCard, {
	type FieldSummary,
	type SummarySection,
} from "@/components/app/submissions/field-summary-card";
import { dateLocale } from "@/lib/i18n";
import { countLabel } from "@/lib/labels";
import { useTRPC } from "@/utils/trpc";

export const Route = createFileRoute("/_auth/dashboard/forms/$formId/summary")({
	component: RouteComponent,
});

const SKELETON_IDS = ["sm-1", "sm-2", "sm-3", "sm-4"];
/** Open-ended cards show this many answers until expanded. */
const OPEN_PREVIEW = 3;

const SECTIONS: {
	description: string;
	icon: typeof BarChart3Icon;
	id: SummarySection;
	title: string;
}[] = [
	{
		description: t(
			"Questions where respondents share a few answers — choices, ratings, yes/no, and free text that keeps repeating."
		),
		icon: BarChart3Icon,
		id: "charts",
		title: t("Charts"),
	},
	{
		description: t("Averages and ranges for number, scale and date questions."),
		icon: HashIcon,
		id: "numbers",
		title: t("Numbers & dates"),
	},
	{
		description: t("Free-text answers, most recent first."),
		icon: MessageSquareTextIcon,
		id: "open",
		title: t("Open-ended answers"),
	},
];

function groupBySection(fields: FieldSummary[]) {
	const groups: Record<SummarySection, FieldSummary[]> = {
		charts: [],
		numbers: [],
		open: [],
		personal: [],
	};
	for (const field of fields) {
		groups[field.section ?? "open"].push(field);
	}
	return groups;
}

function SectionHeading({
	count,
	description,
	icon: Icon,
	title,
}: {
	count: number;
	description: string;
	icon: typeof BarChart3Icon;
	title: string;
}) {
	return (
		<div className="flex items-start gap-3">
			<span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft">
				<Icon className="size-4 text-primary-soft-foreground" />
			</span>
			<div className="space-y-0.5">
				<h2 className="font-semibold text-base">
					{title}{" "}
					<span className="font-normal text-muted-foreground text-sm">
						{count}
					</span>
				</h2>
				<p className="text-muted-foreground text-sm">{description}</p>
			</div>
		</div>
	);
}

/** A free-text question: a few recent answers, expandable, linking to the full list. */
function OpenAnswersCard({
	formId,
	summary,
}: {
	formId: string;
	summary: FieldSummary;
}) {
	const [expanded, setExpanded] = useState(false);
	const values = (summary.data.values as string[] | undefined) ?? [];
	const total = (summary.data.total as number | undefined) ?? 0;
	const shown = expanded ? values : values.slice(0, OPEN_PREVIEW);
	return (
		<Card>
			<CardHeader className="flex-row items-start justify-between gap-3">
				<div className="min-w-0 space-y-0.5">
					<CardTitle className="leading-snug">{summary.name}</CardTitle>
					<p className="text-muted-foreground text-xs">
						{countLabel(total, "answer")}
					</p>
				</div>
			</CardHeader>
			<CardContent className="space-y-2">
				{shown.length === 0 ? (
					<p className="text-muted-foreground text-sm">{t("No answers yet")}</p>
				) : (
					<ul className="space-y-1.5">
						{shown.map((value, index) => (
							<li
								className="line-clamp-3 rounded-lg bg-muted px-3 py-2 text-sm"
								// Answers can repeat, so the index keeps keys unique.
								// biome-ignore lint/suspicious/noArrayIndexKey: static list of sample answers
								key={`${index}-${value}`}
							>
								{value}
							</li>
						))}
					</ul>
				)}
				<div className="flex flex-wrap items-center gap-2">
					{values.length > OPEN_PREVIEW ? (
						<Button
							onClick={() => setExpanded((was) => !was)}
							size="sm"
							variant="ghost"
						>
							{expanded
								? t("Show fewer")
								: t("Show {count} recent", { count: values.length })}
						</Button>
					) : null}
					{total > shown.length ? (
						<Button
							render={
								<Link params={{ formId }} to="/dashboard/forms/$formId" />
							}
							size="sm"
							variant="ghost"
						>
							{t("All {total} in Submissions", {
								total: total.toLocaleString(dateLocale()),
							})}
						</Button>
					) : null}
				</div>
			</CardContent>
		</Card>
	);
}

/** Names, emails, phones, files…: counted only, collapsed by default. */
function PersonalSection({ fields }: { fields: FieldSummary[] }) {
	return (
		<Collapsible className="rounded-xl border border-border">
			<CollapsibleTrigger className="group flex w-full items-center gap-3 p-4 text-left">
				<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
					<ShieldIcon className="size-4 text-muted-foreground" />
				</span>
				<span className="flex-1 space-y-0.5">
					<span className="block font-semibold text-base">
						{tr("Personal details <0>{count}</0>", {
							0: (text) => (
								<span className="font-normal text-muted-foreground text-sm">
									{text}
								</span>
							),
							count: fields.length,
						})}
					</span>
					<span className="block text-muted-foreground text-sm">
						{t(
							"Names, contact details, files and signatures are left out of the summary. Only how many people answered is shown here."
						)}
					</span>
				</span>
				<ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-data-[panel-open]:rotate-180" />
			</CollapsibleTrigger>
			<CollapsibleContent>
				<ul className="divide-y divide-border border-border border-t">
					{fields.map((field) => (
						<li
							className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
							key={field.id}
						>
							<span className="min-w-0 truncate">{field.name}</span>
							<Badge variant="neutral">
								{t("{answeredCount} answered", {
									answeredCount: field.answeredCount.toLocaleString(
										dateLocale()
									),
								})}
							</Badge>
						</li>
					))}
				</ul>
			</CollapsibleContent>
		</Collapsible>
	);
}

function SectionGrid({
	children,
	wide,
}: {
	children: ReactNode;
	wide?: boolean;
}) {
	return (
		<div
			className={`grid gap-4 ${wide ? "lg:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}
		>
			{children}
		</div>
	);
}

function RouteComponent() {
	const { formId } = Route.useParams();
	const trpc = useTRPC();
	const summary = useQuery(trpc.stats.summary.queryOptions({ formId }));
	const formQuery = useQuery(trpc.form.get.queryOptions({ id: formId }));

	// biome-ignore lint/suspicious/noUnnecessaryConditions: isPending is a runtime query-status flag
	if (summary.isPending) {
		return (
			<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{SKELETON_IDS.map((id) => (
					<Skeleton className="h-48 w-full" key={id} />
				))}
			</div>
		);
	}

	const fields = (summary.data?.fields ?? []) as FieldSummary[];

	if (fields.length === 0) {
		return (
			<div className="flex flex-col items-center gap-3 rounded-xl border border-border py-16 text-center">
				<span className="flex size-12 items-center justify-center rounded-full bg-primary-soft">
					<BarChart3Icon className="size-5 text-primary-soft-foreground" />
				</span>
				<div className="space-y-1">
					<p className="font-medium text-sm">
						{t("No fields to summarize yet")}
					</p>
					<p className="text-muted-foreground text-sm">
						{t(
							"Once your form collects answers, each question's summary shows up here."
						)}
					</p>
				</div>
			</div>
		);
	}

	const groups = groupBySection(fields);
	const total = summary.data?.totalSubmissions ?? 0;
	const updatedAt = formQuery.data ? new Date(formQuery.data.updatedAt) : null;

	return (
		<div className="space-y-8">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
				<p className="text-[13px] text-subtle-foreground">
					{summary.data?.isLimited
						? t(
								"Based on the most recent {total, plural, one {# completed submission} other {# completed submissions}}.",
								{ total }
							)
						: t(
								"Based on {total, plural, one {# completed submission} other {# completed submissions}}.",
								{ total }
							)}
					{updatedAt && !Number.isNaN(updatedAt.getTime()) ? (
						<>
							{" "}
							{t("Form updated {updatedAt}.", {
								updatedAt: formatDistanceToNow(updatedAt, { addSuffix: true }),
							})}
						</>
					) : null}
				</p>
				<nav
					aria-label={t("Summary sections")}
					className="flex flex-wrap gap-1.5"
				>
					{SECTIONS.filter((s) => groups[s.id].length > 0).map((s) => (
						<a href={`#summary-${s.id}`} key={s.id}>
							<Badge variant="outline">
								{s.title} · {groups[s.id].length}
							</Badge>
						</a>
					))}
					{groups.personal.length > 0 ? (
						<a href="#summary-personal">
							<Badge variant="outline">
								{t("Personal · {count}", { count: groups.personal.length })}
							</Badge>
						</a>
					) : null}
				</nav>
			</div>

			{SECTIONS.map((section) => {
				const items = groups[section.id];
				if (items.length === 0) {
					return null;
				}
				return (
					<section
						className="scroll-mt-6 space-y-4"
						id={`summary-${section.id}`}
						key={section.id}
					>
						<SectionHeading
							count={items.length}
							description={section.description}
							icon={section.icon}
							title={section.title}
						/>
						<SectionGrid wide={section.id !== "numbers"}>
							{items.map((field) =>
								section.id === "open" ? (
									<OpenAnswersCard
										formId={formId}
										key={field.id}
										summary={field}
									/>
								) : (
									<FieldSummaryCard key={field.id} summary={field} />
								)
							)}
						</SectionGrid>
					</section>
				);
			})}

			{groups.personal.length > 0 ? (
				<section className="scroll-mt-6" id="summary-personal">
					<PersonalSection fields={groups.personal} />
				</section>
			) : null}
		</div>
	);
}
