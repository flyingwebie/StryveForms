import { t } from "@StryveForms/i18n/t";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@StryveForms/ui/components/dropdown-menu";
import {
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
} from "@StryveForms/ui/components/sidebar";
import { useNavigate } from "@tanstack/react-router";
import {
	CheckIcon,
	ChevronsUpDownIcon,
	PlusIcon,
	UploadIcon,
} from "lucide-react";
import { useState } from "react";
import EntityIcon from "@/components/app/icons/entity-icon";
import { useInstance } from "@/lib/instance";
import { roleLabel } from "@/lib/labels";
import type { WorkspaceSummary } from "@/lib/workspace";

import CreateWorkspaceDialog from "./create-workspace-dialog";

export default function WorkspaceSwitcher({
	activeWorkspace,
	setWorkspaceId,
	workspaces,
}: {
	activeWorkspace: WorkspaceSummary | null;
	setWorkspaceId: (id: string) => void;
	workspaces: WorkspaceSummary[];
}) {
	const [createOpen, setCreateOpen] = useState(false);
	const instance = useInstance();
	const fallbackColor = instance?.primaryColor;
	const navigate = useNavigate();

	return (
		<SidebarMenu>
			<SidebarMenuItem>
				<DropdownMenu>
					<DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
						<span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-background text-base shadow-xs ring-1 ring-sidebar-border">
							<EntityIcon
								color={activeWorkspace?.brandColor ?? fallbackColor}
								fallback="📝"
								icon={activeWorkspace?.icon}
								size={16}
							/>
						</span>
						<div className="flex min-w-0 flex-col">
							<span className="truncate font-semibold">
								{activeWorkspace?.name ?? t("Select workspace")}
							</span>
							<span className="truncate text-muted-foreground text-xs">
								{activeWorkspace
									? t(
											"{role} · {formsCount, plural, one {# form} other {# forms}}",
											{
												role: roleLabel(activeWorkspace.role),
												formsCount: activeWorkspace.formsCount,
											}
										)
									: ""}
							</span>
						</div>
						<ChevronsUpDownIcon className="ml-auto text-muted-foreground" />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start" className="w-64">
						<DropdownMenuGroup>
							<DropdownMenuLabel>{t("Workspaces")}</DropdownMenuLabel>
							{workspaces.map((workspace) => (
								<DropdownMenuItem
									key={workspace.id}
									onClick={() => setWorkspaceId(workspace.id)}
								>
									<span className="flex size-5 shrink-0 items-center justify-center text-sm">
										<EntityIcon
											color={workspace.brandColor ?? fallbackColor}
											fallback="📝"
											icon={workspace.icon}
											size={14}
										/>
									</span>
									<span className="flex min-w-0 flex-1 flex-col">
										<span className="truncate">{workspace.name}</span>
										<span className="text-muted-foreground text-xs">
											{t(
												"{role} · {formsCount, plural, one {# form} other {# forms}}",
												{
													role: roleLabel(workspace.role),
													formsCount: workspace.formsCount,
												}
											)}
										</span>
									</span>
									{workspace.id === activeWorkspace?.id ? (
										<CheckIcon className="size-4 shrink-0" />
									) : null}
								</DropdownMenuItem>
							))}
						</DropdownMenuGroup>
						<DropdownMenuSeparator />
						<DropdownMenuItem onClick={() => setCreateOpen(true)}>
							<PlusIcon /> {t("New workspace")}
						</DropdownMenuItem>
						<DropdownMenuItem
							onClick={() =>
								navigate({
									search: { source: "stryveforms", tab: "import" },
									to: "/dashboard/settings",
								})
							}
						>
							<UploadIcon /> {t("Import a workspace")}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</SidebarMenuItem>
			<CreateWorkspaceDialog
				onCreated={setWorkspaceId}
				onOpenChange={setCreateOpen}
				open={createOpen}
			/>
		</SidebarMenu>
	);
}
