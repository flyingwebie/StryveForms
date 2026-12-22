import { t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import { Link } from "@tanstack/react-router";
import { FileTextIcon, InboxIcon, PencilIcon } from "lucide-react";
import type { MouseEvent } from "react";
import FolderMark from "@/components/app/icons/folder-mark";
import StatusBadge from "@/components/app/status-badge";
import { dateLocale } from "@/lib/i18n";
import { countLabel } from "@/lib/labels";

import { FORM_DRAG_MIME } from "../folders/folder-constants";
import type { FolderChip, FormCardSummary } from "./form-card";
import FormMenu from "./form-menu";

const DATE_FORMAT = new Intl.DateTimeFormat(dateLocale(), {
	day: "numeric",
	month: "short",
	year: "numeric",
});
const MAX_BADGE_COUNT = 999;

function formatDate(value: Date | string): string {
	return DATE_FORMAT.format(
		typeof value === "string" ? new Date(value) : value
	);
}

/** "829 submissions. Last submission on Dec 2, 2026" — or when it was last edited. */
function activityLine(form: FormCardSummary): string {
	const count = countLabel(form.submissionsCount, "submission");
	if (form.lastSubmissionAt) {
		return t("{count}. Last submission on {lastSubmissionAt}", {
			count,
			lastSubmissionAt: formatDate(form.lastSubmissionAt),
		});
	}
	return t("{count}. Last edited on {updatedAt}", {
		count,
		updatedAt: formatDate(form.updatedAt),
	});
}

/**
 * One form as a compact row: a tinted icon with the submission count, the
 * title with its folder and tags, a one-line activity summary, and quick
 * "Edit form" / "Submissions" actions that appear on hover.
 */
export default function FormListRow({
	dragIds,
	folder,
	form,
	onToggleSelect,
	selected,
	workspaceId,
	workspaces,
}: {
	dragIds: string[];
	folder?: FolderChip | null;
	form: FormCardSummary;
	onToggleSelect: (event: MouseEvent) => void;
	selected: boolean;
	workspaceId: string;
	workspaces: { id: string; name: string }[];
}) {
	const count =
		form.submissionsCount > MAX_BADGE_COUNT
			? `${MAX_BADGE_COUNT}+`
			: String(form.submissionsCount);

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: same as above — drag-and-drop has no semantic element
		<li
			className="group flex items-center gap-3 rounded-xl border border-transparent px-3 py-3 transition-colors hover:border-border hover:bg-card data-[selected=true]:border-primary/40 data-[selected=true]:bg-primary-soft/40"
			data-selected={selected}
			draggable
			onDragStart={(event) => {
				event.dataTransfer.setData(
					FORM_DRAG_MIME,
					JSON.stringify(dragIds.includes(form.id) ? dragIds : [form.id])
				);
			}}
		>
			<button
				aria-label={
					selected
						? t("Deselect {title}", { title: form.title })
						: t("Select {title}", { title: form.title })
				}
				className="shrink-0 rounded-sm p-0.5"
				onClick={onToggleSelect}
				type="button"
			>
				<Checkbox checked={selected} />
			</button>

			<Link
				aria-hidden="true"
				className="relative shrink-0"
				params={{ formId: form.id }}
				tabIndex={-1}
				to="/dashboard/forms/$formId"
			>
				<span
					className="flex size-10 items-center justify-center rounded-lg text-white shadow-xs"
					style={{ backgroundColor: form.color }}
				>
					{form.logoPicture ? (
						<img
							alt=""
							className="size-7 rounded-md bg-white/90 object-contain p-0.5"
							height={28}
							loading="lazy"
							src={form.logoPicture}
							width={28}
						/>
					) : (
						<FileTextIcon className="size-5" />
					)}
				</span>
				{form.submissionsCount > 0 ? (
					<span className="absolute -top-1.5 -right-2 min-w-5 rounded-full bg-destructive px-1 text-center font-semibold text-[10px] text-white leading-4 ring-2 ring-background">
						{count}
					</span>
				) : null}
			</Link>

			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
					<Link
						className="min-w-0 truncate font-medium text-[15px] hover:underline"
						params={{ formId: form.id }}
						to="/dashboard/forms/$formId"
					>
						{form.title}
					</Link>
					{folder ? (
						<Badge className="gap-1" variant="outline">
							<FolderMark color={folder.color} icon={folder.icon} />
							{folder.name}
						</Badge>
					) : null}
					{(form.tags ?? []).map((tag) => (
						<Badge key={tag} variant="soft">
							{tag}
						</Badge>
					))}
				</div>
				<p className="truncate text-muted-foreground text-xs">
					{activityLine(form)}
				</p>
			</div>

			<div className="hidden shrink-0 sm:block">
				<StatusBadge availability={form.availability} />
			</div>

			<div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
				<Button
					className="hidden md:inline-flex"
					render={<Link params={{ formId: form.id }} to="/editor/$formId" />}
					size="sm"
					variant="ghost"
				>
					<PencilIcon /> {t("Edit form")}
				</Button>
				<Button
					className="hidden md:inline-flex"
					render={
						<Link params={{ formId: form.id }} to="/dashboard/forms/$formId" />
					}
					size="sm"
					variant="ghost"
				>
					<InboxIcon /> {t("Submissions")}
				</Button>
				<FormMenu
					form={form}
					workspaceId={workspaceId}
					workspaces={workspaces}
				/>
			</div>
		</li>
	);
}
