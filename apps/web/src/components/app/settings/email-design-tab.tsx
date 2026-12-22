import type { EmailSettings } from "@StryveForms/emails/settings";
import { t, tr } from "@StryveForms/i18n/t";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import { Switch } from "@StryveForms/ui/components/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import EmailSettingsForm from "@/components/app/admin/emails/email-settings-form";
import { SettingsFooter } from "@/components/app/admin/settings-row";
import {
	EmailPreviewPanel,
	useEmailPreviewState,
} from "@/components/app/emails/email-preview-panel";
import { authClient } from "@/lib/auth-client";
import { formatTrpcError } from "@/lib/format-trpc-error";
import type { WorkspaceSummary } from "@/lib/workspace";
import { useTRPC } from "@/utils/trpc";

const DEBOUNCE_MS = 300;

function resolveSendingNote(sending: {
	logOnly: boolean;
	usesWorkspaceSmtp: boolean;
}): string {
	if (sending.usesWorkspaceSmtp) {
		return t("Sent through this workspace's SMTP server (Email sending).");
	}
	if (sending.logOnly) {
		return t(
			"No SMTP server is set up (here or for the instance), so test emails are only logged on the server."
		);
	}
	return t("Sent through the instance's mail server.");
}

/**
 * Settings → Email design: give this workspace's emails (submission
 * notifications, invites…) their own colours, logo and footer, or keep
 * following the instance's design from Admin → Emails.
 */
export default function EmailDesignSettingsTab({
	workspace,
}: {
	workspace: WorkspaceSummary;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const workspaceId = workspace.id;

	const designQuery = useQuery(
		trpc.workspace.emailDesign.get.queryOptions({ workspaceId })
	);
	const templatesQuery = useQuery(
		trpc.workspace.emailDesign.templates.queryOptions()
	);

	const [custom, setCustom] = useState<boolean | null>(null);
	const [draft, setDraft] = useState<EmailSettings | null>(null);
	const [debounced, setDebounced] = useState<EmailSettings | null>(null);
	const previewState = useEmailPreviewState();
	const { colorScheme, template, testTo } = previewState;

	useEffect(() => {
		if (designQuery.data && draft === null) {
			setCustom(designQuery.data.custom);
			setDraft(designQuery.data.settings);
			setDebounced(designQuery.data.settings);
		}
	}, [designQuery.data, draft]);

	useEffect(() => {
		if (!draft) {
			return;
		}
		const id = setTimeout(() => setDebounced(draft), DEBOUNCE_MS);
		return () => clearTimeout(id);
	}, [draft]);

	const previewQuery = useQuery({
		...trpc.workspace.emailDesign.preview.queryOptions({
			colorScheme,
			followInstance: !custom,
			settings: custom ? (debounced ?? undefined) : undefined,
			template,
			workspaceId,
		}),
		enabled: Boolean(debounced) && custom !== null,
	});

	const save = useMutation(
		trpc.workspace.emailDesign.update.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async (result) => {
				await queryClient.invalidateQueries({
					queryKey: trpc.workspace.emailDesign.get.queryKey({ workspaceId }),
				});
				if (result.settings) {
					setDraft(result.settings);
					setDebounced(result.settings);
				}
				toast.success(
					result.custom
						? t("Email design saved")
						: t("This workspace now uses the instance's email design")
				);
			},
		})
	);

	const sendTest = useMutation(
		trpc.workspace.emailDesign.sendTest.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: (result) => toast.success(result.message),
		})
	);

	if (designQuery.error) {
		return (
			<p className="text-muted-foreground text-sm">
				{formatTrpcError(designQuery.error)}
			</p>
		);
	}
	if (!(draft && designQuery.data) || custom === null) {
		return <Skeleton className="h-96 w-full rounded-xl" />;
	}

	const saved = designQuery.data;
	const dirty =
		custom !== saved.custom ||
		(custom && JSON.stringify(draft) !== JSON.stringify(saved.settings));

	const discard = () => {
		setCustom(saved.custom);
		setDraft(saved.settings);
		setDebounced(saved.settings);
	};

	const saveAll = () =>
		save.mutate({ settings: custom ? draft : null, workspaceId });

	const to = testTo.trim() || session?.user?.email || "you@yourcompany.com";
	const { sending } = designQuery.data;
	const from =
		sending.from ??
		t("{name} (instance default sender)", { name: workspace.name });
	const sendingNote = resolveSendingNote(sending);

	return (
		<div className="grid gap-8 pb-20 lg:grid-cols-2">
			<div className="space-y-6">
				<label
					className="flex items-start justify-between gap-4 rounded-xl border border-border p-4"
					htmlFor="email-design-custom"
				>
					<span className="space-y-1">
						<span className="block font-medium text-sm">
							{t("Custom email design for {name}", { name: workspace.name })}
						</span>
						<span className="block text-muted-foreground text-xs">
							{custom
								? t(
										"Every email sent for this workspace (submission notifications, invites…) uses the design below."
									)
								: t(
										"Off: emails use the instance's design from Admin → Emails, with this workspace's brand colour and logo when it has them."
									)}
						</span>
					</span>
					<Switch
						checked={custom}
						id="email-design-custom"
						onCheckedChange={setCustom}
					/>
				</label>

				{custom ? (
					<EmailSettingsForm onChange={setDraft} value={draft} />
				) : null}

				<p className="text-muted-foreground text-xs">
					{tr(
						"To change the wording of each email, go to <0>Email templates</0>.",
						{
							0: (text) => (
								<Link
									className="underline underline-offset-2"
									search={{ tab: "email-templates" }}
									to="/dashboard/settings"
								>
									{text}
								</Link>
							),
						}
					)}
				</p>

				<SettingsFooter
					dirty={dirty}
					onDiscard={discard}
					onSave={saveAll}
					saving={save.isPending}
				/>
			</div>

			<EmailPreviewPanel
				darkModeDisabled={custom && draft.emailDarkMode === "light-only"}
				from={from}
				note={sendingNote}
				onSendTest={() =>
					sendTest.mutate({
						settings: custom ? draft : undefined,
						template,
						to: testTo.trim() || undefined,
						workspaceId,
					})
				}
				preview={previewQuery.data}
				sending={sendTest.isPending}
				state={previewState}
				templates={templatesQuery.data ?? []}
				to={to}
				toPlaceholder={session?.user?.email || "you@yourcompany.com"}
			/>
		</div>
	);
}
