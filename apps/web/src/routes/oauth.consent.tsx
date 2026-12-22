import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import {
	Field,
	FieldDescription,
	FieldLabel,
} from "@StryveForms/ui/components/field";
import {
	RadioGroup,
	RadioGroupItem,
} from "@StryveForms/ui/components/radio-group";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import {
	type FileTextIcon,
	ListChecksIcon,
	PlusSquareIcon,
	ShieldCheckIcon,
	UserIcon,
} from "lucide-react";
import { useState } from "react";
import { z } from "zod";

import AuthShell from "@/components/app/auth/auth-shell";
import { authClient } from "@/lib/auth-client";
import {
	acceptedScopes,
	asksForWrite,
	type ConsentAccess,
	grantedWorkspaces,
} from "@/lib/oauth-consent";
import { useTRPC } from "@/utils/trpc";

/**
 * Plain-language names (and icons) for the OAuth scopes this instance issues.
 * "openid"/"profile" are implementation details, not shown; "mcp:write" is
 * the Access choice below rather than a line in this list.
 */
const SCOPE_DETAILS: Record<
	string,
	{ icon: typeof FileTextIcon; label: string }
> = {
	offline_access: {
		icon: ShieldCheckIcon,
		label: t("Stay connected without you signing in again"),
	},
	"mcp:read": {
		icon: ListChecksIcon,
		label: t("View your workspaces, forms and submissions"),
	},
	"mcp:write": {
		icon: PlusSquareIcon,
		label: t("Create, edit and publish forms on your behalf"),
	},
};

type WorkspaceMode = "all" | "some";

function AccessChoice({
	onChange,
	value,
}: {
	onChange: (value: ConsentAccess) => void;
	value: ConsentAccess;
}) {
	return (
		<div className="space-y-2">
			<p className="font-medium text-sm">{t("Access")}</p>
			<RadioGroup
				aria-label={t("Access")}
				onValueChange={(next) => onChange(next as ConsentAccess)}
				value={value}
			>
				<Field orientation="horizontal">
					<RadioGroupItem id="access-read" value="read" />
					<div className="flex flex-col">
						<FieldLabel htmlFor="access-read">{t("Read only")}</FieldLabel>
						<FieldDescription>
							{t(
								"View workspaces, forms and submissions. Nothing can be changed."
							)}
						</FieldDescription>
					</div>
				</Field>
				<Field orientation="horizontal">
					<RadioGroupItem id="access-write" value="write" />
					<div className="flex flex-col">
						<FieldLabel htmlFor="access-write">{t("Read & write")}</FieldLabel>
						<FieldDescription>
							{t(
								"Also create, edit and publish forms and set up integrations."
							)}
						</FieldDescription>
					</div>
				</Field>
			</RadioGroup>
		</div>
	);
}

function WorkspaceChoice({
	mode,
	onModeChange,
	onToggle,
	selected,
	workspaces,
}: {
	mode: WorkspaceMode;
	onModeChange: (mode: WorkspaceMode) => void;
	onToggle: (id: string, checked: boolean) => void;
	selected: readonly string[];
	workspaces: readonly { id: string; name: string }[];
}) {
	return (
		<div className="space-y-2">
			<p className="font-medium text-sm">{t("Workspaces")}</p>
			<RadioGroup
				aria-label={t("Workspaces")}
				onValueChange={(next) => onModeChange(next as WorkspaceMode)}
				value={mode}
			>
				<Field orientation="horizontal">
					<RadioGroupItem id="workspaces-all" value="all" />
					<div className="flex flex-col">
						<FieldLabel htmlFor="workspaces-all">
							{t("All workspaces")}
						</FieldLabel>
						<FieldDescription>
							{t("Including workspaces you join later.")}
						</FieldDescription>
					</div>
				</Field>
				<Field orientation="horizontal">
					<RadioGroupItem id="workspaces-some" value="some" />
					<div className="flex flex-col">
						<FieldLabel htmlFor="workspaces-some">{t("Only these")}</FieldLabel>
						<FieldDescription>
							{t("The app can't see or change anything in the others.")}
						</FieldDescription>
					</div>
				</Field>
			</RadioGroup>
			{mode === "some" ? (
				<ul className="max-h-48 space-y-2 overflow-y-auto rounded-lg border p-3">
					{workspaces.map((ws) => (
						<li key={ws.id}>
							<label
								className="flex items-center gap-2.5 text-sm"
								htmlFor={`workspace-${ws.id}`}
							>
								<Checkbox
									checked={selected.includes(ws.id)}
									id={`workspace-${ws.id}`}
									onCheckedChange={(checked) =>
										onToggle(ws.id, checked === true)
									}
								/>
								<span className="min-w-0 truncate">{ws.name}</span>
							</label>
						</li>
					))}
				</ul>
			) : null}
		</div>
	);
}

const searchSchema = z.object({
	claims: z.string().optional(),
	client_id: z.string().optional(),
	scope: z.string().optional(),
});

export const Route = createFileRoute("/oauth/consent")({
	component: RouteComponent,
	ssr: false,
	validateSearch: searchSchema,
	beforeLoad: async ({ search }) => {
		const session = await authClient.getSession();
		if (!session.data) {
			const here = `/oauth/consent?${new URLSearchParams(
				search as Record<string, string>
			).toString()}`;
			throw redirect({
				search: { redirect: here },
				to: "/login",
			});
		}
	},
});

