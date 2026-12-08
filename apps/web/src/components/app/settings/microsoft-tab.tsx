import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@StryveForms/ui/components/alert";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@StryveForms/ui/components/collapsible";
import { Input } from "@StryveForms/ui/components/input";
import { cn } from "@StryveForms/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import {
	CheckIcon,
	ChevronDownIcon,
	CopyIcon,
	ExternalLinkIcon,
	LogInIcon,
	TriangleAlertIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";

import ConfirmDialog from "@/components/app/confirm-dialog";
import {
	SettingsFooter,
	SettingsRow,
	SettingsSection,
} from "@/components/app/settings-shell";
import { apiBase } from "@/lib/api-url";
import { formatTrpcError } from "@/lib/format-trpc-error";
import type { WorkspaceSummary } from "@/lib/workspace";
import { useTRPC } from "@/utils/trpc";

const ENTRA_APP_REGISTRATIONS =
	"https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade/quickStartType~/null/sourceType/Microsoft_AAD_IAM";

function CopyValue({ value }: { value: string }) {
	const [copied, setCopied] = useState(false);
	return (
		<span className="flex items-center gap-2 rounded-md border border-border bg-muted/50 py-1 pr-1 pl-2">
			<code className="min-w-0 flex-1 truncate font-mono text-xs">{value}</code>
			<Button
				aria-label="Copy"
				onClick={async () => {
					await navigator.clipboard.writeText(value);
					setCopied(true);
					setTimeout(() => setCopied(false), 1500);
				}}
				size="icon-sm"
				type="button"
				variant="ghost"
			>
				{copied ? <CheckIcon /> : <CopyIcon />}
			</Button>
		</span>
	);
}

function GuideStep({
	children,
	number,
	title,
}: {
	children: ReactNode;
	number: number;
	title: string;
}) {
	return (
		<li className="flex gap-3">
			<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft font-medium text-primary-soft-foreground text-xs">
				{number}
			</span>
			<div className="min-w-0 flex-1 space-y-1.5 pb-1">
				<p className="font-medium text-sm">{title}</p>
				<div className="space-y-1.5 text-muted-foreground text-sm">
					{children}
				</div>
			</div>
		</li>
	);
}

const Ui = ({ children }: { children: ReactNode }) => (
	<span className="font-medium text-foreground">{children}</span>
);

/** Step-by-step: registering the Entra app this workspace signs in through. */
function EntraGuide({ redirectUri }: { redirectUri: string }) {
	return (
		<ol className="space-y-4">
			<GuideStep number={1} title="Open App registrations">
				<p>
					Sign in to the Microsoft Entra admin center with an account that can
					register apps, then go to <Ui>Entra ID → App registrations</Ui> and
					click <Ui>New registration</Ui>.
				</p>
				<a
					className="inline-flex items-center gap-1 text-primary hover:underline"
					href={ENTRA_APP_REGISTRATIONS}
					rel="noopener noreferrer"
					target="_blank"
				>
					Open App registrations <ExternalLinkIcon className="size-3" />
				</a>
			</GuideStep>
			<GuideStep number={2} title="Register the app">
				<p>
					Name it (for example <Ui>StryveForms</Ui>). Under{" "}
					<Ui>Supported account types</Ui> pick{" "}
					<Ui>Accounts in this organizational directory only</Ui> (single
					tenant). Under <Ui>Redirect URI</Ui> choose the <Ui>Web</Ui> platform
					and paste:
				</p>
				<CopyValue value={redirectUri} />
				<p>
					Then click <Ui>Register</Ui>.
				</p>
			</GuideStep>
			<GuideStep number={3} title="Copy the two IDs">
				<p>
					On the app's <Ui>Overview</Ui> page, copy the{" "}
					<Ui>Application (client) ID</Ui> and the{" "}
					<Ui>Directory (tenant) ID</Ui> into the fields below.
				</p>
			</GuideStep>
			<GuideStep number={4} title="Create a client secret">
				<p>
					Open{" "}
					<Ui>
						Certificates &amp; secrets → Client secrets → New client secret
					</Ui>
					, add a description, pick an expiry (24 months is the longest) and
					click <Ui>Add</Ui>.
				</p>
				<p>
					Copy the <Ui>Value</Ui> column straight away: Microsoft only shows it
					once. Don't copy the Secret ID. Enter the expiry date below too, and
					we'll email the workspace admins two weeks before it runs out.
				</p>
			</GuideStep>
			<GuideStep number={5} title="Add the permissions">
				<p>
					Open{" "}
					<Ui>
						API permissions → Add a permission → Microsoft Graph → Delegated
						permissions
					</Ui>{" "}
					and tick <Ui>offline_access</Ui>, <Ui>User.Read</Ui> and{" "}
					<Ui>Sites.ReadWrite.All</Ui>.
				</p>
				<p>
					Then <Ui>Add a permission → SharePoint → Delegated permissions</Ui>{" "}
					and tick <Ui>AllSites.Write</Ui>. This one is for attachments, link
					columns and people columns.
				</p>
			</GuideStep>
			<GuideStep number={6} title="Grant admin consent">
				<p>
					Still on API permissions, click{" "}
					<Ui>Grant admin consent for &lt;your organisation&gt;</Ui>. It needs a
					Microsoft 365 administrator. Every permission should show a green
					tick.
				</p>
			</GuideStep>
			<GuideStep number={7} title="Save and connect">
				<p>
					Save the details below, then click <Ui>Connect</Ui> and sign in with
					the Microsoft account the integration should act as. It needs edit
					access to the SharePoint lists. A shared service account is best: the
					connection then keeps working when someone leaves.
				</p>
			</GuideStep>
		</ol>
	);
}

