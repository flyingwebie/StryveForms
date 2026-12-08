import type { EmailSettings } from "@StryveForms/emails/settings";
import type { TemplateContentOverrides } from "@StryveForms/emails/template-content";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import { Switch } from "@StryveForms/ui/components/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import EmailSettingsForm from "@/components/app/admin/emails/email-settings-form";
import { SettingsFooter } from "@/components/app/admin/settings-row";
import {
	EmailPreviewPanel,
	useEmailPreviewState,
} from "@/components/app/emails/email-preview-panel";
import { TemplateContentEditor } from "@/components/app/emails/template-content-editor";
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
		return "Sent through this workspace's SMTP server (Email sending).";
	}
	if (sending.logOnly) {
		return "No SMTP server is set up (here or for the instance), so test emails are only logged on the server.";
	}
	return "Sent through the instance's mail server.";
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
	const contentQuery = useQuery(
		trpc.workspace.emailDesign.getContent.queryOptions({ workspaceId })
	);
	const templatesQuery = useQuery(
		trpc.workspace.emailDesign.templates.queryOptions()
	);

	const [custom, setCustom] = useState<boolean | null>(null);
	const [draft, setDraft] = useState<EmailSettings | null>(null);
	const [debounced, setDebounced] = useState<EmailSettings | null>(null);
	const [contentDraft, setContentDraft] =
		useState<TemplateContentOverrides | null>(null);
	const [contentDebounced, setContentDebounced] =
		useState<TemplateContentOverrides | null>(null);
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
		if (contentQuery.data && contentDraft === null) {
			setContentDraft(contentQuery.data);
			setContentDebounced(contentQuery.data);
		}
	}, [contentQuery.data, contentDraft]);

	useEffect(() => {
		if (!draft) {
			return;
		}
		const id = setTimeout(() => setDebounced(draft), DEBOUNCE_MS);
		return () => clearTimeout(id);
	}, [draft]);

	useEffect(() => {
		if (!contentDraft) {
			return;
		}
		const id = setTimeout(() => setContentDebounced(contentDraft), DEBOUNCE_MS);
		return () => clearTimeout(id);
	}, [contentDraft]);

	const previewQuery = useQuery({
		...trpc.workspace.emailDesign.preview.queryOptions({
			colorScheme,
			content: contentDebounced?.[template],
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
						? "Email design saved"
						: "This workspace now uses the instance's email design"
				);
			},
		})
	);

	const saveContent = useMutation(
		trpc.workspace.emailDesign.updateContent.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async (result) => {
				await queryClient.invalidateQueries({
					queryKey: trpc.workspace.emailDesign.getContent.queryKey({
						workspaceId,
					}),
				});
				setContentDraft(result);
				setContentDebounced(result);
				toast.success("Email content saved");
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
	if (!(draft && designQuery.data && contentDraft) || custom === null) {
		return <Skeleton className="h-96 w-full rounded-xl" />;
	}

	const saved = designQuery.data;
	const dirty =
		custom !== saved.custom ||
		(custom && JSON.stringify(draft) !== JSON.stringify(saved.settings));
	const contentDirty =
		contentQuery.data !== undefined &&
		JSON.stringify(contentDraft) !== JSON.stringify(contentQuery.data);

	const discard = () => {
		setCustom(saved.custom);
		setDraft(saved.settings);
		setDebounced(saved.settings);
		if (contentQuery.data) {
			setContentDraft(contentQuery.data);
			setContentDebounced(contentQuery.data);
		}
	};

	const saveAll = () => {
		if (dirty) {
			save.mutate({ settings: custom ? draft : null, workspaceId });
		}
		if (contentDirty) {
			saveContent.mutate({ content: contentDraft, workspaceId });
		}
	};

	const to = testTo.trim() || session?.user?.email || "you@yourcompany.com";
	const { sending } = designQuery.data;
	const from = sending.from ?? `${workspace.name} (instance default sender)`;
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
							Custom email design for {workspace.name}
						</span>
						<span className="block text-muted-foreground text-xs">
							{custom
								? "Every email sent for this workspace (submission notifications, invites…) uses the design below."
								: "Off: emails use the instance's design from Admin → Emails, with this workspace's brand colour and logo when it has them."}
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

				<TemplateContentEditor
					onChange={setContentDraft}
					templateId={template}
					value={contentDraft}
				/>

				<SettingsFooter
					dirty={dirty || contentDirty}
					onDiscard={discard}
					onSave={saveAll}
					saving={save.isPending || saveContent.isPending}
				/>
			</div>

			<EmailPreviewPanel
				darkModeDisabled={custom && draft.emailDarkMode === "light-only"}
				from={from}
				note={sendingNote}
				onSendTest={() =>
					sendTest.mutate({
						content: contentDraft[template],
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