function RouteComponent() {
	const { client_id: clientId, scope } = Route.useSearch();
	const { data: session } = authClient.useSession();
	const [decision, setDecision] = useState<"allow" | "deny" | null>(null);
	const [error, setError] = useState<string | null>(null);

	const client = useQuery({
		enabled: Boolean(clientId),
		queryFn: async () => {
			if (!clientId) {
				return null;
			}
			const { data } = await authClient.oauth2.publicClient({
				query: { client_id: clientId },
			});
			return data;
		},
		queryKey: ["oauth-public-client", clientId],
	});

	const requested = (scope ?? "").split(" ").filter(Boolean);
	const writeRequested = asksForWrite(requested);
	const [access, setAccess] = useState<ConsentAccess>("write");
	const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("all");
	const [selectedWorkspaces, setSelectedWorkspaces] = useState<string[]>([]);

	const trpc = useTRPC();
	const workspaces = useQuery(trpc.workspace.list.queryOptions());
	const saveWorkspaces = useMutation(
		trpc.instance.agent.setConnectionWorkspaces.mutationOptions()
	);

	// The access choice covers mcp:write, so it isn't listed again here.
	const scopes = requested
		.filter((s) => s !== "mcp:write" && SCOPE_DETAILS[s])
		.map((s) => SCOPE_DETAILS[s]);
	const granted = grantedWorkspaces(workspaceMode, selectedWorkspaces);

	function toggleWorkspace(id: string, checked: boolean) {
		setSelectedWorkspaces((current) =>
			checked ? [...current, id] : current.filter((w) => w !== id)
		);
	}

	/** Saves the workspace choice; returns an error message, or null when it's saved. */
	async function saveWorkspaceChoice(): Promise<string | null> {
		if (granted === "none") {
			return t("Pick at least one workspace, or allow all of them.");
		}
		if (!clientId) {
			return granted === null
				? null
				: t("This app can't be limited to some workspaces.");
		}
		try {
			await saveWorkspaces.mutateAsync({ clientId, workspaceIds: granted });
			return null;
		} catch (saveError) {
			return saveError instanceof Error
				? saveError.message
				: t("Couldn't save the workspace choice. Try again.");
		}
	}

	async function respond(accept: boolean) {
		setDecision(accept ? "allow" : "deny");
		setError(null);
		// Saved before consenting, so the first token already obeys it.
		const saveError = accept ? await saveWorkspaceChoice() : null;
		if (saveError) {
			setError(saveError);
			setDecision(null);
			return;
		}
		const { error: consentError } = await authClient.oauth2.consent({
			accept,
			...(accept ? { scope: acceptedScopes(requested, access).join(" ") } : {}),
		});
		if (consentError) {
			setError(consentError.message ?? t("Something went wrong. Try again."));
			setDecision(null);
		}
		// On success, better-auth's client plugin redirects the browser back
		// to the client's redirect_uri itself — nothing further to do here.
	}

	const clientName =
		client.data?.client_name || client.data?.client_id || t("This app");

	return (
		<AuthShell showHero={false} size="md">
			<div className="w-full rounded-2xl border bg-card p-6 text-card-foreground shadow-black/5 shadow-xl sm:p-8 dark:shadow-black/40">
				<div className="space-y-5">
					<div className="flex items-start gap-3">
						<span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground">
							<ShieldCheckIcon className="size-5" />
						</span>
						<div className="space-y-0.5">
							<h1 className="font-semibold text-base leading-snug">
								{client.isLoading
									? t("Loading…")
									: t("{clientName} wants to access your account", {
											clientName,
										})}
							</h1>
							{client.data?.client_id ? (
								<p className="text-muted-foreground text-xs">
									{client.data.client_id}
								</p>
							) : null}
						</div>
					</div>

					<div className="space-y-2 rounded-xl bg-muted/50 p-3">
						<p className="text-muted-foreground text-xs">
							{t("This will allow {clientName} to:", { clientName })}
						</p>
						{scopes.length > 0 ? (
							<ul className="space-y-2">
								{scopes.map(({ icon: Icon, label }) => (
									<li className="flex items-center gap-2 text-sm" key={label}>
										<Icon className="size-4 text-muted-foreground" />
										{label}
									</li>
								))}
							</ul>
						) : (
							<p className="text-sm">
								{t("This app is requesting basic access to your account.")}
							</p>
						)}
					</div>

					{writeRequested ? (
						<AccessChoice onChange={setAccess} value={access} />
					) : null}

					{(workspaces.data?.length ?? 0) > 0 ? (
						<WorkspaceChoice
							mode={workspaceMode}
							onModeChange={setWorkspaceMode}
							onToggle={toggleWorkspace}
							selected={selectedWorkspaces}
							workspaces={workspaces.data ?? []}
						/>
					) : null}

					{session?.user ? (
						<div className="flex items-center gap-2 border-t pt-4">
							<span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft font-medium text-primary-soft-foreground text-xs">
								{session.user.name ? (
									session.user.name
										.split(" ")
										.map((part) => part.slice(0, 1))
										.join("")
										.slice(0, 2)
										.toUpperCase()
								) : (
									<UserIcon className="size-4" />
								)}
							</span>
							<p className="min-w-0 truncate text-sm">{session.user.email}</p>
						</div>
					) : null}

					{error ? <p className="text-destructive text-sm">{error}</p> : null}

					<div className="flex gap-2">
						<Button
							className="flex-1"
							disabled={decision !== null}
							onClick={() => respond(false)}
							variant="outline"
						>
							{t("Deny")}
						</Button>
						<Button
							className="flex-1"
							disabled={decision !== null || granted === "none"}
							onClick={() => respond(true)}
						>
							{decision === "allow" ? t("Approving…") : t("Approve")}
						</Button>
					</div>
				</div>
			</div>
		</AuthShell>
	);
}
