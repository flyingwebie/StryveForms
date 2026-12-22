import type { FormDto } from "@StryveForms/api/lib/serialize";
import {
	autoMatchKey,
	type IncomingMapping,
	mappableFields,
} from "@StryveForms/forms/incoming-webhook";
import type { FormField } from "@StryveForms/forms/types";
import { t, tr } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import { Switch } from "@StryveForms/ui/components/switch";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	CopyIcon,
	EyeIcon,
	Loader2Icon,
	RefreshCwIcon,
	RotateCcwKeyIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/app/confirm-dialog";
import { dateLocale } from "@/lib/i18n";
import { useTRPC } from "@/utils/trpc";

import { CodeBlock } from "../code-block";
import type { IntegrationData, IntegrationSettings } from "./field-groups";

const AUTO = "__auto__";
const SKIP = "__skip__";
const MAX_SAMPLE_CHARS = 40;

function copy(text: string, what: string) {
	navigator.clipboard.writeText(text);
	toast.success(t("{what} copied", { what }));
}

function sampleText(value: unknown): string {
	const text = Array.isArray(value) ? value.join(", ") : String(value ?? "");
	return text.length > MAX_SAMPLE_CHARS
		? `${text.slice(0, MAX_SAMPLE_CHARS)}…`
		: text;
}

/** Where the sending tool posts, with its token. */
function UrlSection({
	data,
	formId,
	integrationId,
}: {
	data: IntegrationData;
	formId: string;
	integrationId: string;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [secret, setSecret] = useState<{
		token: string;
		urlWithToken: string;
	} | null>(null);
	const onSecret = (result: { token: string; urlWithToken: string }) =>
		setSecret(result);
	const reveal = useMutation(
		trpc.integration.incomingReveal.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: onSecret,
		})
	);
	const rotate = useMutation(
		trpc.integration.incomingRotate.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async (result) => {
				onSecret(result);
				await queryClient.invalidateQueries({
					queryKey: trpc.integration.list.queryKey(),
				});
				toast.success(t("New token created. The old URL no longer works."));
			},
		})
	);
	const [confirmRotate, setConfirmRotate] = useState(false);
	const url = typeof data.url === "string" ? data.url : "";
	const hint = typeof data.token_hint === "string" ? data.token_hint : "";

	return (
		<div className="space-y-3">
			<div className="space-y-1.5">
				<Label>{t("Webhook URL")}</Label>
				<p className="text-muted-foreground text-xs">
					{tr(
						"Paste this into the tool that sends your leads (Zapier, Make, n8n, a CRM, your website's server…). Send a <0>POST</0> with a JSON body or form fields. Each request becomes one submission.",
						{ 0: (text) => <code>{text}</code> }
					)}
				</p>
				<div className="flex gap-2">
					<Input
						className="font-mono text-xs"
						readOnly
						value={
							secret?.urlWithToken ??
							`${url}?token=${hint ? `sfh_…${hint}` : "…"}`
						}
					/>
					{secret ? (
						<Button
							onClick={() => copy(secret.urlWithToken, "URL")}
							type="button"
							variant="outline"
						>
							<CopyIcon /> {t("Copy")}
						</Button>
					) : (
						<Button
							disabled={reveal.isPending}
							onClick={() => reveal.mutate({ formId, id: integrationId })}
							type="button"
							variant="outline"
						>
							{reveal.isPending ? (
								<Loader2Icon className="animate-spin" />
							) : (
								<EyeIcon />
							)}
							{t("Show")}
						</Button>
					)}
				</div>
			</div>
			{secret ? (
				<CodeBlock
					code={`curl -X POST '${url}' \\\n  -H 'Authorization: Bearer ${secret.token}' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"name": "Ada Lovelace", "email": "ada@example.com"}'`}
					filename="example.sh"
				/>
			) : null}
			<div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-xs">
				<span>
					{tr(
						"The token can also go in an <0>Authorization: Bearer</0> or <1>X-Webhook-Token</1> header. Add <2>&test=1</2> to send a sample without saving a lead.",
						{
							0: (text) => <code>{text}</code>,
							1: (text) => <code>{text}</code>,
							2: (text) => <code>{text}</code>,
						}
					)}
				</span>
				<Button
					disabled={rotate.isPending}
					onClick={() => setConfirmRotate(true)}
					size="sm"
					type="button"
					variant="ghost"
				>
					<RotateCcwKeyIcon /> {t("New token")}
				</Button>
			</div>
			<ConfirmDialog
				confirmLabel={t("Create new token")}
				description={t(
					"The current URL stops working right away. Update it in every tool that sends leads here."
				)}
				loading={rotate.isPending}
				onConfirm={() =>
					rotate.mutate(
						{ formId, id: integrationId },
						{ onSettled: () => setConfirmRotate(false) }
					)
				}
				onOpenChange={setConfirmRotate}
				open={confirmRotate}
				title={t("Create a new token?")}
			/>
		</div>
	);
}

