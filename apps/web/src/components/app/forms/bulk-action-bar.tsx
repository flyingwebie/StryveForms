import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@StryveForms/ui/components/dropdown-menu";
import { Separator } from "@StryveForms/ui/components/separator";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	CopyIcon,
	EyeOffIcon,
	FolderInputIcon,
	FolderMinusIcon,
	TagIcon,
	Trash2Icon,
	UploadIcon,
	XIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import ConfirmDialog from "@/components/app/confirm-dialog";
import FormTagsDialog, {
	type TaggableForm,
} from "@/components/app/forms/form-tags-dialog";
import FolderMark from "@/components/app/icons/folder-mark";
import { useTRPC } from "@/utils/trpc";

/**
 * Floating action bar shown while one or more forms are selected: move,
 * publish/draft, duplicate, move to workspace, or delete them in bulk.
 */
export default function BulkActionBar({
	onClear,
	selectedForms,
	selectedIds,
	workspaceId,
	workspaces,
}: {
	onClear: () => void;
	/** The selected forms' current tags, for the "Tags" action. */
	selectedForms: TaggableForm[];
	selectedIds: string[];
	workspaceId: string;
	workspaces: { id: string; name: string }[];
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [tagsOpen, setTagsOpen] = useState(false);

	const foldersQuery = useQuery(
		trpc.folder.list.queryOptions({ workspaceId, kind: "form" })
	);

	const invalidate = async () => {
		await queryClient.invalidateQueries({
			queryKey: trpc.form.list.queryKey(),
		});
		await queryClient.invalidateQueries({
			queryKey: trpc.folder.list.queryKey({ workspaceId, kind: "form" }),
		});
	};

	const moveToFolder = useMutation(
		trpc.form.moveToFolder.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await invalidate();
				toast.success(
					t("Moved {count, plural, one {# form} other {# forms}}", {
						count: selectedIds.length,
					})
				);
				onClear();
			},
		})
	);
	const setStatus = useMutation(
		trpc.form.setStatus.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await invalidate();
				toast.success(t("Status updated"));
				onClear();
			},
		})
	);
	const bulkDuplicate = useMutation(
		trpc.form.bulkDuplicate.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await invalidate();
				toast.success(
					t("Duplicated {count, plural, one {# form} other {# forms}}", {
						count: selectedIds.length,
					})
				);
				onClear();
			},
		})
	);
	const bulkMoveToWorkspace = useMutation(
		trpc.form.bulkMoveToWorkspace.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await invalidate();
				toast.success(t("Moved to workspace"));
				onClear();
			},
		})
	);
	const bulkDelete = useMutation(
		trpc.form.bulkDelete.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await invalidate();
				toast.success(
					t("Deleted {count, plural, one {# form} other {# forms}}", {
						count: selectedIds.length,
					})
				);
				setDeleteOpen(false);
				onClear();
			},
		})
	);

	const folders = foldersQuery.data ?? [];
	const otherWorkspaces = workspaces.filter((w) => w.id !== workspaceId);
	const pending =
		moveToFolder.isPending ||
		setStatus.isPending ||
		bulkDuplicate.isPending ||
		bulkMoveToWorkspace.isPending;

	return (
		<>
			<div className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-foreground px-2 py-1.5 text-background shadow-lg">
				<span className="px-2 font-medium text-sm">
					{t("{count} selected", { count: selectedIds.length })}
				</span>
				<Separator className="h-5 bg-background/20" orientation="vertical" />

				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								className="text-background hover:bg-background/10 hover:text-background"
								disabled={pending}
								size="sm"
								variant="ghost"
							/>
						}
					>
						<FolderInputIcon /> {t("Folder")}
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start">
						<DropdownMenuItem
							onClick={() =>
								moveToFolder.mutate({ ids: selectedIds, folderId: null })
							}
						>
							<FolderMinusIcon /> {t("No folder")}
						</DropdownMenuItem>
						{folders.map((folder) => (
							<DropdownMenuItem
								key={folder.id}
								onClick={() =>
									moveToFolder.mutate({ ids: selectedIds, folderId: folder.id })
								}
							>
								<FolderMark color={folder.color} icon={folder.icon} />
								{folder.name}
							</DropdownMenuItem>
						))}
					</DropdownMenuContent>
				</DropdownMenu>

				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								className="text-background hover:bg-background/10 hover:text-background"
								disabled={pending}
								size="sm"
								variant="ghost"
							/>
						}
					>
						<UploadIcon /> {t("Status")}
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start">
						<DropdownMenuItem
							onClick={() =>
								setStatus.mutate({ ids: selectedIds, visibility: "public" })
							}
						>
							<UploadIcon /> {t("Publish")}
						</DropdownMenuItem>
						<DropdownMenuItem
							onClick={() =>
								setStatus.mutate({ ids: selectedIds, visibility: "draft" })
							}
						>
							<EyeOffIcon /> {t("Mark as draft")}
						</DropdownMenuItem>
						<DropdownMenuItem
							onClick={() =>
								setStatus.mutate({ ids: selectedIds, visibility: "closed" })
							}
						>
							{t("Close")}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>

				<Button
					className="text-background hover:bg-background/10 hover:text-background"
					disabled={pending}
					onClick={() => setTagsOpen(true)}
					size="sm"
					variant="ghost"
				>
					<TagIcon /> {t("Tags")}
				</Button>

				<Button
					className="text-background hover:bg-background/10 hover:text-background"
					disabled={pending}
					onClick={() => bulkDuplicate.mutate({ ids: selectedIds })}
					size="sm"
					variant="ghost"
				>
					<CopyIcon /> {t("Duplicate")}
				</Button>

				{otherWorkspaces.length > 0 ? (
					<DropdownMenu>
						<DropdownMenuTrigger
							render={
								<Button
									className="text-background hover:bg-background/10 hover:text-background"
									disabled={pending}
									size="sm"
									variant="ghost"
								/>
							}
						>
							<FolderInputIcon /> {t("Move to workspace")}
						</DropdownMenuTrigger>
						<DropdownMenuContent align="start">
							{otherWorkspaces.map((workspace) => (
								<DropdownMenuItem
									key={workspace.id}
									onClick={() =>
										bulkMoveToWorkspace.mutate({
											ids: selectedIds,
											workspaceId: workspace.id,
										})
									}
								>
									{workspace.name}
								</DropdownMenuItem>
							))}
						</DropdownMenuContent>
					</DropdownMenu>
				) : null}

				<Separator className="h-5 bg-background/20" orientation="vertical" />
				<Button
					className="text-destructive hover:bg-background/10 hover:text-destructive"
					onClick={() => setDeleteOpen(true)}
					size="sm"
					variant="ghost"
				>
					<Trash2Icon /> {t("Delete")}
				</Button>
				<Button
					aria-label={t("Clear selection")}
					className="text-background hover:bg-background/10 hover:text-background"
					onClick={onClear}
					size="icon-sm"
					variant="ghost"
				>
					<XIcon />
				</Button>
			</div>
			<FormTagsDialog
				forms={selectedForms}
				onOpenChange={setTagsOpen}
				open={tagsOpen}
				workspaceId={workspaceId}
			/>
			<ConfirmDialog
				confirmIcon={<Trash2Icon />}
				confirmLabel={t("Delete forms")}
				description={t(
					"This hides {count, plural, one {# form} other {# forms}} and their submissions. This can't be undone from here.",
					{ count: selectedIds.length }
				)}
				loading={bulkDelete.isPending}
				onConfirm={() => bulkDelete.mutate({ ids: selectedIds })}
				onOpenChange={setDeleteOpen}
				open={deleteOpen}
				title={t("Delete {count, plural, one {# form} other {# forms}}?", {
					count: selectedIds.length,
				})}
			/>
		</>
	);
}
