import type { FormDto } from "@StryveForms/api/lib/serialize";
import { isInputType } from "@StryveForms/forms/blocks";
import { type FormField, fieldOptions } from "@StryveForms/forms/types";
import { t, tr } from "@StryveForms/i18n/t";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@StryveForms/ui/components/alert";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import { Switch } from "@StryveForms/ui/components/switch";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@StryveForms/ui/components/table";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@StryveForms/ui/components/tabs";
import { Textarea } from "@StryveForms/ui/components/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CopyIcon, KeyRoundIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/utils/trpc";
import { CodeBlock } from "../code-block";

const LINE_BREAK = /\r?\n/;
const SAMPLE_VALUES: Record<string, string> = {
	checkbox: "true",
	date: '"2026-01-31"',
	email: '"ada@example.com"',
	number: "3",
	rating: "4",
	scale: "7",
	slider: "50",
};

function copy(text: string) {
	navigator.clipboard.writeText(text);
	toast.success(t("Copied to clipboard"));
}

function sampleValue(field: FormField): string {
	if (field.type === "select" || field.type === "multi_select") {
		const options = fieldOptions(field);
		const first = JSON.stringify(options[0]?.name ?? t("Option"));
		return field.type === "select" ? first : `[${first}]`;
	}
	return SAMPLE_VALUES[field.type] ?? '"…"';
}

function sampleData(fields: FormField[], indent: string): string {
	const lines = fields
		.slice(0, 6)
		.map(
			(field) => `${indent}${JSON.stringify(field.id)}: ${sampleValue(field)},`
		);
	return lines.length > 0
		? lines.join("\n")
		: `${indent}// "field_id": "answer"`;
}

function browserSnippet(endpoint: string, fields: FormField[]): string {
	return `const response = await fetch("${endpoint}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    captchaToken, // from the captcha widget on your page (required)
    data: {
${sampleData(fields, "      ")}
    },
  }),
});
const result = await response.json();
if (!result.ok) {
  // result.error.fields has one message per field id
  console.log(result.error.message, result.error.fields);
}`;
}

function serverSnippet(endpoint: string, fields: FormField[]): string {
	return `// Runs on your server. Keep the submit key out of the browser.
const response = await fetch("${endpoint}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: \`Bearer \${process.env.STRYVEFORMS_SUBMIT_KEY}\`,
    // Tell StryveForms who the visitor is (used for limits and submission details)
    "X-Respondent-IP": visitorIp,
    "X-Respondent-User-Agent": request.headers.get("user-agent") ?? "",
    "X-Respondent-Referer": request.headers.get("referer") ?? "",
    // Optional: a retry with the same key is never stored twice
    "Idempotency-Key": crypto.randomUUID(),
  },
  body: JSON.stringify({
    data: {
${sampleData(fields, "      ")}
    },
  }),
});`;
}

function htmlSnippet(endpoint: string, fields: FormField[]): string {
	const inputs = fields
		.slice(0, 4)
		.map((field) => {
			const type = field.type === "email" ? "email" : "text";
			const required = field.required ? " required" : "";
			return `  <label>${field.name} <input type="${type}" name="${field.id}"${required}></label>`;
		})
		.join("\n");
	return `<form action="${endpoint}" method="post">
${inputs || '  <input name="field_id">'}
  <!-- Required: put your captcha widget here -->
  <!-- Leave empty: bots fill it in, people never see it -->
  <input type="text" name="_gotcha" tabindex="-1" autocomplete="off" hidden>
  <!-- Optional: a page on an allowed website to return to -->
  <input type="hidden" name="_redirect" value="https://example.com/thank-you">
  <button type="submit">Send</button>
</form>`;
}

function useFormRefresh(formId: string) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	return () =>
		queryClient.invalidateQueries({
			queryKey: trpc.form.get.queryKey({ id: formId }),
		});
}