interface Connection {
	accountEmail: string | null;
	accountName: string | null;
	clientId: string;
	clientSecretExpiresAt: Date | string | null;
	configured: boolean;
	connectedAt: Date | string | null;
	lastError: string | null;
	redirectUri: string;
	status: "connected" | "needs_reconnect" | "not_connected";
	tenantId: string;
}

function StatusBadge({ status }: { status: Connection["status"] }) {
	if (status === "connected") {
		return <Badge variant="success">Connected</Badge>;
	}
	if (status === "needs_reconnect") {
		return <Badge variant="destructive">Needs reconnect</Badge>;
	}
	return <Badge variant="neutral">Not connected</Badge>;
}

function accountLine(connection: Connection): string {
	const who = connection.accountName
		? `${connection.accountName}${connection.accountEmail ? ` (${connection.accountEmail})` : ""}`
		: (connection.accountEmail ?? "a Microsoft account");
	const since = connection.connectedAt
		? ` since ${format(new Date(connection.connectedAt), "d MMM yyyy")}`
		: "";
	return `Signed in as ${who}${since}.`;
}

/** Shows the result of the Microsoft sign-in redirect once, then tidies the URL. */
function useSignInResult() {
	const navigate = useNavigate();
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const ok = params.get("microsoft");
		const error = params.get("microsoft_error");
		if (!(ok || error)) {
			return;
		}
		if (error) {
			toast.error(error);
		} else {
			toast.success("Microsoft 365 connected");
		}
		navigate({
			replace: true,
			search: { tab: "microsoft" },
			to: "/dashboard/settings",
		});
	}, [navigate]);
}

const dateInputValue = (value: Date | string | null) =>
	value ? format(new Date(value), "yyyy-MM-dd") : "";

