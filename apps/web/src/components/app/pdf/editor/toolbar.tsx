import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@StryveForms/ui/components/dropdown-menu";
import { Input } from "@StryveForms/ui/components/input";
import { Link } from "@tanstack/react-router";
import {
	ArrowLeftIcon,
	EyeIcon,
	LanguagesIcon,
	SaveIcon,
	Undo2Icon,
} from "lucide-react";
import { dateLocale } from "@/lib/i18n";
import type { RouterOutputs } from "@/utils/trpc";

type Submission = RouterOutputs["submission"]["list"]["items"][number];

function saveLabel({ dirty, saving }: { dirty: boolean; saving: boolean }) {
	if (saving) {
		return t("Saving…");
	}
	return dirty ? t("Save changes") : t("Saved");
}

/** Top bar: back link, editable name, undo, preview (with a submission picker), save. */
export default function EditorToolbar({
	canUndo,
	dirty,
	formId,
	name,
	onNameChange,
	onOpenLanguages,
	onPreview,
	onSave,
	previewSubmissionId,
	onPreviewSubmissionChange,
	onUndo,
	saving,
	submissions,
}: {
	canUndo: boolean;
	dirty: boolean;
	formId: string;
	name: string;
	onNameChange: (name: string) => void;
	onOpenLanguages: () => void;
	onPreview: () => void;
	onPreviewSubmissionChange: (id: string | null) => void;
	onSave: () => void;
	previewSubmissionId: string | null;
	onUndo: () => void;
	saving: boolean;
	submissions: Submission[];
}) {
	const selectedLabel = previewSubmissionId
		? new Date(
				submissions.find((s) => s.id === previewSubmissionId)?.createdAt ??
					Date.now()
			).toLocaleString(dateLocale())
		: t("Sample data");

	return (
		<div className="flex flex-wrap items-center gap-3 border-b px-4 py-2">
			<Button
				render={<Link params={{ formId }} to="/dashboard/forms/$formId/pdf" />}
				size="icon-sm"
				variant="ghost"
			>
				<ArrowLeftIcon />
			</Button>
			<Input
				className="h-8 max-w-56 border-transparent font-medium shadow-none hover:border-input focus-visible:border-ring"
				onChange={(e) => onNameChange(e.target.value)}
				value={name}
			/>
			<Button
				disabled={!canUndo}
				onClick={onUndo}
				size="icon-sm"
				title={t("Undo")}
				variant="ghost"
			>
				<Undo2Icon />
			</Button>
			<div className="flex-1" />
			<span className="text-muted-foreground text-sm">{t("Preview data")}</span>
			<DropdownMenu>
				<DropdownMenuTrigger render={<Button size="sm" variant="outline" />}>
					{selectedLabel}
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuItem onClick={() => onPreviewSubmissionChange(null)}>
						{t("Sample data")}
					</DropdownMenuItem>
					{submissions.map((submission) => (
						<DropdownMenuItem
							key={submission.id}
							onClick={() => onPreviewSubmissionChange(submission.id)}
						>
							{new Date(submission.createdAt).toLocaleString(dateLocale())}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
			<Button onClick={onOpenLanguages} size="sm" variant="outline">
				<LanguagesIcon /> {t("Languages")}
			</Button>
			<Button onClick={onPreview} size="sm" variant="outline">
				<EyeIcon /> {t("Preview")}
			</Button>
			<Button disabled={!dirty || saving} onClick={onSave} size="sm">
				<SaveIcon /> {saveLabel({ dirty, saving })}
			</Button>
		</div>
	);
}
