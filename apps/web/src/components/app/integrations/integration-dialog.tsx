import type { FormDto } from "@StryveForms/api/lib/serialize";
import { SYSTEM_VARIABLES } from "@StryveForms/forms/system-variables";
import type { ComputedVariable, FormField } from "@StryveForms/forms/types";
import { answerFields } from "@StryveForms/forms/values";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@StryveForms/ui/components/dialog";
import { Label } from "@StryveForms/ui/components/label";
import { Switch } from "@StryveForms/ui/components/switch";
import { cn } from "@StryveForms/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

import { DESCRIPTIONS } from "./catalogue";
import ConditionPicker, {
	conditionToLogic,
	logicToCondition,
	type SimpleCondition,
} from "./condition-picker";
import { DeliveryPreview, type PreviewSource } from "./delivery-preview";
import {
	ChatFields,
	DiscordSettingsFields,
	EmailFields,
	type IntegrationData,
	type IntegrationSettings,
	type PdfTemplateOption,
	TelegramSettingsFields,
	WebhookFields,
	WebhookLikeSettingsFields,
} from "./field-groups";
import { IncomingWebhookPanel } from "./incoming-webhook-panel";
import { SetupHelpCard } from "./setup-help";
import { SharePointFields } from "./sharepoint-fields";
import { TestSendButton } from "./test-send-button";

export interface IntegrationRecord {
	data: IntegrationData;
	id: string;
	integrationId: string;
	logic: Record<string, unknown> | null;
	settings?: IntegrationSettings;
	status: "active" | "inactive";
}

export const INCOMING_WEBHOOK_ID = "incoming_webhook";
/** Data keys of an incoming webhook that only the server writes. */
const INCOMING_SERVER_KEYS = [
	"url",
	"has_token",
	"token_hint",
	"last_payload",
	"last_payload_at",
] as const;

const WEBHOOK_AUTOMATION_IDS = new Set([
	"webhook",
	"n8n",
	"zapier",
	"make",
	"pabbly",
	"activepieces",
	"albato",
	"power_automate",
]);

const CHAT_TARGETS: Record<
	string,
	| { app: "discord" | "slack" | "telegram"; key: string; label: string }
	| undefined
> = {
	discord: {
		app: "discord",
		key: "discord_webhook_url",
		label: t("Discord webhook URL"),
	},
	slack: {
		app: "slack",
		key: "slack_webhook_url",
		label: t("Slack webhook URL"),
	},
	telegram: { app: "telegram", key: "chat_id", label: t("Chat ID") },
};

function FieldsFor({
	data,
	computedVariables,
	fields,
	integrationId,
	pdfTemplates,
	setData,
	setSettings,
	settings,
	workspaceId,
}: {
	computedVariables: ComputedVariable[];
	data: IntegrationData;
	fields: FormField[];
	integrationId: string;
	pdfTemplates: PdfTemplateOption[];
	setData: (data: IntegrationData) => void;
	setSettings: (settings: IntegrationSettings) => void;
	settings: IntegrationSettings;
	workspaceId: string;
}) {
	const mentions = fields.map((f) => ({ id: f.id, label: f.name }));
	const chatMentions = [
		...mentions,
		...computedVariables.map((v) => ({ id: v.id, label: v.name })),
		...SYSTEM_VARIABLES.map((v) => ({ id: v.id, label: t(v.label) })),
	];

	if (integrationId === "email") {
		return (
			<EmailFields
				canLinkEditSubmission
				data={data}
				mentions={mentions}
				pdfTemplates={pdfTemplates}
				setData={setData}
			/>
		);
	}
	if (integrationId === "sharepoint") {
		return (
			<SharePointFields
				data={data}
				fields={fields}
				mentions={chatMentions}
				pdfTemplates={pdfTemplates}
				setData={setData}
				workspaceId={workspaceId}
			/>
		);
	}
	const chatTarget = CHAT_TARGETS[integrationId];
	if (chatTarget) {
		return (
			<ChatFields
				app={chatTarget.app}
				data={data}
				mentions={chatMentions}
				setData={setData}
				setSettings={setSettings}
				settings={settings}
				targetKey={chatTarget.key}
				targetLabel={chatTarget.label}
			/>
		);
	}
	if (WEBHOOK_AUTOMATION_IDS.has(integrationId)) {
		return <WebhookFields data={data} setData={setData} />;
	}
	return null;
}

/** The "Security" / "Payload" / "Advanced" settings groups for an integration, if it has any. */
function SettingsFor({
	integrationId,
	setSettings,
	settings,
}: {
	integrationId: string;
	setSettings: (settings: IntegrationSettings) => void;
	settings: IntegrationSettings;
}) {
	if (WEBHOOK_AUTOMATION_IDS.has(integrationId)) {
		return (
			<WebhookLikeSettingsFields
				integrationId={integrationId}
				setSettings={setSettings}
				settings={settings}
			/>
		);
	}
	if (integrationId === "discord") {
		return (
			<DiscordSettingsFields setSettings={setSettings} settings={settings} />
		);
	}
	if (integrationId === "telegram") {
		return (
			<TelegramSettingsFields setSettings={setSettings} settings={settings} />
		);
	}
	return null;
}