function ConnectionCard({
	connection,
	isAdmin,
	onSignOut,
	signingOut,
	workspaceId,
}: {
	connection: Connection;
	isAdmin: boolean;
	onSignOut: () => void;
	signingOut: boolean;
	workspaceId: string;
}) {
	const { configured, lastError, status } = connection;
	const connectUrl = `${apiBase()}/api/microsoft/connect?workspaceId=${encodeURIComponent(workspaceId)}`;
	const notConnectedText = configured
		? "The app details are saved. Connect to sign in with Microsoft."
		: "Register an Entra app and save its details below, then connect.";
	return (
		<div className="space-y-4 py-5 first:pt-0">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="space-y-1">
					<StatusBadge status={status} />
					<p className="text-muted-foreground text-sm">
						{status === "connected" ? accountLine(connection) : null}
						{status === "not_connected" ? notConnectedText : null}
					</p>
				</div>
				{isAdmin && configured ? (
					<div className="flex gap-2">
						{status === "connected" ? (
							<Button disabled={signingOut} onClick={onSignOut} variant="ghost">
								Sign out
							</Button>
						) : null}
						<Button
							nativeButton={false}
							render={<a href={connectUrl} />}
							variant={status === "connected" ? "outline" : "default"}
						>
							<LogInIcon />
							{status === "not_connected" ? "Connect" : "Reconnect"}
						</Button>
					</div>
				) : null}
			</div>
			{status === "needs_reconnect" ? (
				<Alert variant="destructive">
					<TriangleAlertIcon />
					<AlertTitle>SharePoint deliveries are paused</AlertTitle>
					<AlertDescription>
						Microsoft stopped accepting this connection
						{lastError ? `: ${lastError}` : "."} Submissions are still saved.
						Fix the app details below if the secret expired, then press
						Reconnect.
					</AlertDescription>
				</Alert>
			) : null}
		</div>
	);
}

function AppDetailsSection({
	connection,
	onSaved,
	workspaceId,
}: {
	connection: Connection;
	onSaved: () => Promise<unknown>;
	workspaceId: string;
}) {
	const trpc = useTRPC();
	const savedExpiry = dateInputValue(connection.clientSecretExpiresAt);
	const [tenantId, setTenantId] = useState(connection.tenantId);
	const [clientId, setClientId] = useState(connection.clientId);
	const [clientSecret, setClientSecret] = useState("");
	const [expiresAt, setExpiresAt] = useState(savedExpiry);
	const save = useMutation(
		trpc.microsoft.saveApp.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async () => {
				setClientSecret("");
				await onSaved();
				toast.success("App details saved");
			},
		})
	);
	const dirty =
		tenantId.trim() !== connection.tenantId ||
		clientId.trim() !== connection.clientId ||
		clientSecret.trim() !== "" ||
		expiresAt !== savedExpiry;
	const canSave =
		tenantId.trim() !== "" &&
		clientId.trim() !== "" &&
		(connection.configured || clientSecret.trim() !== "");

	return (
		<SettingsSection
			description="From your app registration's Overview and Certificates & secrets pages."
			title="App details"
		>
			<SettingsRow
				description="Overview → Directory (tenant) ID"
				label="Directory (tenant) ID"
			>
				<Input
					onChange={(event) => setTenantId(event.target.value)}
					placeholder="00000000-0000-0000-0000-000000000000"
					value={tenantId}
				/>
			</SettingsRow>
			<SettingsRow
				description="Overview → Application (client) ID"
				label="Application (client) ID"
			>
				<Input
					onChange={(event) => setClientId(event.target.value)}
					placeholder="00000000-0000-0000-0000-000000000000"
					value={clientId}
				/>
			</SettingsRow>
			<SettingsRow
				description="The secret's Value, not its ID. Stored encrypted."
				label="Client secret"
			>
				<Input
					autoComplete="off"
					onChange={(event) => setClientSecret(event.target.value)}
					placeholder={
						connection.configured ? "Saved. Paste a new one to replace it" : ""
					}
					type="password"
					value={clientSecret}
				/>
			</SettingsRow>
			<SettingsRow
				description="Optional. We remind the workspace admins two weeks before."
				label="Secret expires on"
			>
				<Input
					onChange={(event) => setExpiresAt(event.target.value)}
					type="date"
					value={expiresAt}
				/>
			</SettingsRow>
			{dirty ? (
				<SettingsFooter>
					<Button
						disabled={!canSave || save.isPending}
						onClick={() =>
							save.mutate({
								clientId: clientId.trim(),
								clientSecret: clientSecret.trim() || undefined,
								clientSecretExpiresAt: expiresAt
									? new Date(`${expiresAt}T00:00:00`)
									: null,
								tenantId: tenantId.trim(),
								workspaceId,
							})
						}
					>
						Save
					</Button>
				</SettingsFooter>
			) : null}
		</SettingsSection>
	);
}

