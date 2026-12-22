import type { EmailTemplateId } from "@StryveForms/emails/preview";
import {
	type TemplateContentOverrides,
	WORKSPACE_EDITABLE_TEMPLATE_IDS,
} from "@StryveForms/emails/template-content";
import { t } from "@StryveForms/i18n/t";
import { Skeleton } from "@StryveForms/ui/components/skeleton";
import { cn } from "@StryveForms/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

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
const EDITABLE = new Set<string>(WORKSPACE_EDITABLE_TEMPLATE_IDS);

/** Whether an override map has any edits, so "Edited" badges only show for real changes. */
function isEdited(content: TemplateContentOverrides, id: EmailTemplateId) {
	const entry = content[id as keyof TemplateContentOverrides] as
		| Record<string, unknown>
		| undefined;
	return Object.values(entry ?? {}).some(
		(value) => typeof value === "string" && value.length > 0
	);
}

function TemplateList({
	content,
	onSelect,
	selected,
	templates,
}: {
	content: TemplateContentOverrides;
	onSelect: (id: EmailTemplateId) => void;
	selected: EmailTemplateId;
	templates: readonly {
		description: string;
		id: EmailTemplateId;
		name: string;
	}[];
}) {
	return (
		<nav aria-label={t("Email templates")} className="space-y-1">
			{templates.map((template) => {
				const active = template.id === selected;
				return (
					<button
						aria-current={active ? "true" : undefined}
						className={cn(
							"flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
							active
								? "border-primary bg-primary/5"
								: "border-border hover:bg-muted/50"
						)}
						key={template.id}
						onClick={() => onSelect(template.id)}
						type="button"
					>
						<span className="space-y-0.5">
							<span className="block font-medium text-sm">
								{t(template.name)}
							</span>
							<span className="block text-muted-foreground text-xs">
								{t(template.description)}
							</span>
						</span>
						{isEdited(content, template.id) ? (
							<span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
								{t("Edited")}
							</span>
						) : null}
					</button>
				);
			})}
		</nav>
	);
}

/**
 * Settings → Email templates: pick one of the emails this workspace sends,
 * change its wording in a rich text editor, and watch the live preview.
 * The colours, logo and footer stay in Settings → Email design.
 */
export default function EmailTemplatesSettingsTab({
	workspace,
}: {
	workspace: WorkspaceSummary;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const workspaceId = workspace.id;

	const contentQuery = useQuery(
		trpc.workspace.emailDesign.getContent.queryOptions({ workspaceId })
	);
	const designQuery = useQuery(
		trpc.workspace.emailDesign.get.queryOptions({ workspaceId })
	);
	const templatesQuery = useQuery(
		trpc.workspace.emailDesign.templates.queryOptions()
	);
	const templates = (templatesQuery.data ?? []).filter((option) =>
		EDITABLE.has(option.id)
	);

	const [draft, setDraft] = useState<TemplateContentOverrides | null>(null);
	const [debounced, setDebounced] = useState<TemplateContentOverrides | null>(
		null
	);
	const previewState = useEmailPreviewState();
	const { colorScheme, template, testTo } = previewState;

	useEffect(() => {
		if (contentQuery.data && draft === null) {
			setDraft(contentQuery.data);
			setDebounced(contentQuery.data);
		}
	}, [contentQuery.data, draft]);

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
			content: debounced?.[template],
			template,
			workspaceId,
		}),
		enabled: Boolean(debounced),
	});

	const save = useMutation(
		trpc.workspace.emailDesign.updateContent.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async (result) => {
				await queryClient.invalidateQueries({
					queryKey: trpc.workspace.emailDesign.getContent.queryKey({
						workspaceId,
					}),
				});
				setDraft(result);
				setDebounced(result);
				toast.success(t("Email templates saved"));
			},
		})
	);

	const sendTest = useMutation(
		trpc.workspace.emailDesign.sendTest.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: (result) => toast.success(result.message),
		})
	);

	if (contentQuery.error) {
		return (
			<p className="text-muted-foreground text-sm">
				{formatTrpcError(contentQuery.error)}
			</p>
		);
	}
	if (!(draft && contentQuery.data)) {
		return <Skeleton className="h-96 w-full rounded-xl" />;
	}

	const dirty = JSON.stringify(draft) !== JSON.stringify(contentQuery.data);
	const discard = () => {
		setDraft(contentQuery.data);
		setDebounced(contentQuery.data);
	};
	const sending = designQuery.data?.sending;
	const from =
		sending?.from ??
		t("{name} (instance default sender)", { name: workspace.name });

	return (
		<div className="grid gap-8 pb-20 lg:grid-cols-2">
			<div className="space-y-6">
				<TemplateList
					content={draft}
					onSelect={previewState.setTemplate}
					selected={template}
					templates={templates}
				/>

				<TemplateContentEditor
					onChange={setDraft}
					templateId={template}
					value={draft}
				/>

				<SettingsFooter
					dirty={dirty}
					onDiscard={discard}
					onSave={() => save.mutate({ content: draft, workspaceId })}
					saving={save.isPending}
				/>
			</div>

			<EmailPreviewPanel
				darkModeDisabled={
					designQuery.data?.custom === true &&
					designQuery.data.settings.emailDarkMode === "light-only"
				}
				from={from}
				onSendTest={() =>
					sendTest.mutate({
						content: draft[template],
						template,
						to: testTo.trim() || undefined,
						workspaceId,
					})
				}
				preview={previewQuery.data}
				sending={sendTest.isPending}
				state={previewState}
				templates={templates}
				to={testTo.trim() || session?.user?.email || "you@yourcompany.com"}
				toPlaceholder={session?.user?.email || "you@yourcompany.com"}
			/>
		</div>
	);
}