/** Which received key fills each form field, by field name. */
function MappingSection({
	data,
	fields,
	onRefresh,
	refreshing,
	setData,
}: {
	data: IntegrationData;
	fields: FormField[];
	onRefresh: () => void;
	refreshing: boolean;
	setData: (data: IntegrationData) => void;
}) {
	const mapping = (data.mapping ?? {}) as IncomingMapping;
	const sample = (data.last_payload ?? {}) as Record<string, unknown>;
	const receivedKeys = Object.keys(sample);
	const receivedAt =
		typeof data.last_payload_at === "string"
			? new Date(data.last_payload_at).toLocaleString(dateLocale())
			: null;

	function setField(fieldId: string, value: string) {
		const next = { ...mapping };
		if (value === AUTO) {
			delete next[fieldId];
		} else {
			next[fieldId] = value === SKIP ? "" : value;
		}
		setData({ ...data, mapping: next });
	}

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div>
					<Label>{t("Field mapping")}</Label>
					<p className="text-muted-foreground text-xs">
						{tr(
							'Each field takes the value of the key you choose. Left on "Automatic", a field takes the key that matches its name, so <0>full_name</0>, <1>Full Name</1> and <2>fullName</2> all fill "Full name".',
							{
								0: (text) => <code>{text}</code>,
								1: (text) => <code>{text}</code>,
								2: (text) => <code>{text}</code>,
							}
						)}
					</p>
				</div>
				<Button
					disabled={refreshing}
					onClick={onRefresh}
					size="sm"
					type="button"
					variant="outline"
				>
					<RefreshCwIcon className={refreshing ? "animate-spin" : ""} />
					{t("Check for a new sample")}
				</Button>
			</div>
			<p className="text-muted-foreground text-xs">
				{receivedAt
					? t("Keys from the last request ({receivedAt}).", { receivedAt })
					: t(
							"Nothing received yet. Send one request (a test with &test=1 is fine) to choose from its keys."
						)}
			</p>
			<div className="divide-y divide-border rounded-xl border border-border">
				{fields.map((field) => {
					const chosen = mapping[field.id];
					const auto = autoMatchKey(field, receivedKeys);
					let value = AUTO;
					if (chosen === "") {
						value = SKIP;
					} else if (chosen !== undefined) {
						value = chosen;
					}
					const shownKey = chosen === undefined ? auto : chosen;
					const options = [...receivedKeys];
					if (chosen && !options.includes(chosen)) {
						options.push(chosen);
					}
					return (
						<div
							className="grid items-center gap-2 p-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
							key={field.id}
						>
							<div className="min-w-0">
								<p className="truncate font-medium text-sm">{field.name}</p>
								<p className="truncate text-muted-foreground text-xs">
									{shownKey && shownKey in sample
										? `e.g. ${sampleText(sample[shownKey])}`
										: field.type.replaceAll("_", " ")}
								</p>
							</div>
							<NativeSelect
								aria-label={t("Key for {name}", { name: field.name })}
								className="w-full"
								onChange={(event) => setField(field.id, event.target.value)}
								size="sm"
								value={value}
							>
								<NativeSelectOption value={AUTO}>
									{auto
										? t("Automatic ({auto})", { auto })
										: t("Automatic (no match yet)")}
								</NativeSelectOption>
								{options.map((key) => (
									<NativeSelectOption key={key} value={key}>
										{key}
									</NativeSelectOption>
								))}
								<NativeSelectOption value={SKIP}>
									{t("Leave empty")}
								</NativeSelectOption>
							</NativeSelect>
						</div>
					);
				})}
			</div>
			<CustomKeyInput
				fields={fields}
				onAdd={(fieldId, key) => setField(fieldId, key)}
			/>
		</div>
	);
}

