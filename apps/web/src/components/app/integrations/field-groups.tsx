import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Checkbox } from "@StryveForms/ui/components/checkbox";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import type { MentionItem } from "@StryveForms/ui/components/rich-text-editor";
import { RichTextEditor } from "@StryveForms/ui/components/rich-text-editor";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@StryveForms/ui/components/select";
import { Textarea } from "@StryveForms/ui/components/textarea";
import { cn } from "@StryveForms/ui/lib/utils";
import type { ReactNode } from "react";

import { SettingsSection } from "./settings-section";

export interface PdfTemplateOption {
	id: string;
	name: string;
}

const NONE_VALUE = "none";

/** "Attach PDF": pick a PDF template (or none) to generate and attach for this submission. */
export function AttachPdfField({
	data,
	pdfTemplates,
	setData,
}: {
	data: IntegrationData;
	pdfTemplates: PdfTemplateOption[];
	setData: (data: IntegrationData) => void;
}) {
	if (pdfTemplates.length === 0) {
		return null;
	}
	const value = str(data, "attach_pdf_template_id") || NONE_VALUE;
	return (
		<Field label={t("Attach PDF")}>
			<Select
				items={[
					{ label: t("None"), value: NONE_VALUE },
					...pdfTemplates.map((template) => ({
						label: template.name,
						value: template.id,
					})),
				]}
				onValueChange={(next) =>
					setData({
						...data,
						attach_pdf_template_id: next === NONE_VALUE ? "" : next,
					})
				}
				value={value}
			>
				<SelectTrigger className="w-full">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={NONE_VALUE}>{t("None")}</SelectItem>
					{pdfTemplates.map((template) => (
						<SelectItem key={template.id} value={template.id}>
							{template.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</Field>
	);
}

export type IntegrationData = Record<string, unknown>;

function str(data: IntegrationData, key: string) {
	return typeof data[key] === "string" ? (data[key] as string) : "";
}
function bool(data: IntegrationData, key: string) {
	return data[key] === true;
}

function Field({ children, label }: { children: ReactNode; label: string }) {
	return (
		<div className="space-y-1.5">
			<Label>{label}</Label>
			{children}
		</div>
	);
}

function CheckField({
	checked,
	label,
	onChange,
}: {
	checked: boolean;
	label: string;
	onChange: (checked: boolean) => void;
}) {
	return (
		<div className="flex items-center gap-2 text-sm">
			<Checkbox
				checked={checked}
				onCheckedChange={(c) => onChange(c === true)}
			/>
			<Label>{label}</Label>
		</div>
	);
}

/** A small segmented control for a short set of mutually-exclusive options. */
function OptionButtons<T extends string>({
	onChange,
	options,
	value,
}: {
	onChange: (value: T) => void;
	options: readonly { label: string; value: T }[];
	value: T;
}) {
	return (
		<div className="flex flex-wrap gap-2">
			{options.map((option) => (
				<Button
					key={option.value}
					onClick={() => onChange(option.value)}
					size="sm"
					type="button"
					variant={value === option.value ? "default" : "outline"}
				>
					{option.label}
				</Button>
			))}
		</div>
	);
}

export function EmailFields({
	canLinkEditSubmission,
	data,
	mentions,
	pdfTemplates,
	setData,
}: {
	canLinkEditSubmission: boolean;
	data: IntegrationData;
	mentions: MentionItem[];
	pdfTemplates: PdfTemplateOption[];
	setData: (data: IntegrationData) => void;
}) {
	return (
		<div className="space-y-4">
			<Field label={t("Send to")}>
				<Textarea
					onChange={(event) =>
						setData({ ...data, send_to: event.target.value })
					}
					placeholder={t("One email per line, or comma-separated")}
					value={str(data, "send_to")}
				/>
			</Field>
			<div className="grid grid-cols-2 gap-3">
				<Field label={t("Sender name")}>
					<Input
						onChange={(event) =>
							setData({ ...data, sender_name: event.target.value })
						}
						value={str(data, "sender_name")}
					/>
				</Field>
				<Field label={t("Reply-to")}>
					<Input
						onChange={(event) =>
							setData({ ...data, reply_to: event.target.value })
						}
						value={str(data, "reply_to")}
					/>
				</Field>
			</div>
			<Field label={t("Subject")}>
				<Input
					onChange={(event) =>
						setData({ ...data, subject: event.target.value })
					}
					value={str(data, "subject")}
				/>
			</Field>
			<Field label={t("Message")}>
				<RichTextEditor
					mentions={mentions}
					onChange={(html) => setData({ ...data, email_content: html })}
					toolbar="basic"
					value={str(data, "email_content")}
				/>
			</Field>
			<CheckField
				checked={bool(data, "include_submission_data")}
				label={t("Include submission data")}
				onChange={(v) => setData({ ...data, include_submission_data: v })}
			/>
			<CheckField
				checked={bool(data, "include_hidden_fields_submission_data")}
				label={t("Include hidden fields")}
				onChange={(v) =>
					setData({ ...data, include_hidden_fields_submission_data: v })
				}
			/>
			{canLinkEditSubmission ? (
				<CheckField
					checked={bool(data, "link_edit_submission")}
					label={t("Include a link to edit the submission")}
					onChange={(v) => setData({ ...data, link_edit_submission: v })}
				/>
			) : null}
			<AttachPdfField
				data={data}
				pdfTemplates={pdfTemplates}
				setData={setData}
			/>
		</div>
	);
}

export function WebhookFields({
	data,
	setData,
}: {
	data: IntegrationData;
	setData: (data: IntegrationData) => void;
}) {
	return (
		<div className="space-y-4">
			<Field label={t("Webhook URL")}>
				<Input
					onChange={(event) =>
						setData({ ...data, webhook_url: event.target.value })
					}
					placeholder="https://"
					value={str(data, "webhook_url")}
				/>
			</Field>
			<Field label={t("Signing secret (optional)")}>
				<Input
					onChange={(event) =>
						setData({ ...data, webhook_secret: event.target.value })
					}
					value={str(data, "webhook_secret")}
				/>
			</Field>
			<Field label={t("Extra headers (one per line, key: value)")}>
				<Textarea
					onChange={(event) =>
						setData({ ...data, webhook_headers: event.target.value })
					}
					placeholder={t("X-Custom-Header: value")}
					value={str(data, "webhook_headers")}
				/>
			</Field>
		</div>
	);
}

/** What a chat message adds under its text. Each is on unless turned off, like the server. */
function ChatOptions({
	data,
	setData,
}: {
	data: IntegrationData;
	setData: (data: IntegrationData) => void;
}) {
	return (
		<div className="space-y-2">
			<CheckField
				checked={data.include_submission_data !== false}
				label={t("Include submission data")}
				onChange={(v) => setData({ ...data, include_submission_data: v })}
			/>
			<CheckField
				checked={data.link_open_form !== false}
				label={t("Include a link to open the form")}
				onChange={(v) => setData({ ...data, link_open_form: v })}
			/>
			<CheckField
				checked={data.link_edit_form !== false}
				label={t("Include a link to the submissions")}
				onChange={(v) => setData({ ...data, link_edit_form: v })}
			/>
		</div>
	);
}

interface ChatFormatOption {
	label: string;
	toolbar: "chat" | "chat-no-underline" | "none";
	value: string;
}

/** Each chat app's formats (first is the default) and what its messages can show. */
const CHAT_APPS = {
	discord: {
		formats: [
			{ label: t("Rich embed"), toolbar: "chat", value: "embed" },
			{ label: t("Plain text"), toolbar: "none", value: "simple" },
		],
		settingKey: "format",
	},
	slack: {
		formats: [
			{ label: t("Rich"), toolbar: "chat-no-underline", value: "blocks" },
			{ label: t("Plain text"), toolbar: "none", value: "simple" },
		],
		settingKey: "format",
	},
	telegram: {
		formats: [
			{ label: "MarkdownV2", toolbar: "chat", value: "MarkdownV2" },
			{ label: "HTML", toolbar: "chat", value: "HTML" },
			{ label: t("Plain text"), toolbar: "none", value: "None" },
		],
		settingKey: "parse_mode",
	},
} satisfies Record<string, { formats: ChatFormatOption[]; settingKey: string }>;

/** Shows formatting as ordinary text: what a plain-text message will look like. */
const PLAIN_LOOK = cn(
	"[&_a]:font-normal [&_a]:text-inherit [&_a]:no-underline",
	"[&_em]:not-italic [&_s]:no-underline [&_strong]:font-normal [&_u]:no-underline",
	"[&_blockquote]:border-0 [&_blockquote]:p-0 [&_blockquote]:font-normal [&_blockquote]:not-italic",
	"[&_code]:bg-transparent [&_code]:p-0 [&_code]:font-normal [&_code]:font-sans [&_pre]:bg-transparent [&_pre]:p-0 [&_pre]:text-inherit"
);

export function ChatFields({
	app,
	data,
	mentions,
	setData,
	setSettings,
	settings,
	targetKey,
	targetLabel,
}: {
	app: keyof typeof CHAT_APPS;
	data: IntegrationData;
	mentions: MentionItem[];
	setData: (data: IntegrationData) => void;
	setSettings: (settings: IntegrationSettings) => void;
	settings: IntegrationSettings;
	/** Where the message goes: a webhook URL or a chat ID. */
	targetKey: string;
	targetLabel: string;
}) {
	const { settingKey } = CHAT_APPS[app];
	const formats: ChatFormatOption[] = CHAT_APPS[app].formats;
	const format =
		formats.find((option) => option.value === settings[settingKey]) ??
		formats[0];
	const isPlain = format?.toolbar === "none";
	return (
		<div className="space-y-4">
			<Field label={targetLabel}>
				<Input
					onChange={(event) =>
						setData({ ...data, [targetKey]: event.target.value })
					}
					placeholder={app === "telegram" ? undefined : "https://"}
					value={str(data, targetKey)}
				/>
			</Field>
			<Field label={t("Formatting")}>
				<OptionButtons
					onChange={(value) =>
						setSettings({ ...settings, [settingKey]: value })
					}
					options={formats}
					value={format?.value ?? ""}
				/>
			</Field>
			<Field label={t("Message")}>
				<RichTextEditor
					className={isPlain ? PLAIN_LOOK : undefined}
					mentions={mentions}
					onChange={(html) => setData({ ...data, message: html })}
					placeholder={t("New form submission")}
					showMentionChips
					toolbar={format?.toolbar}
					value={str(data, "message")}
				/>
				{isPlain ? (
					<p className="text-muted-foreground text-xs">
						{t(
							"Sent without formatting. Any formatting you added is kept in case you switch back."
						)}
					</p>
				) : null}
			</Field>
			<ChatOptions data={data} setData={setData} />
		</div>
	);
}

/* ------------------------------ Settings groups --------------------------- */
/** "Security" / "Payload" / "Advanced" settings, stored separately from the
 * fields above in `formIntegration.settings`. One set of components per
 * integration family, shared across every dialog that needs them. */

export type IntegrationSettings = Record<string, unknown>;

function num(settings: IntegrationSettings, key: string, fallback: number) {
	const value = settings[key];
	return typeof value === "number" ? value : fallback;
}

const AUTH_TYPE_OPTIONS = [
	{ label: t("None"), value: "none" },
	{ label: t("Bearer"), value: "bearer" },
	{ label: t("Basic"), value: "basic" },
	{ label: t("API key"), value: "api_key" },
] as const;

const PAYLOAD_SHAPE_OPTIONS = [
	{
		label: t("Classic (OpnForm)"),
		preview: '{ "data":\n  { "email": "…" } }',
		value: "classic",
	},
	{
		label: t("Nested"),
		preview: '{ "email":\n  { "value": "…" } }',
		value: "nested",
	},
	{ label: t("Flat"), preview: '{ "email":\n  "jamie@…" }', value: "flat" },
	{
		label: t("By name"),
		preview: '{ "Email":\n  "jamie@…" }',
		value: "named",
	},
] as const;

/** Matches the server's `defaultPayloadStyle`: what a new integration starts with. */
function defaultPayloadStyle(integrationId: string): string {
	if (integrationId === "webhook") {
		return "classic";
	}
	if (integrationId === "power_automate") {
		return "named";
	}
	return "nested";
}

/** The "Payload shape" radio tiles: a label, a short JSON preview, and a
 * selection ring — matches the field-data-shape picker shown for every
 * webhook-like integration. */
function PayloadShapeField({
	onChange,
	value,
}: {
	onChange: (value: string) => void;
	value: string;
}) {
	return (
		<div className="space-y-2">
			<div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
				{PAYLOAD_SHAPE_OPTIONS.map((option) => (
					<button
						className={cn(
							"flex flex-col gap-2 rounded-xl border p-3 text-left transition-colors",
							value === option.value
								? "border-primary ring-1 ring-primary"
								: "border-border hover:border-foreground/20"
						)}
						key={option.value}
						onClick={() => onChange(option.value)}
						type="button"
					>
						<span className="flex items-center gap-2 font-medium text-sm">
							<span
								className={cn(
									"size-3.5 shrink-0 rounded-full border",
									value === option.value
										? "border-primary bg-primary"
										: "border-input"
								)}
							/>
							{option.label}
						</span>
						<pre className="whitespace-pre-wrap rounded-md bg-muted/60 p-2 font-mono text-[11px] text-muted-foreground leading-tight">
							{option.preview}
						</pre>
					</button>
				))}
			</div>
			<p className="text-muted-foreground text-xs">
				{t(
					"Flat is the easiest shape for no-code tools like Zapier or Make to map fields from. By name uses each field's label as its key, which reads best in Power Automate and SharePoint."
				)}
			</p>
		</div>
	);
}

/** Security / Payload / Advanced for webhook, n8n, Zapier, Make, Pabbly,
 * Activepieces, Albato — they're all a plain JSON POST, so one settings UI
 * covers all seven. */
export function WebhookLikeSettingsFields({
	integrationId,
	setSettings,
	settings,
}: {
	integrationId: string;
	setSettings: (settings: IntegrationSettings) => void;
	settings: IntegrationSettings;
}) {
	const authType = str(settings, "auth_type") || "none";
	return (
		<div className="-mx-2 divide-y divide-border">
			<SettingsSection
				description={t(
					"Lets the receiving end verify a request really came from this form."
				)}
				title={t("Security")}
			>
				<Field label={t("Authentication")}>
					<OptionButtons
						onChange={(value) => setSettings({ ...settings, auth_type: value })}
						options={AUTH_TYPE_OPTIONS}
						value={authType}
					/>
				</Field>
				{authType === "bearer" ? (
					<Field label={t("Bearer token")}>
						<Input
							onChange={(event) =>
								setSettings({ ...settings, auth_token: event.target.value })
							}
							placeholder={t("Sent as Authorization: Bearer <token>")}
							value={str(settings, "auth_token")}
						/>
					</Field>
				) : null}
				{authType === "basic" ? (
					<div className="grid grid-cols-2 gap-3">
						<Field label={t("Username")}>
							<Input
								onChange={(event) =>
									setSettings({
										...settings,
										auth_username: event.target.value,
									})
								}
								value={str(settings, "auth_username")}
							/>
						</Field>
						<Field label={t("Password")}>
							<Input
								onChange={(event) =>
									setSettings({
										...settings,
										auth_password: event.target.value,
									})
								}
								type="password"
								value={str(settings, "auth_password")}
							/>
						</Field>
					</div>
				) : null}
				{authType === "api_key" ? (
					<div className="grid grid-cols-2 gap-3">
						<Field label={t("Header name")}>
							<Input
								onChange={(event) =>
									setSettings({
										...settings,
										auth_header_name: event.target.value,
									})
								}
								placeholder={t("X-API-Key")}
								value={str(settings, "auth_header_name")}
							/>
						</Field>
						<Field label={t("Header value")}>
							<Input
								onChange={(event) =>
									setSettings({
										...settings,
										auth_header_value: event.target.value,
									})
								}
								value={str(settings, "auth_header_value")}
							/>
						</Field>
					</div>
				) : null}
				<p className="text-muted-foreground text-xs">
					{t(
						"Setting a signing secret above also adds an HMAC signature header — configure its name, algorithm and whether to include a timestamp here."
					)}
				</p>
				<div className="grid grid-cols-2 gap-3">
					<Field label={t("Signature header name")}>
						<Input
							onChange={(event) =>
								setSettings({
									...settings,
									hmac_header_name: event.target.value,
								})
							}
							placeholder={t("X-Webhook-Signature")}
							value={str(settings, "hmac_header_name")}
						/>
					</Field>
					<Field label={t("Signature algorithm")}>
						<Select
							items={[
								{ label: "SHA-256", value: "sha256" },
								{ label: "SHA-1", value: "sha1" },
							]}
							onValueChange={(value) =>
								setSettings({ ...settings, hmac_algorithm: value })
							}
							value={str(settings, "hmac_algorithm") || "sha256"}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="sha256">{t("SHA-256")}</SelectItem>
								<SelectItem value="sha1">{t("SHA-1")}</SelectItem>
							</SelectContent>
						</Select>
					</Field>
				</div>
				<CheckField
					checked={bool(settings, "hmac_include_timestamp")}
					label={t(
						"Include a timestamp header (helps the receiver reject old/replayed requests)"
					)}
					onChange={(v) =>
						setSettings({ ...settings, hmac_include_timestamp: v })
					}
				/>
			</SettingsSection>

			<SettingsSection
				description={t("Controls the shape of the JSON body this form sends.")}
				title={t("Payload shape")}
			>
				<PayloadShapeField
					onChange={(value) =>
						setSettings({ ...settings, payload_style: value })
					}
					value={
						str(settings, "payload_style") || defaultPayloadStyle(integrationId)
					}
				/>
				<CheckField
					checked={settings.include_metadata !== false}
					label={t(
						"Include metadata (e.g. UTM/referrer attribution), when available"
					)}
					onChange={(v) => setSettings({ ...settings, include_metadata: v })}
				/>
			</SettingsSection>

			<SettingsSection
				description={t("Delivery timing — rarely needs changing.")}
				title={t("Advanced")}
			>
				<Field label={t("Timeout (seconds)")}>
					<Input
						max={60}
						min={1}
						onChange={(event) =>
							setSettings({
								...settings,
								timeout_seconds: Number(event.target.value) || 10,
							})
						}
						type="number"
						value={String(num(settings, "timeout_seconds", 10))}
					/>
				</Field>
				<CheckField
					checked={bool(settings, "retry_on_failure")}
					label={t("Retry once after a short delay if the first attempt fails")}
					onChange={(v) => setSettings({ ...settings, retry_on_failure: v })}
				/>
			</SettingsSection>
		</div>
	);
}

/** Slack: payload format only — the webhook URL is the only credential, and
 * channel/username/icon can't be overridden per Slack's own docs. */
/** Discord: username/avatar/thread overrides are genuinely supported (unlike Slack). */
export function DiscordSettingsFields({
	setSettings,
	settings,
}: {
	setSettings: (settings: IntegrationSettings) => void;
	settings: IntegrationSettings;
}) {
	return (
		<div className="-mx-2 divide-y divide-border">
			<SettingsSection
				description={t("How the post appears in Discord.")}
				title={t("Appearance")}
			>
				<div className="grid grid-cols-2 gap-3">
					<Field label={t("Bot name override")}>
						<Input
							onChange={(event) =>
								setSettings({ ...settings, username: event.target.value })
							}
							placeholder={t("Defaults to this app's name")}
							value={str(settings, "username")}
						/>
					</Field>
					<Field label={t("Avatar URL override")}>
						<Input
							onChange={(event) =>
								setSettings({ ...settings, avatar_url: event.target.value })
							}
							placeholder="https://"
							value={str(settings, "avatar_url")}
						/>
					</Field>
				</div>
			</SettingsSection>
			<SettingsSection
				description={t("Post into a specific thread.")}
				title={t("Advanced")}
			>
				<Field label={t("Thread ID (optional)")}>
					<Input
						onChange={(event) =>
							setSettings({ ...settings, thread_id: event.target.value })
						}
						placeholder={t(
							"Posts into this channel's default location if empty"
						)}
						value={str(settings, "thread_id")}
					/>
				</Field>
			</SettingsSection>
		</div>
	);
}

/** Telegram: parse mode and silent delivery. */
export function TelegramSettingsFields({
	setSettings,
	settings,
}: {
	setSettings: (settings: IntegrationSettings) => void;
	settings: IntegrationSettings;
}) {
	return (
		<div className="-mx-2 divide-y divide-border">
			<SettingsSection
				description={t("Delivery behavior.")}
				title={t("Advanced")}
			>
				<CheckField
					checked={bool(settings, "silent")}
					label={t("Send silently (no notification sound)")}
					onChange={(v) => setSettings({ ...settings, silent: v })}
				/>
			</SettingsSection>
		</div>
	);
}