function FieldIdTable({ fields }: { fields: FormField[] }) {
	if (fields.length === 0) {
		return (
			<p className="text-muted-foreground text-sm">
				{t("This form has no fields yet. Add them in the editor first.")}
			</p>
		);
	}
	return (
		<div className="overflow-x-auto rounded-xl border border-border">
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead>{t("Field ID")}</TableHead>
						<TableHead>{t("Label")}</TableHead>
						<TableHead>{t("Type")}</TableHead>
						<TableHead>{t("Required")}</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{fields.map((field) => (
						<TableRow key={field.id}>
							<TableCell>
								<button
									className="rounded font-mono text-xs hover:underline"
									onClick={() => copy(field.id)}
									title={t("Copy field ID")}
									type="button"
								>
									{field.id}
								</button>
							</TableCell>
							<TableCell>{field.name}</TableCell>
							<TableCell className="text-muted-foreground">
								{field.type}
								{field.hidden ? ` ${t("(hidden)")}` : ""}
							</TableCell>
							<TableCell>{field.required ? t("Yes") : t("No")}</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</div>
	);
}

const ACCESS_OPTIONS = [
	{
		access: "off",
		description: t("Nobody can send answers this way."),
		label: t("Off"),
	},
	{
		access: "server",
		description: t(
			"Most secure. Only your server, with the submit key. The public form page is closed too."
		),
		label: t("My server only"),
	},
	{
		access: "browser",
		description: t(
			"For static sites. Pages on the allowed websites, and every submission must pass a captcha."
		),
		label: t("My website's pages"),
	},
] as const;

/** Who may send answers. Off until the owner chooses. */
function AccessChoice({ form }: { form: FormDto }) {
	const trpc = useTRPC();
	const refresh = useFormRefresh(form.id);
	const save = useMutation(
		trpc.form.setWebsiteAccess.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await refresh();
				toast.success(t("Access saved"));
			},
		})
	);
	return (
		<fieldset className="space-y-2" disabled={save.isPending}>
			<legend className="mb-2 font-medium text-sm">
				{t("Who can send answers")}
			</legend>
			{ACCESS_OPTIONS.map((option) => (
				<label
					className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 has-checked:border-primary"
					htmlFor={`access-${option.access}`}
					key={option.access}
				>
					<input
						checked={form.website.access === option.access}
						className="mt-1 accent-primary"
						id={`access-${option.access}`}
						name="website-access"
						onChange={() => save.mutate({ access: option.access, id: form.id })}
						type="radio"
					/>
					<span className="text-sm">
						<span className="block font-medium">{option.label}</span>
						<span className="text-muted-foreground">{option.description}</span>
					</span>
				</label>
			))}
			{form.website.access === "server" && !form.website.hasSubmitKey ? (
				<p className="text-destructive text-sm">
					{t(
						"Create a submit key below. Until then every submission is refused."
					)}
				</p>
			) : null}
			{form.website.access === "browser" && !form.useCaptcha ? (
				<p className="text-destructive text-sm">
					{t(
						"Turn on the captcha in the form's settings. Until then every browser submission is refused."
					)}
				</p>
			) : null}
		</fieldset>
	);
}

function AllowedWebsites({ form }: { form: FormDto }) {
	const trpc = useTRPC();
	const refresh = useFormRefresh(form.id);
	const id = useId();
	const [text, setText] = useState(form.website.allowedOrigins.join("\n"));
	const save = useMutation(
		trpc.form.setWebsiteAccess.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async (website) => {
				setText(website.allowedOrigins.join("\n"));
				await refresh();
				toast.success(t("Allowed websites saved"));
			},
		})
	);
	const origins = text
		.split(LINE_BREAK)
		.map((line) => line.trim())
		.filter(Boolean);

	return (
		<div className="space-y-2">
			<Label htmlFor={id}>{t("Allowed websites")}</Label>
			<p className="text-muted-foreground text-sm">
				{tr(
					"Websites whose pages may send answers straight from the visitor's browser. One per line, for example <0>https://example.com</0>. Use <1>https://*.example.com</1> for every subdomain. Not needed when your server sends the answers with a submit key.",
					{
						0: (chunk) => <span className="font-mono text-xs">{chunk}</span>,
						1: (chunk) => <span className="font-mono text-xs">{chunk}</span>,
					}
				)}
			</p>
			<Textarea
				className="font-mono text-xs"
				id={id}
				onChange={(event) => setText(event.target.value)}
				placeholder="https://example.com"
				rows={3}
				value={text}
			/>
			<Button
				disabled={save.isPending}
				onClick={() => save.mutate({ allowedOrigins: origins, id: form.id })}
				size="sm"
			>
				{save.isPending ? t("Saving…") : t("Save websites")}
			</Button>
		</div>
	);
}

function FieldLock({ form }: { form: FormDto }) {
	const trpc = useTRPC();
	const refresh = useFormRefresh(form.id);
	const id = useId();
	const toggle = useMutation(
		trpc.form.setWebsiteAccess.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async (website) => {
				await refresh();
				toast.success(
					website.lockFieldIds ? t("Field IDs locked") : t("Field IDs unlocked")
				);
			},
		})
	);
	return (
		<div className="flex items-start justify-between gap-4 rounded-xl border border-border p-4">
			<div className="space-y-1">
				<Label htmlFor={id}>{t("Lock field IDs and link")}</Label>
				<p className="text-muted-foreground text-sm">
					{t(
						"Your website sends answers by field ID. While this is on, fields can't be renamed or removed and the form's link can't change, so an edit here never breaks your website. You can still add fields and change labels."
					)}
				</p>
			</div>
			<Switch
				checked={form.website.lockFieldIds}
				disabled={toggle.isPending}
				id={id}
				onCheckedChange={(checked) =>
					toggle.mutate({ id: form.id, lockFieldIds: checked })
				}
			/>
		</div>
	);
}

