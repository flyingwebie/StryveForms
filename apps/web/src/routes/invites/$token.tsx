import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRightIcon, CheckIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import AuthCard from "@/components/app/auth/auth-card";
import AuthShell from "@/components/app/auth/auth-shell";
import { authClient } from "@/lib/auth-client";
import { useInstance } from "@/lib/instance";
import { roleLabel } from "@/lib/labels";
import { useTRPC } from "@/utils/trpc";

export const Route = createFileRoute("/invites/$token")({
	ssr: false,
	component: RouteComponent,
});

function WorkspaceCard({
	memberCount,
	name,
}: {
	memberCount: number | undefined;
	name: string;
}) {
	return (
		<div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-3 text-left">
			<span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-primary/70 font-semibold text-primary-foreground">
				{name.slice(0, 1).toUpperCase()}
			</span>
			<span className="min-w-0">
				<span className="block truncate font-semibold text-sm">{name}</span>
				<span className="block text-muted-foreground text-xs">
					{memberCount === undefined
						? t("Form building workspace")
						: t(
								"{memberCount, plural, one {# member} other {# members}} · Form building workspace",
								{ memberCount }
							)}
				</span>
			</span>
		</div>
	);
}

function JoiningState({ workspaceName }: { workspaceName: string }) {
	return (
		<div className="space-y-5 text-center">
			<span className="inline-flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
				<RefreshCwIcon className="size-6 animate-spin" />
			</span>
			<h1 className="font-semibold text-xl tracking-tight">
				{t("Joining {workspaceName}…", { workspaceName })}
			</h1>
			<WorkspaceCard memberCount={undefined} name={workspaceName} />
			<div className="h-1 overflow-hidden rounded-full bg-muted">
				<div className="h-full w-2/3 animate-pulse rounded-full bg-primary" />
			</div>
		</div>
	);
}

function JoinedState({
	memberCount,
	role,
	workspaceName,
}: {
	memberCount: number | undefined;
	role: string;
	workspaceName: string;
}) {
	return (
		<div className="space-y-5 text-center">
			<span className="inline-flex size-12 items-center justify-center rounded-xl bg-success-soft text-success">
				<CheckIcon className="size-6" />
			</span>
			<div className="space-y-1">
				<h1 className="font-semibold text-xl tracking-tight">
					{t("You're in!")}
				</h1>
				<p className="text-muted-foreground text-sm">
					{t("You've joined {workspaceName} with the {role} role.", {
						workspaceName,
						role: roleLabel(role),
					})}
				</p>
			</div>
			<WorkspaceCard memberCount={memberCount} name={workspaceName} />
			<Button className="w-full" render={<Link to="/dashboard" />}>
				<ArrowRightIcon /> {t("Go to dashboard")}
			</Button>
		</div>
	);
}

function LoadingInvite() {
	return (
		<AuthShell showHero={false}>
			<div className="w-full rounded-2xl border bg-card p-6 text-card-foreground shadow-black/5 shadow-xl sm:p-8 dark:shadow-black/40">
				<JoiningState workspaceName={t("your workspace")} />
			</div>
		</AuthShell>
	);
}

function UnusableInvite() {
	return (
		<AuthShell showHero={false}>
			<div className="w-full space-y-4 rounded-2xl border bg-card p-6 text-center text-card-foreground shadow-black/5 shadow-xl sm:p-8 dark:shadow-black/40">
				<h1 className="font-semibold text-xl tracking-tight">
					{t("This invite can't be used")}
				</h1>
				<p className="text-muted-foreground text-sm">
					{t(
						"It has expired, was cancelled, or was already accepted. Ask the person who invited you to send a new one."
					)}
				</p>
				<Button render={<Link to="/login" />}>{t("Go to sign in")}</Button>
			</div>
		</AuthShell>
	);
}

/**
 * A signed-out visitor stays on the invite link: they sign in, or create the
 * invited account (allowed even when registration is closed). Once the session
 * appears this page accepts the invite.
 */
function RouteComponent() {
	const { token } = Route.useParams();
	const session = authClient.useSession();

	if (session.isPending) {
		return <LoadingInvite />;
	}
	if (!session.data) {
		return <SignedOutInvite token={token} />;
	}
	return <AcceptInvite token={token} />;
}

function SignedOutInvite({ token }: { token: string }) {
	const trpc = useTRPC();
	const instance = useInstance();
	const preview = useQuery(
		trpc.workspace.invitePreview.queryOptions({ token })
	);

	if (preview.status === "pending") {
		return <LoadingInvite />;
	}
	const invite = preview.status === "success" ? preview.data : null;
	if (invite === null) {
		return <UnusableInvite />;
	}
	return (
		<AuthShell>
			<AuthCard
				defaultTab={invite.hasAccount ? "sign-in" : "sign-up"}
				invite={invite}
				redirectTo={`/invites/${token}`}
				registrationOpen={instance?.registrationOpen ?? true}
			/>
		</AuthShell>
	);
}

function AcceptInvite({ token }: { token: string }) {
	const trpc = useTRPC();
	const [workspaceId, setWorkspaceId] = useState<string | null>(null);

	const accept = useMutation(
		trpc.workspace.acceptInvite.mutationOptions({
			onSuccess: (data) => {
				setWorkspaceId(data.workspaceId);
				toast.success(t("You've joined the workspace"));
			},
			onError: (error) => toast.error(error.message),
		})
	);

	const workspace = useQuery({
		...trpc.workspace.get.queryOptions({ id: workspaceId ?? "" }),
		enabled: Boolean(workspaceId),
	});

	const members = useQuery({
		...trpc.workspace.members.queryOptions({ workspaceId: workspaceId ?? "" }),
		enabled: Boolean(workspaceId),
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: run once per token, not on every mutate identity change
	useEffect(() => {
		accept.mutate({ token });
	}, [token]);

	return (
		<AuthShell showHero={false}>
			<div className="w-full rounded-2xl border bg-card p-6 text-card-foreground shadow-black/5 shadow-xl sm:p-8 dark:shadow-black/40">
				{accept.isError ? (
					<div className="max-w-sm space-y-4 text-center">
						<p className="text-destructive text-sm">{accept.error.message}</p>
						<Button render={<Link to="/dashboard" />}>
							{t("Go to dashboard")}
						</Button>
					</div>
				) : null}
				{!accept.isError && workspaceId ? (
					<JoinedState
						memberCount={members.data?.members.length}
						role={workspace.data?.role ?? "user"}
						workspaceName={workspace.data?.name ?? t("the workspace")}
					/>
				) : null}
				{accept.isError || workspaceId ? null : (
					<JoiningState workspaceName={t("your workspace")} />
				)}
			</div>
		</AuthShell>
	);
}
