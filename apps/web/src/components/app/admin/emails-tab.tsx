import type { EmailSettings } from "@StryveForms/emails/settings";
import { DEFAULT_EMAIL_SETTINGS } from "@StryveForms/emails/settings";
import type { TemplateContentOverrides } from "@StryveForms/emails/template-content";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
	EmailPreviewPanel,
	useEmailPreviewState,
} from "@/components/app/emails/email-preview-panel";
import { TemplateContentEditor } from "@/components/app/emails/template-content-editor";
import { authClient } from "@/lib/auth-client";
import { formatTrpcError } from "@/lib/format-trpc-error";
import { useTRPC } from "@/utils/trpc";
import EmailSettingsForm from "./emails/email-settings-form";
import { SettingsFooter } from "./settings-row";

const DEBOUNCE_MS = 300;

export default function AdminEmailsTab() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();

	const settingsQuery = useQuery(trpc.instance.emailSettings.queryOptions());
	const contentQuery = useQuery(trpc.instance.emailContent.queryOptions());
	const templatesQuery = useQuery(trpc.instance.emailTemplates.queryOptions());
	const instanceQuery = useQuery(trpc.instance.get.queryOptions());

	const [draft, setDraft] = useState<EmailSettings | null>(null);
	const [debounced, setDebounced] = useState<EmailSettings | null>(null);
	const [contentDraft, setContentDraft] =
		useState<TemplateContentOverrides | null>(null);
	const [contentDebounced, setContentDebounced] =
		useState<TemplateContentOverrides | null>(null);
	const previewState = useEmailPreviewState();
	const { colorScheme, template, testTo } = previewState;

	useEffect(() => {
		if (settingsQuery.data && draft === null) {
			setDraft(settingsQuery.data);
			setDebounced(settingsQuery.data);
		}
	}, [settingsQuery.data, draft]);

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
		...trpc.instance.emailPreview.queryOptions({
			colorScheme,
			content: contentDebounced?.[template],
			settings: debounced ?? undefined,
			template,
		}),
		enabled: Boolean(debounced),
	});

	const isDirty =
		draft !== null &&
		settingsQuery.data !== undefined &&
		JSON.stringify(draft) !== JSON.stringify(settingsQuery.data);
	const isContentDirty =
		contentDraft !== null &&
		contentQuery.data !== undefined &&
		JSON.stringify(contentDraft) !== JSON.stringify(contentQuery.data);

	const update = useMutation(
		trpc.instance.updateEmailSettings.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async (saved) => {
				await queryClient.invalidateQueries({
					queryKey: trpc.instance.emailSettings.queryKey(),
				});
				setDraft(saved);
				setDebounced(saved);
				toast.success(t("Email settings saved"));
			},
		})
	);

	const updateContent = useMutation(
		trpc.instance.updateEmailContent.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async (saved) => {
				await queryClient.invalidateQueries({
					queryKey: trpc.instance.emailContent.queryKey(),
				});
				setContentDraft(saved);
				setContentDebounced(saved);
				toast.success(t("Email content saved"));
			},
		})
	);

	const sendTest = useMutation(
		trpc.instance.sendTestEmail.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: (result) => toast.success(result.message),
		})
	);

	if (!(draft && contentDraft)) {
		return <Skeleton className="h-96 w-full rounded-xl" />;
	}

	const discard = () => {
		if (settingsQuery.data) {
			setDraft(settingsQuery.data);
			setDebounced(settingsQuery.data);
		}
		if (contentQuery.data) {
			setContentDraft(contentQuery.data);
			setContentDebounced(contentQuery.data);
		}
	};

	const saveAll = () => {
		if (isDirty) {
			update.mutate(draft);
		}
		if (isContentDirty) {
			updateContent.mutate(contentDraft);
		}
	};

	const resetToDefaults = () =>
		setDraft({
			...DEFAULT_EMAIL_SETTINGS,
			accentColor:
				instanceQuery.data?.primaryColor ?? DEFAULT_EMAIL_SETTINGS.accentColor,
			logoUrl: instanceQuery.data?.logoUrl ?? null,
		});

	const to = testTo.trim() || session?.user?.email || "you@yourcompany.com";
	const from = `${instanceQuery.data?.name || "StryveForms"} <no-reply@yourdomain.com>`;

	return (
		<div className="grid gap-8 pb-20 lg:grid-cols-2">
			<div className="space-y-6">
				<p className="text-muted-foreground text-sm">
					{t(
						"The design every email from this instance uses. A workspace can have its own design in Settings → Email design; this one stays the default for the rest."
					)}
				</p>
				<EmailSettingsForm onChange={setDraft} value={draft} />
				<TemplateContentEditor
					onChange={setContentDraft}
					templateId={template}
					value={contentDraft}
				/>
				<SettingsFooter
					dirty={isDirty || isContentDirty}
					leading={
						<Button onClick={resetToDefaults} type="button" variant="ghost">
							{t("Reset to defaults")}
						</Button>
					}
					onDiscard={discard}
					onSave={saveAll}
					saving={update.isPending || updateContent.isPending}
				/>
			</div>

			<EmailPreviewPanel
				darkModeDisabled={draft.emailDarkMode === "light-only"}
				from={from}
				onSendTest={() =>
					sendTest.mutate({
						content: contentDraft[template],
						settings: draft,
						template,
						to: testTo.trim() || undefined,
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