function SubmitKey({ form }: { form: FormDto }) {
	const trpc = useTRPC();
	const refresh = useFormRefresh(form.id);
	const [newKey, setNewKey] = useState<string | null>(null);
	const create = useMutation(
		trpc.form.createSubmitKey.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async (result) => {
				setNewKey(result.key);
				await refresh();
			},
		})
	);
	const revoke = useMutation(
		trpc.form.revokeSubmitKey.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				setNewKey(null);
				await refresh();
				toast.success(t("Submit key removed"));
			},
		})
	);
	const { hasSubmitKey, submitKeyHint } = form.website;

	return (
		<div className="space-y-3 rounded-xl border border-border p-4">
			<div className="space-y-1">
				<h3 className="font-medium text-sm">{t("Submit key")}</h3>
				<p className="text-muted-foreground text-sm">
					{t(
						"For when your own server passes the answers on. A request with this key skips the captcha and the allowed-websites check, and may say which visitor it is sending for. Keep it on your server, never in browser code."
					)}
				</p>
			</div>
			{newKey ? (
				<div className="space-y-2">
					<Alert>
						<KeyRoundIcon />
						<AlertTitle>{t("Copy your key now")}</AlertTitle>
						<AlertDescription>
							{t(
								"It won't be shown again. Any earlier key has stopped working."
							)}
						</AlertDescription>
					</Alert>
					<div className="flex flex-wrap items-center gap-2">
						<Input
							className="min-w-0 flex-1 font-mono text-xs"
							readOnly
							value={newKey}
						/>
						<Button onClick={() => copy(newKey)}>
							<CopyIcon /> {t("Copy")}
						</Button>
					</div>
				</div>
			) : null}
			<div className="flex flex-wrap items-center gap-2">
				{hasSubmitKey && !newKey ? (
					<span className="font-mono text-muted-foreground text-xs">
						{t("sfk_…{submitKeyHint}", { submitKeyHint })}
					</span>
				) : null}
				<Button
					disabled={create.isPending}
					onClick={() => create.mutate({ id: form.id })}
					size="sm"
					variant={hasSubmitKey ? "outline" : "default"}
				>
					{hasSubmitKey ? t("Replace key") : t("Create submit key")}
				</Button>
				{hasSubmitKey ? (
					<Button
						disabled={revoke.isPending}
						onClick={() => revoke.mutate({ id: form.id })}
						size="sm"
						variant="ghost"
					>
						{t("Remove key")}
					</Button>
				) : null}
			</div>
		</div>
	);
}

/**
 * "Your own form": keep the form you designed on your website and send its
 * answers to StryveForms, which validates, stores and notifies. Shows the
 * endpoint, the field IDs to use, who may send, and ready-to-paste code.
 */
export function WebsitePanel({
	appOrigin,
	form,
}: {
	appOrigin: string;
	form: FormDto;
}) {
	const endpoint = `${appOrigin}/api/v1/forms/${form.slug}/submissions`;
	const fields = (form.properties as FormField[]).filter((field) =>
		isInputType(field.type)
	);

	return (
		<div className="min-w-0 space-y-6">
			<div className="space-y-2">
				<h2 className="font-semibold text-base">{t("Your own form")}</h2>
				<p className="text-muted-foreground text-sm">
					{t(
						"Design the form on your own website and send the answers here. StryveForms checks them against this form's fields, stores them, and runs your notifications and integrations. Each input on your website must use the field ID below."
					)}
				</p>
			</div>

			<div className="space-y-2">
				<h3 className="font-medium text-sm">{t("Send answers to")}</h3>
				<div className="flex flex-wrap items-center gap-2">
					<Input
						className="min-w-0 flex-1 font-mono text-xs"
						readOnly
						value={endpoint}
					/>
					<Button onClick={() => copy(endpoint)}>
						<CopyIcon /> {t("Copy")}
					</Button>
				</div>
			</div>

			<div className="space-y-2">
				<h3 className="font-medium text-sm">{t("Field IDs")}</h3>
				<FieldIdTable fields={fields} />
			</div>

			<AccessChoice form={form} />
			<FieldLock form={form} />
			{form.website.access === "browser" ? (
				<AllowedWebsites form={form} />
			) : null}
			<SubmitKey form={form} />

			<div className="space-y-2">
				<h3 className="font-medium text-sm">{t("Code")}</h3>
				<Tabs className="min-w-0" defaultValue="browser">
					<TabsList className="flex-wrap">
						<TabsTrigger value="browser">{t("From the browser")}</TabsTrigger>
						<TabsTrigger value="server">{t("From your server")}</TabsTrigger>
						<TabsTrigger value="html">{t("Plain HTML")}</TabsTrigger>
					</TabsList>
					<TabsContent className="min-w-0 pt-3" value="browser">
						<CodeBlock
							code={browserSnippet(endpoint, fields)}
							filename="submit.js"
						/>
					</TabsContent>
					<TabsContent className="min-w-0 pt-3" value="server">
						<CodeBlock
							code={serverSnippet(endpoint, fields)}
							filename="server.js"
						/>
					</TabsContent>
					<TabsContent className="min-w-0 pt-3" value="html">
						<CodeBlock
							code={htmlSnippet(endpoint, fields)}
							filename="form.html"
						/>
					</TabsContent>
				</Tabs>
				<p className="text-muted-foreground text-sm">
					{t(
						"A field your form doesn't have is refused with an error naming it, so a typo never loses answers silently. File uploads aren't supported this way yet."
					)}
				</p>
			</div>
		</div>
	);
}