export default function MicrosoftSettingsTab({
	workspace,
}: {
	workspace: WorkspaceSummary;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const isAdmin = workspace.role === "admin";
	useSignInResult();

	const { data } = useQuery(
		trpc.microsoft.get.queryOptions({ workspaceId: workspace.id })
	);
	const [guideOpen, setGuideOpen] = useState<boolean | null>(null);
	const [confirmRemove, setConfirmRemove] = useState(false);

	const invalidate = () =>
		queryClient.invalidateQueries({
			queryKey: trpc.microsoft.get.queryKey({ workspaceId: workspace.id }),
		});
	const disconnect = useMutation(
		trpc.microsoft.disconnect.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async () => {
				await invalidate();
				toast.success("Microsoft account signed out");
			},
		})
	);
	const remove = useMutation(
		trpc.microsoft.remove.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async () => {
				setConfirmRemove(false);
				await invalidate();
				toast.success("Microsoft 365 connection removed");
			},
		})
	);

	if (!data) {
		return null;
	}
	// Open until the app is set up; after that, the person decides.
	const showGuide = guideOpen ?? !data.configured;

	return (
		<div className="space-y-10">
			<SettingsSection
				description="Send form submissions straight into SharePoint lists, signed in through your own Microsoft Entra app."
				title="Connection"
			>
				<ConnectionCard
					connection={data}
					isAdmin={isAdmin}
					onSignOut={() => disconnect.mutate({ workspaceId: workspace.id })}
					signingOut={disconnect.isPending}
					workspaceId={workspace.id}
				/>
			</SettingsSection>

			<Collapsible onOpenChange={setGuideOpen} open={showGuide}>
				<section className="space-y-4">
					<CollapsibleTrigger className="flex w-full items-center justify-between gap-2 text-left">
						<span className="space-y-1">
							<span className="block font-semibold text-base">
								How to register the Entra app
							</span>
							<span className="block text-muted-foreground text-sm">
								A one-time setup in your Microsoft 365 tenant, about 5 minutes.
							</span>
						</span>
						<ChevronDownIcon
							className={cn(
								"size-4 shrink-0 text-muted-foreground transition-transform",
								showGuide && "rotate-180"
							)}
						/>
					</CollapsibleTrigger>
					<CollapsibleContent className="border-border border-t pt-5">
						<EntraGuide redirectUri={data.redirectUri} />
					</CollapsibleContent>
				</section>
			</Collapsible>

			{isAdmin ? (
				<AppDetailsSection
					connection={data}
					key={`${data.tenantId}|${data.clientId}|${String(data.clientSecretExpiresAt)}`}
					onSaved={invalidate}
					workspaceId={workspace.id}
				/>
			) : (
				<p className="text-muted-foreground text-sm">
					Only workspace admins can change the Microsoft 365 connection.
				</p>
			)}

			{isAdmin && data.configured ? (
				<SettingsSection title="Remove">
					<SettingsRow
						description="Deletes the app details and the sign-in. SharePoint integrations stop delivering until it's set up again."
						label="Remove Microsoft 365"
					>
						<Button
							className="text-destructive hover:bg-destructive/10 hover:text-destructive"
							onClick={() => setConfirmRemove(true)}
							variant="outline"
						>
							Remove
						</Button>
					</SettingsRow>
				</SettingsSection>
			) : null}

			<ConfirmDialog
				confirmLabel="Remove connection"
				description="SharePoint integrations in this workspace stop delivering until Microsoft 365 is connected again."
				loading={remove.isPending}
				onConfirm={() => remove.mutate({ workspaceId: workspace.id })}
				onOpenChange={setConfirmRemove}
				open={confirmRemove}
				title="Remove the Microsoft 365 connection?"
			/>
		</div>
	);
}
