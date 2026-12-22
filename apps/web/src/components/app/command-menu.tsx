import { t, tr } from "@StryveForms/i18n/t";
import {
	Command,
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandSeparator,
	CommandShortcut,
} from "@StryveForms/ui/components/command";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
	CheckIcon,
	FileTextIcon,
	LayoutTemplateIcon,
	MonitorIcon,
	MoonIcon,
	PlusIcon,
	SettingsIcon,
	ShieldIcon,
	SunIcon,
	UploadCloudIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useState } from "react";

import EntityIcon from "@/components/app/icons/entity-icon";
import { authClient } from "@/lib/auth-client";
import type { WorkspaceSummary } from "@/lib/workspace";
import { useTRPC } from "@/utils/trpc";

/** Global ⌘K palette: search forms, jump to sections, switch workspace, toggle theme. */
export default function CommandMenu({
	activeWorkspaceId,
	onNewForm,
	onOpenChange,
	open,
	setWorkspaceId,
	workspaces,
}: {
	activeWorkspaceId: string | null;
	onNewForm: () => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	setWorkspaceId: (id: string) => void;
	workspaces: WorkspaceSummary[];
}) {
	const trpc = useTRPC();
	const navigate = useNavigate();
	const { setTheme } = useTheme();
	const { data: session } = authClient.useSession();
	const isAdmin = Boolean(session?.user.isAdmin);
	const [search, setSearch] = useState("");

	const formsQuery = useQuery({
		...trpc.form.list.queryOptions({
			search: search || undefined,
			workspaceId: activeWorkspaceId ?? "",
		}),
		enabled: Boolean(activeWorkspaceId) && open,
	});

	const goToForm = (formId: string) => {
		onOpenChange(false);
		navigate({ params: { formId }, to: "/dashboard/forms/$formId" });
	};

	const goTo = (
		to: "/dashboard/admin" | "/dashboard/settings" | "/dashboard/templates"
	) => {
		onOpenChange(false);
		navigate({ to });
	};

	const goToImport = (source: "opnform" | "jotform" | "stryveforms") => {
		onOpenChange(false);
		navigate({ search: { source, tab: "import" }, to: "/dashboard/settings" });
	};

	return (
		<CommandDialog
			description={t("Search forms, jump to a section, or run a command.")}
			onOpenChange={(next) => {
				onOpenChange(next);
				if (!next) {
					setSearch("");
				}
			}}
			open={open}
			title={t("Command palette")}
		>
			<Command shouldFilter={false}>
				<CommandInput
					onValueChange={setSearch}
					placeholder={t("Search forms or run a command…")}
					value={search}
				/>
				<CommandList>
					<CommandEmpty>{t("No results found.")}</CommandEmpty>

					{(formsQuery.data ?? []).length > 0 ? (
						<CommandGroup heading={t("Forms")}>
							{(formsQuery.data ?? []).slice(0, 8).map((form) => (
								<CommandItem
									key={form.id}
									onSelect={() => goToForm(form.id)}
									value={form.title}
								>
									<FileTextIcon /> {form.title}
								</CommandItem>
							))}
						</CommandGroup>
					) : null}

					<CommandSeparator />

					<CommandGroup heading={t("Actions")}>
						<CommandItem onSelect={onNewForm} value="new form create">
							<PlusIcon /> {t("New form")}
						</CommandItem>
						<CommandItem
							onSelect={() => goTo("/dashboard/templates")}
							value="templates"
						>
							<LayoutTemplateIcon /> {t("Browse templates")}
						</CommandItem>
						<CommandItem
							onSelect={() => goToImport("opnform")}
							value="import opnform migrate"
						>
							<UploadCloudIcon /> {t("Import from OpnForm")}
						</CommandItem>
						<CommandItem
							onSelect={() => goToImport("jotform")}
							value="import jotform migrate"
						>
							<UploadCloudIcon /> {t("Import from JotForm")}
						</CommandItem>
						<CommandItem
							onSelect={() => goToImport("stryveforms")}
							value="import workspace stryveforms backup restore"
						>
							<UploadCloudIcon /> {t("Import a workspace")}
						</CommandItem>
						<CommandItem
							onSelect={() => goTo("/dashboard/settings")}
							value="settings"
						>
							<SettingsIcon /> {t("Settings")}
						</CommandItem>
						{isAdmin ? (
							<CommandItem
								onSelect={() => goTo("/dashboard/admin")}
								value="admin"
							>
								<ShieldIcon /> {t("Admin")}
							</CommandItem>
						) : null}
					</CommandGroup>

					{workspaces.length > 1 ? (
						<>
							<CommandSeparator />
							<CommandGroup heading={t("Switch workspace")}>
								{workspaces.map((workspace) => (
									<CommandItem
										key={workspace.id}
										onSelect={() => {
											setWorkspaceId(workspace.id);
											onOpenChange(false);
										}}
										value={`workspace ${workspace.name}`}
									>
										<span className="flex size-4 shrink-0 items-center justify-center text-sm">
											<EntityIcon
												fallback="📝"
												icon={workspace.icon}
												size={14}
											/>
										</span>
										{workspace.name}
										{workspace.id === activeWorkspaceId ? (
											<CheckIcon className="ml-auto" />
										) : null}
									</CommandItem>
								))}
							</CommandGroup>
						</>
					) : null}

					<CommandSeparator />
					<CommandGroup heading={t("Theme")}>
						<CommandItem onSelect={() => setTheme("light")} value="theme light">
							<SunIcon /> {t("Light")}
							<CommandShortcut>L</CommandShortcut>
						</CommandItem>
						<CommandItem onSelect={() => setTheme("dark")} value="theme dark">
							<MoonIcon /> {t("Dark")}
							<CommandShortcut>D</CommandShortcut>
						</CommandItem>
						<CommandItem
							onSelect={() => setTheme("system")}
							value="theme system"
						>
							<MonitorIcon /> {t("System")}
						</CommandItem>
					</CommandGroup>
				</CommandList>
				<div className="flex items-center gap-3 border-border border-t px-3 py-2 text-subtle-foreground text-xs">
					<span className="flex items-center gap-1">
						{tr("<0>↑↓</0>Navigate", {
							0: (text) => (
								<kbd className="rounded border border-border bg-muted px-1 font-sans">
									{text}
								</kbd>
							),
						})}
					</span>
					<span className="flex items-center gap-1">
						{tr("<0>↵</0>Select", {
							0: (text) => (
								<kbd className="rounded border border-border bg-muted px-1 font-sans">
									{text}
								</kbd>
							),
						})}
					</span>
					<span className="flex items-center gap-1">
						{tr("<0>esc</0>Close", {
							0: (text) => (
								<kbd className="rounded border border-border bg-muted px-1 font-sans">
									{text}
								</kbd>
							),
						})}
					</span>
				</div>
			</Command>
		</CommandDialog>
	);
}