export default function IntegrationDialog({
	existing,
	form,
	integrationId,
	name,
	onOpenChange,
	open,
}: {
	existing: IntegrationRecord | null;
	form: FormDto;
	integrationId: string;
	/** Display name from the catalogue, e.g. "n8n" — falls back to a capitalized id. */
	name?: string;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [data, setData] = useState<IntegrationData>({});
	const [settings, setSettings] = useState<IntegrationSettings>({});
	const [source, setSource] = useState<PreviewSource>("sample");
	const [active, setActive] = useState(true);
	const [condition, setCondition] = useState<SimpleCondition | null>(null);
	const isIncoming = integrationId === INCOMING_WEBHOOK_ID;
	// An incoming webhook needs a saved row (and so an id) before it has a URL.
	const [incomingId, setIncomingId] = useState<string | null>(
		existing?.id ?? null
	);

	const fields = answerFields(
		form.properties as FormField[],
		form.removedProperties as FormField[]
	);
	const pdfTemplatesQuery = useQuery(
		trpc.pdf.list.queryOptions({ formId: form.id })
	);
	const pdfTemplates: PdfTemplateOption[] = (pdfTemplatesQuery.data ?? []).map(
		(template) => ({ id: template.id, name: template.name })
	);

	useEffect(() => {
		setData(existing?.data ?? {});
		setSettings(existing?.settings ?? {});
		setActive((existing?.status ?? "active") === "active");
		setCondition(logicToCondition(existing?.logic ?? null));
	}, [existing]);

	const invalidate = () =>
		queryClient.invalidateQueries({
			queryKey: trpc.integration.list.queryKey(),
		});

	const create = useMutation(
		trpc.integration.create.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await invalidate();
				toast.success(t("Integration added"));
				onOpenChange(false);
			},
		})
	);
	const update = useMutation(
		trpc.integration.update.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await invalidate();
				toast.success(t("Integration updated"));
				onOpenChange(false);
			},
		})
	);

	const createIncoming = useMutation(
		trpc.integration.create.mutationOptions({
			onError: (error) => toast.error(error.message),
		})
	);
	const [refreshing, setRefreshing] = useState(false);

	/** Pulls the server-written keys (URL, last sample) into the open dialog, keeping unsaved edits. */
	async function refreshIncoming(id: string) {
		setRefreshing(true);
		try {
			const rows = await queryClient.fetchQuery({
				...trpc.integration.list.queryOptions({ formId: form.id }),
				staleTime: 0,
			});
			const row = rows.find((r) => r.id === id);
			if (row) {
				const server = row.data as IntegrationData;
				setData((current) => {
					const next = { ...current };
					for (const key of INCOMING_SERVER_KEYS) {
						next[key] = server[key];
					}
					return next;
				});
			}
		} finally {
			setRefreshing(false);
		}
	}

	async function startIncoming() {
		const { id } = await createIncoming.mutateAsync({
			data: {},
			formId: form.id,
			integrationId,
			logic: null,
			settings: {},
			status: "active",
		});
		setIncomingId(id);
		await invalidate();
		await refreshIncoming(id);
	}

	const isPending =
		create.isPending || update.isPending || createIncoming.isPending;

	const save = () => {
		const logic = conditionToLogic(condition, fields);
		const status = active ? "active" : "inactive";
		const savedId = existing?.id ?? incomingId;
		if (savedId) {
			update.mutate({
				data,
				formId: form.id,
				id: savedId,
				logic,
				settings,
				status,
			});
		} else {
			create.mutate({
				data,
				formId: form.id,
				integrationId,
				logic,
				settings,
				status,
			});
		}
	};

	const displayName =
		name ?? `${integrationId.charAt(0).toUpperCase()}${integrationId.slice(1)}`;
	const description = DESCRIPTIONS[integrationId];

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent
				className={cn(
					"max-h-[92vh] overflow-y-auto sm:max-w-3xl",
					// Column mapping needs room for the column, its type and the source side by side.
					integrationId === "sharepoint" && "sm:max-w-6xl"
				)}
			>
				<DialogHeader>
					<DialogTitle>{displayName}</DialogTitle>
					{description ? (
						<DialogDescription>{description}</DialogDescription>
					) : null}
				</DialogHeader>

				{isIncoming ? (
					<IncomingBody
						data={data}
						form={form}
						incomingId={incomingId}
						onRefresh={() => incomingId && refreshIncoming(incomingId)}
						onStart={startIncoming}
						refreshing={refreshing}
						setData={setData}
						setSettings={setSettings}
						settings={settings}
						starting={createIncoming.isPending}
					/>
				) : (
					<OutgoingBody
						computedVariables={form.computedVariables as ComputedVariable[]}
						condition={condition}
						data={data}
						existingId={existing?.id}
						fields={fields}
						formId={form.id}
						integrationId={integrationId}
						pdfTemplates={pdfTemplates}
						setCondition={setCondition}
						setData={setData}
						setSettings={setSettings}
						setSource={setSource}
						settings={settings}
						source={source}
						workspaceId={form.workspaceId}
					/>
				)}

				<div className="flex items-center justify-between gap-3 border-border border-t pt-4">
					<Label htmlFor="integration-active">{t("Active")}</Label>
					<Switch
						checked={active}
						id="integration-active"
						onCheckedChange={setActive}
					/>
				</div>

				<DialogFooter>
					<Button
						disabled={isPending || (isIncoming && !incomingId)}
						onClick={save}
					>
						{isPending ? t("Saving…") : t("Save")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** Setup for an incoming webhook: a button to create its URL, then the panel. */
function IncomingBody({
	data,
	form,
	incomingId,
	onRefresh,
	onStart,
	refreshing,
	setData,
	setSettings,
	settings,
	starting,
}: {
	data: IntegrationData;
	form: FormDto;
	incomingId: string | null;
	onRefresh: () => void;
	onStart: () => void;
	refreshing: boolean;
	setData: (data: IntegrationData) => void;
	setSettings: (settings: IntegrationSettings) => void;
	settings: IntegrationSettings;
	starting: boolean;
}) {
	if (!incomingId) {
		return (
			<div className="space-y-3 rounded-xl border border-border border-dashed p-4 text-sm">
				<p>
					{t(
						"Get a URL that other tools can send leads to. Each request becomes a submission of this form, with the same notifications and integrations as any other."
					)}
				</p>
				<Button disabled={starting} onClick={onStart} type="button">
					{starting ? t("Creating…") : t("Create webhook URL")}
				</Button>
			</div>
		);
	}
	return (
		<IncomingWebhookPanel
			data={data}
			form={form}
			integrationId={incomingId}
			onRefresh={onRefresh}
			refreshing={refreshing}
			setData={setData}
			setSettings={setSettings}
			settings={settings}
		/>
	);
}

/** Everything an outgoing integration shows: target, settings, condition, preview and test. */
function OutgoingBody({
	computedVariables,
	condition,
	data,
	existingId,
	fields,
	formId,
	integrationId,
	pdfTemplates,
	setCondition,
	setData,
	setSettings,
	setSource,
	settings,
	source,
	workspaceId,
}: {
	computedVariables: ComputedVariable[];
	condition: SimpleCondition | null;
	data: IntegrationData;
	existingId: string | undefined;
	fields: FormField[];
	formId: string;
	integrationId: string;
	pdfTemplates: PdfTemplateOption[];
	setCondition: (condition: SimpleCondition | null) => void;
	setData: (data: IntegrationData) => void;
	setSettings: (settings: IntegrationSettings) => void;
	setSource: (source: PreviewSource) => void;
	settings: IntegrationSettings;
	source: PreviewSource;
	workspaceId: string;
}) {
	// SharePoint writes through Microsoft's API rather than POSTing a body, so
	// there's no payload to preview: Send test creates a real (marked) item.
	const hasPayload = integrationId !== "sharepoint";
	return (
		<>
			{integrationId === "email" ? null : (
				<SetupHelpCard integrationId={integrationId} />
			)}

			<FieldsFor
				computedVariables={computedVariables}
				data={data}
				fields={fields}
				integrationId={integrationId}
				pdfTemplates={pdfTemplates}
				setData={setData}
				setSettings={setSettings}
				settings={settings}
				workspaceId={workspaceId}
			/>

			<SettingsFor
				integrationId={integrationId}
				setSettings={setSettings}
				settings={settings}
			/>

			<div className="space-y-2 border-border border-t pt-4">
				<ConditionPicker
					condition={condition}
					fields={fields}
					onChange={setCondition}
				/>
			</div>

			{integrationId === "email" ? null : (
				<div className="space-y-4 border-border border-t pt-4">
					{hasPayload ? (
						<DeliveryPreview
							data={data}
							formId={formId}
							integrationId={integrationId}
							onSourceChange={setSource}
							settings={settings}
							source={source}
						/>
					) : (
						<p className="text-muted-foreground text-xs">
							{t(
								'Send test adds a real item to the list, with "[Test]" in front of its Title, using your latest submission or sample answers.'
							)}
						</p>
					)}
					<TestSendButton
						data={data}
						formId={formId}
						id={existingId}
						integrationId={integrationId}
						settings={settings}
						source={source}
					/>
				</div>
			)}
		</>
	);
}