/** For a key the tool hasn't sent yet, e.g. `lead.contact.email`. */
function CustomKeyInput({
	fields,
	onAdd,
}: {
	fields: FormField[];
	onAdd: (fieldId: string, key: string) => void;
}) {
	const [fieldId, setFieldId] = useState(fields[0]?.id ?? "");
	const [key, setKey] = useState("");
	if (fields.length === 0) {
		return null;
	}
	return (
		<div className="flex flex-wrap items-end gap-2">
			<div className="space-y-1">
				<Label
					className="text-muted-foreground text-xs"
					htmlFor="custom-key-field"
				>
					{t("Map a key by hand")}
				</Label>
				<NativeSelect
					id="custom-key-field"
					onChange={(event) => setFieldId(event.target.value)}
					size="sm"
					value={fieldId}
				>
					{fields.map((field) => (
						<NativeSelectOption key={field.id} value={field.id}>
							{field.name}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</div>
			<Input
				aria-label={t("Key in the payload")}
				className="h-8 w-56 font-mono text-xs"
				onChange={(event) => setKey(event.target.value)}
				placeholder={t("lead.contact.email")}
				value={key}
			/>
			<Button
				disabled={!key.trim()}
				onClick={() => {
					onAdd(fieldId, key.trim());
					setKey("");
				}}
				size="sm"
				type="button"
				variant="outline"
			>
				{t("Use this key")}
			</Button>
		</div>
	);
}

/**
 * Settings for an Incoming webhook: its URL and token, signature checking,
 * and which received key fills which field.
 */
export function IncomingWebhookPanel({
	data,
	form,
	integrationId,
	onRefresh,
	refreshing,
	setData,
	setSettings,
	settings,
}: {
	data: IntegrationData;
	form: FormDto;
	integrationId: string;
	onRefresh: () => void;
	refreshing: boolean;
	setData: (data: IntegrationData) => void;
	setSettings: (settings: IntegrationSettings) => void;
	settings: IntegrationSettings;
}) {
	const fields = mappableFields(form.properties as FormField[]);
	return (
		<div className="space-y-6">
			<UrlSection data={data} formId={form.id} integrationId={integrationId} />
			<div className="flex items-start justify-between gap-3 rounded-xl border border-border p-3">
				<div>
					<Label htmlFor="incoming-signature">{t("Require a signature")}</Label>
					<p className="text-muted-foreground text-xs">
						{tr(
							"For senders that sign their requests. The token is then never sent: each request needs an <0>X-Signature-256: sha256=…</0> header, the HMAC-SHA256 of the raw body keyed with the token.",
							{ 0: (text) => <code>{text}</code> }
						)}
					</p>
				</div>
				<Switch
					checked={Boolean(settings.require_signature)}
					id="incoming-signature"
					onCheckedChange={(on) =>
						setSettings({ ...settings, require_signature: on })
					}
				/>
			</div>
			<MappingSection
				data={data}
				fields={fields}
				onRefresh={onRefresh}
				refreshing={refreshing}
				setData={setData}
			/>
		</div>
	);
}
