import type { FormAvailability } from "@StryveForms/forms/availability";
import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import { Link } from "@tanstack/react-router";
import type { MouseEvent } from "react";

import FolderMark from "@/components/app/icons/folder-mark";
import StatusBadge from "@/components/app/status-badge";

import { FORM_DRAG_MIME } from "../folders/folder-constants";
import FormMenu, { type FormMenuTarget } from "./form-menu";
import { FormThumbnail } from "./form-thumbnail";
import { formatRelativeTime } from "./format";

export interface FormCardSummary extends FormMenuTarget {
	availability: FormAvailability;
	closesAt: Date | string | null;
	color: string;
	coverPicture?: string | null;
	folderId?: string | null;
	isClosed: boolean;
	/** When the latest completed submission arrived, if any. */
	lastSubmissionAt?: Date | string | null;
	logoPicture?: string | null;
	properties?: FormField[];
	submissionsCount: number;
	tags?: string[] | null;
	updatedAt: Date | string;
	viewsCount: number;
}

export interface FolderChip {
	color: string | null;
	icon: string | null;
	name: string;
}

export default function FormCard({
	dragIds,
	folder,
	form,
	onToggleSelect,
	selected,
	workspaceId,
	workspaces,
}: {
	/** The ids to carry in the drag payload when this card (already selected) is dragged. */
	dragIds: string[];
	folder?: FolderChip | null;
	form: FormCardSummary;
	onToggleSelect: (event: MouseEvent) => void;
	selected: boolean;
	workspaceId: string;
	workspaces: { id: string; name: string }[];
}) {
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: draggable card container; the checkbox, title and menu inside are the real interactive elements
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: same as above — drag-and-drop has no semantic element
		<div
			className="group relative flex flex-col gap-3 overflow-hidden rounded-xl border border-border bg-card transition-all duration-150 focus-within:ring-2 focus-within:ring-ring hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-md data-[selected=true]:ring-2 data-[selected=true]:ring-primary"
			data-selected={selected}
			draggable
			onDragStart={(event) => {
				event.dataTransfer.setData(
					FORM_DRAG_MIME,
					JSON.stringify(dragIds.includes(form.id) ? dragIds : [form.id])
				);
			}}
		>
			<span
				aria-hidden="true"
				className="absolute inset-x-0 top-0 z-10 h-1"
				style={{ backgroundColor: form.color }}
			/>

			<button
				aria-label={
					selected
						? t("Deselect {title}", { title: form.title })
						: t("Select {title}", { title: form.title })
				}
				className="absolute top-3 left-2 z-10 rounded-sm bg-background/80 p-0.5 opacity-100 backdrop-blur-sm transition-opacity sm:opacity-0 sm:data-[selected=true]:opacity-100 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
				data-selected={selected}
				onClick={onToggleSelect}
				type="button"
			>
				<Checkbox checked={selected} />
			</button>

			<Link
				params={{ formId: form.id }}
				tabIndex={-1}
				to="/dashboard/forms/$formId"
			>
				<FormThumbnail
					className="h-28 w-full"
					color={form.color}
					coverPicture={form.coverPicture}
					logoPicture={form.logoPicture}
				/>
			</Link>

			<div className="flex flex-1 flex-col gap-2 px-4 pb-4">
				<div className="flex items-start justify-between gap-2">
					<Link
						className="min-w-0 flex-1 truncate font-medium hover:underline"
						params={{ formId: form.id }}
						to="/dashboard/forms/$formId"
					>
						{form.title}
					</Link>
					<div className="opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
						<FormMenu
							form={form}
							workspaceId={workspaceId}
							workspaces={workspaces}
						/>
					</div>
				</div>

				<div className="flex flex-wrap items-center gap-1.5">
					<StatusBadge availability={form.availability} />
					{folder ? (
						<Badge className="gap-1" variant="outline">
							<FolderMark color={folder.color} icon={folder.icon} />
							{folder.name}
						</Badge>
					) : null}
				</div>

				<div className="mt-auto flex flex-col gap-0.5 text-subtle-foreground text-xs">
					<span>
						{t("{submissionsCount} submissions · {viewsCount} views", {
							submissionsCount: form.submissionsCount,
							viewsCount: form.viewsCount,
						})}
					</span>
					<span>
						{t("Updated {updatedAt}", {
							updatedAt: formatRelativeTime(form.updatedAt),
						})}
					</span>
				</div>
			</div>
		</div>
	);
}
