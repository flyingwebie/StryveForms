import type { EmailSettings } from "@StryveForms/emails/settings";
import { DEFAULT_EMAIL_SETTINGS } from "@StryveForms/emails/settings";
import { Button } from "@StryveForms/ui/components/button";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
	EmailPreviewPanel,
	useEmailPreviewState,
} from "@/components/app/emails/email-preview-panel";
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
	const templatesQuery = useQuery(trpc.instance.emailTemplates.queryOptions());
	const instanceQuery = useQuery(trpc.instance.get.queryOptions());

	const [draft, setDraft] = useState<EmailSettings | null>(null);
	const [debounced, setDebounced] = useState<EmailSettings | null>(null);
	const previewState = useEmailPreviewState();
	const { colorScheme, template, testTo } = previewState;

	useEffect(() => {
		if (settingsQuery.data && draft === null) {
			setDraft(settingsQuery.data);
			setDebounced(settingsQuery.data);
		}
	}, [settingsQuery.data, draft]);

	useEffect(() => {
		if (!draft) {
			return;
		}
		const id = setTimeout(() => setDebounced(draft), DEBOUNCE_MS);
		return () => clearTimeout(id);
	}, [draft]);

	const previewQuery = useQuery({
		...trpc.instance.emailPreview.queryOptions({
			colorScheme,
			settings: debounced ?? undefined,
			template,
		}),
		enabled: Boolean(debounced),
	});

	const isDirty =
		draft !== null &&
		settingsQuery.data !== undefined &&
		JSON.stringify(draft) !== JSON.stringify(settingsQuery.data);

	const update = useMutation(
		trpc.instance.updateEmailSettings.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async (saved) => {
				await queryClient.invalidateQueries({
					queryKey: trpc.instance.emailSettings.queryKey(),
				});
				setDraft(saved);
				setDebounced(saved);
				toast.success("Email settings saved");
			},
		})
	);

	const sendTest = useMutation(
		trpc.instance.sendTestEmail.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: (result) => toast.success(result.message),
		})
	);

	if (!draft) {
		return <Skeleton className="h-96 w-full rounded-xl" />;
	}

	const discard = () => {
		if (settingsQuery.data) {
			setDraft(settingsQuery.data);
			setDebounced(settingsQuery.data);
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
					The design every email from this instance uses. A workspace can have
					its own design in Settings → Email design; this one stays the default
					for the rest.
				</p>
				<EmailSettingsForm onChange={setDraft} value={draft} />
				<SettingsFooter
					dirty={isDirty}
					leading={
						<Button onClick={resetToDefaults} type="button" variant="ghost">
							Reset to defaults
						</Button>
					}
					onDiscard={discard}
					onSave={() => update.mutate(draft)}
					saving={update.isPending}
				/>
			</div>

			<EmailPreviewPanel
				darkModeDisabled={draft.emailDarkMode === "light-only"}
				from={from}
				onSendTest={() =>
					sendTest.mutate({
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
