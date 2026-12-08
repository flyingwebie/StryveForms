import {
	type DetectedList,
	detectOptionLists,
	formatResponsePreview,
	MAX_OPTION_SOURCE_URL_LENGTH,
	mergeFetchedOptions,
	type OptionSource,
	type OptionSourceAuth,
	type OptionSourceAuthType,
	type ParsedOptions,
	parseOptionSource,
} from "@StryveForms/forms/option-source";
import type { FormField, SelectOption } from "@StryveForms/forms/types";
import { fieldOptions } from "@StryveForms/forms/types";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	Field,
	FieldDescription,
	FieldLabel,
} from "@StryveForms/ui/components/field";
import { Input } from "@StryveForms/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import { useMutation } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
	CheckCircle2Icon,
	CloudDownloadIcon,
	Link2OffIcon,
	RefreshCwIcon,
	SendIcon,
} from "lucide-react";
import { nanoid } from "nanoid";
import { type ReactNode, useMemo, useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";
import { useEditor } from "../state/editor-context";

type AuthChoice = "none" | OptionSourceAuthType;

const AUTH_CHOICES: { label: string; value: AuthChoice }[] = [
	{ label: "None (public URL)", value: "none" },
	{ label: "Bearer token", value: "bearer" },
	{ label: "API key in a header", value: "header" },
	{ label: "Username and password", value: "basic" },
];

const CUSTOM_PATH = "__custom__";
const AUTO_KEY = "";
const PREVIEW_OPTIONS = 8;
const KB = 1024;

interface Draft {
	headerName: string;
	imageKey: string;
	labelKey: string;
	path: string;
	/** Typed secret; empty keeps the saved one. */
	secret: string;
	type: AuthChoice;
	url: string;
	username: string;
}

interface Response {
	body: string;
	contentType: string;
}

function draftFrom(source: OptionSource | undefined): Draft {
	return {
		headerName: source?.auth?.header_name ?? "X-API-Key",
		imageKey: source?.image_key ?? "",
		labelKey: source?.label_key ?? "",
		path: source?.path ?? "",
		secret: "",
		type: source?.auth?.type ?? "none",
		url: source?.url ?? "",
		username: source?.auth?.username ?? "",
	};
}

/** The source to save: only filled-in keys, plus the server-sealed auth. */
function sourceFrom(draft: Draft, auth: OptionSourceAuth | null): OptionSource {
	const source: OptionSource = { url: draft.url.trim() };
	const path = draft.path.trim();
	const labelKey = draft.labelKey.trim();
	const imageKey = draft.imageKey.trim();
	if (path) {
		source.path = path;
	}
	if (labelKey) {
		source.label_key = labelKey;
	}
	if (imageKey) {
		source.image_key = imageKey;
	}
	if (auth) {
		source.auth = auth;
	}
	return source;
}

function parse(
	response: Response,
	draft: Draft
): { error: string | null; result: ParsedOptions | null } {
	try {
		return {
			error: null,
			result: parseOptionSource(response.body, response.contentType, {
				image_key: draft.imageKey,
				label_key: draft.labelKey,
				path: draft.path,
			}),
		};
	} catch (error) {
		return {
			error: error instanceof Error ? error.message : "Couldn't read options.",
			result: null,
		};
	}
}

function Step({
	children,
	description,
	number,
	title,
}: {
	children: ReactNode;
	description?: ReactNode;
	number: number;
	title: string;
}) {
	return (
		<section className="flex flex-col gap-3">
			<div className="flex items-start gap-2.5">
				<span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-primary font-medium text-[11px] text-primary-foreground">
					{number}
				</span>
				<div className="flex flex-col gap-0.5">
					<h3 className="font-medium text-sm">{title}</h3>
					{description ? (
						<p className="text-muted-foreground text-xs">{description}</p>
					) : null}
				</div>
			</div>
			<div className="flex flex-col gap-3 pl-7">{children}</div>
		</section>
	);
}

function AuthFields({
	draft,
	savedAuth,
	update,
}: {
	draft: Draft;
	savedAuth: OptionSourceAuth | null;
	update: (key: keyof Draft, value: string) => void;
}) {
	if (draft.type === "none") {
		return null;
	}
	const keepHint = savedAuth
		? `Saved${savedAuth.hint ? ` (…${savedAuth.hint})` : ""}. Leave blank to keep it.`
		: undefined;
	const secretLabel = {
		basic: "Password",
		bearer: "Token",
		header: "API key",
	}[draft.type];
	return (
		<>
			{draft.type === "header" ? (
				<Field>
					<FieldLabel htmlFor="source-header-name">Header name</FieldLabel>
					<Input
						autoComplete="off"
						id="source-header-name"
						maxLength={64}
						onChange={(e) => update("headerName", e.target.value)}
						placeholder="X-API-Key"
						value={draft.headerName}
					/>
				</Field>
			) : null}
			{draft.type === "basic" ? (
				<Field>
					<FieldLabel htmlFor="source-username">Username</FieldLabel>
					<Input
						autoComplete="off"
						id="source-username"
						maxLength={200}
						onChange={(e) => update("username", e.target.value)}
						value={draft.username}
					/>
				</Field>
			) : null}
			<Field>
				<FieldLabel htmlFor="source-secret">{secretLabel}</FieldLabel>
				<Input
					autoComplete="new-password"
					id="source-secret"
					maxLength={4000}
					onChange={(e) => update("secret", e.target.value)}
					placeholder={savedAuth ? "••••••••" : undefined}
					type="password"
					value={draft.secret}
				/>
				<FieldDescription>
					{keepHint ??
						"Encrypted on our server and never shown again. It's only sent to this URL's site."}
				</FieldDescription>
			</Field>
		</>
	);
}

function listLabel(list: DetectedList): string {
	const where = list.path || "The whole response";
	return `${where} — ${list.count} ${list.count === 1 ? "entry" : "entries"}`;
}

function ResponsePreview({ response }: { response: Response }) {
	const preview = useMemo(
		() => formatResponsePreview(response.body, response.contentType),
		[response]
	);
	const size = new TextEncoder().encode(response.body).length;
	return (
		<div className="flex flex-col gap-1.5">
			<div className="flex flex-wrap items-center gap-1.5 text-xs">
				<Badge variant="outline">
					<CheckCircle2Icon /> 200 OK
				</Badge>
				<Badge variant="outline">{response.contentType || "no type"}</Badge>
				<Badge variant="outline">
					{size < KB ? `${size} B` : `${(size / KB).toFixed(1)} KB`}
				</Badge>
			</div>
			<pre className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-2 font-mono text-[11px] leading-relaxed">
				{preview.text}
			</pre>
			{preview.truncated ? (
				<p className="text-muted-foreground text-xs">
					Showing the start of the response.
				</p>
			) : null}
		</div>
	);
}

function PickOptions({
	draft,
	lists,
	update,
}: {
	draft: Draft;
	lists: DetectedList[];
	update: (key: keyof Draft, value: string) => void;
}) {
	const knownPath = lists.some((list) => list.path === draft.path.trim());
	const [customPath, setCustomPath] = useState(
		() => draft.path.trim() !== "" && !knownPath
	);
	const current = lists.find((list) => list.path === draft.path.trim());
	const keys = current?.keys ?? [];
	const pathValue = customPath ? CUSTOM_PATH : draft.path.trim();

	return (
		<>
			<Field>
				<FieldLabel htmlFor="source-list">List to use</FieldLabel>
				<NativeSelect
					className="w-full"
					id="source-list"
					onChange={(e) => {
						const next = e.target.value;
						setCustomPath(next === CUSTOM_PATH);
						if (next !== CUSTOM_PATH) {
							update("path", next);
						}
					}}
					value={pathValue}
				>
					{lists.length === 0 ? (
						<NativeSelectOption value="">No lists found</NativeSelectOption>
					) : null}
					{lists.map((list) => (
						<NativeSelectOption key={list.path} value={list.path}>
							{listLabel(list)}
						</NativeSelectOption>
					))}
					<NativeSelectOption value={CUSTOM_PATH}>
						Type a path…
					</NativeSelectOption>
				</NativeSelect>
				{customPath ? (
					<Input
						maxLength={200}
						onChange={(e) => update("path", e.target.value)}
						placeholder="data.items"
						value={draft.path}
					/>
				) : null}
				{current && current.sample.length > 0 ? (
					<FieldDescription className="truncate">
						e.g. {current.sample.join(" · ")}
					</FieldDescription>
				) : null}
			</Field>
			{keys.length > 0 ? (
				<div className="grid grid-cols-2 gap-2">
					<Field>
						<FieldLabel htmlFor="source-label-key">Option text</FieldLabel>
						<NativeSelect
							className="w-full"
							id="source-label-key"
							onChange={(e) => update("labelKey", e.target.value)}
							value={keys.includes(draft.labelKey) ? draft.labelKey : AUTO_KEY}
						>
							<NativeSelectOption value={AUTO_KEY}>
								Automatic
							</NativeSelectOption>
							{keys.map((key) => (
								<NativeSelectOption key={key} value={key}>
									{key}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</Field>
					<Field>
						<FieldLabel htmlFor="source-image-key">Option image</FieldLabel>
						<NativeSelect
							className="w-full"
							id="source-image-key"
							onChange={(e) => update("imageKey", e.target.value)}
							value={keys.includes(draft.imageKey) ? draft.imageKey : AUTO_KEY}
						>
							<NativeSelectOption value={AUTO_KEY}>None</NativeSelectOption>
							{keys.map((key) => (
								<NativeSelectOption key={key} value={key}>
									{key}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</Field>
				</div>
			) : null}
			{keys.length > 0 ? (
				<p className="text-muted-foreground text-xs">
					Automatic uses each entry's name, label, title, text or value.
				</p>
			) : null}
		</>
	);
}

function OptionsPreview({
	error,
	result,
}: {
	error: string | null;
	result: ParsedOptions | null;
}) {
	if (error || !result) {
		return (
			<p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-destructive text-xs">
				{error ?? "No options found."}
			</p>
		);
	}
	const shown = result.options.slice(0, PREVIEW_OPTIONS);
	const more = result.options.length - shown.length;
	return (
		<div className="flex flex-col gap-1.5">
			<div className="flex flex-wrap gap-1">
				{shown.map((option) => (
					<Badge key={option.name} variant="neutral">
						{option.image ? (
							<img
								alt=""
								className="size-3.5 rounded-sm object-cover"
								height={14}
								src={option.image}
								width={14}
							/>
						) : null}
						{option.name}
					</Badge>
				))}
				{more > 0 ? (
					<span className="self-center text-muted-foreground text-xs">
						and {more} more
					</span>
				) : null}
			</div>
			{result.skipped > 0 || result.truncated ? (
				<p className="text-muted-foreground text-xs">
					{result.truncated ? "Only the first 1,000 are kept. " : ""}
					{result.skipped > 0
						? `${result.skipped} empty or repeated ${result.skipped === 1 ? "entry is" : "entries are"} left out.`
						: ""}
				</p>
			) : null}
		</div>
	);
}

/** Banner for the Options tab when the list comes from a URL. */
export function OptionSourceSummary({
	field,
	onManage,
}: {
	field: FormField;
	onManage: () => void;
}) {
	const source = field.options_source;
	let host = "";
	try {
		host = source ? new URL(source.url).host : "";
	} catch {
		host = source?.url ?? "";
	}
	return (
		<div className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm">
			<span className="flex min-w-0 items-center gap-2">
				<CloudDownloadIcon className="size-4 shrink-0 text-muted-foreground" />
				<span className="truncate">
					{source ? (
						<>
							Options come from <span className="font-medium">{host}</span>
						</>
					) : (
						"Load options from an API or URL"
					)}
				</span>
			</span>
			<Button onClick={onManage} size="sm" type="button" variant="outline">
				{source ? "Manage" : "Set up"}
			</Button>
		</div>
	);
}

/**
 * The Data source tab for select, multi-select, radio and checkbox fields:
 * 1. the request (URL and sign-in), 2. the response the server got,
 * 3. which list and keys become options. The server makes the request (see
 * services/option-source.ts); the chosen options are saved with the form like
 * typed ones, and respondents never contact the URL.
 */
export function OptionSourceEditor({
	field,
	onOptionsChange,
}: {
	field: FormField;
	onOptionsChange: (
		options: SelectOption[],
		source: OptionSource | undefined
	) => void;
}) {
	const { meta } = useEditor();
	const trpc = useTRPC();
	const saved = field.options_source;
	const [draft, setDraft] = useState<Draft>(() => draftFrom(saved));
	const [response, setResponse] = useState<Response | null>(null);
	// Auth as sealed by the server for the latest request (or as saved).
	const [auth, setAuth] = useState<OptionSourceAuth | null>(
		saved?.auth ?? null
	);

	function update(key: keyof Draft, value: string) {
		setDraft((current) => ({ ...current, [key]: value }));
	}

	function apply(nextResponse: Response, nextAuth: OptionSourceAuth | null) {
		const { error, result } = parse(nextResponse, draft);
		if (!result) {
			toast.error("Couldn't read options", { description: error ?? undefined });
			return;
		}
		const options = mergeFetchedOptions(
			fieldOptions(field),
			result.options,
			() => nanoid(8)
		);
		onOptionsChange(options, {
			...sourceFrom(draft, nextAuth),
			fetched_at: new Date().toISOString(),
		});
		toast.success(
			`Using ${options.length} ${options.length === 1 ? "option" : "options"}`
		);
	}

	const requestMutation = useMutation(
		trpc.form.fetchFieldOptions.mutationOptions({
			onError: (error) =>
				toast.error("The request failed", { description: error.message }),
		})
	);

	function send(thenApply: boolean) {
		requestMutation.mutate(
			{
				auth:
					draft.type === "none"
						? { type: "none" }
						: {
								header_name: draft.headerName,
								secret: draft.secret || undefined,
								secret_encrypted: auth?.secret_encrypted,
								type: draft.type,
								username: draft.username,
							},
				formId: meta.id,
				source: { url: draft.url.trim() },
			},
			{
				onSuccess: (data) => {
					const next = { body: data.body, contentType: data.contentType };
					setResponse(next);
					setAuth(data.auth);
					setDraft((current) => ({ ...current, secret: "" }));
					if (thenApply) {
						apply(next, data.auth);
					} else if (!draft.path) {
						// Preselect the first list found, so step 3 starts filled in.
						const [first] = detectOptionLists(next.body, next.contentType);
						if (first) {
							update("path", first.path);
						}
					}
				},
			}
		);
	}

	function unlink() {
		onOptionsChange(fieldOptions(field), undefined);
		setDraft(draftFrom(undefined));
		setResponse(null);
		setAuth(null);
		toast.success("Options kept. They're no longer linked to the URL.");
	}

	const lists = useMemo(
		() =>
			response ? detectOptionLists(response.body, response.contentType) : [],
		[response]
	);
	const parsed = response ? parse(response, draft) : null;
	const pending = requestMutation.isPending;
	const canSend = draft.url.trim().length > 0 && !pending;
	const fetchedAt = saved?.fetched_at ? new Date(saved.fetched_at) : null;

	return (
		<div className="flex flex-col gap-6">
			<p className="text-muted-foreground text-xs">
				Load this question's options from an API or a file on the web: JSON (a
				list of text or of objects) or plain text with one option per line. Our
				server makes the request and saves the options with the form, so
				respondents never contact the URL. Refresh whenever the list changes.
			</p>

			{saved ? (
				<div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
					<p className="flex items-center gap-2 font-medium text-sm">
						<CheckCircle2Icon className="size-4 text-primary" />
						{fieldOptions(field).length} options linked to this URL
					</p>
					{fetchedAt ? (
						<p className="text-muted-foreground text-xs">
							Last fetched {formatDistanceToNow(fetchedAt, { addSuffix: true })}
							.
						</p>
					) : null}
					<div className="flex flex-wrap gap-2">
						<Button
							disabled={!canSend}
							onClick={() => send(true)}
							size="sm"
							type="button"
						>
							<RefreshCwIcon /> Refresh options
						</Button>
						<Button onClick={unlink} size="sm" type="button" variant="ghost">
							<Link2OffIcon /> Unlink
						</Button>
					</div>
				</div>
			) : null}

			<Step
				description="Where the options live, and how to sign in if the API needs it."
				number={1}
				title="Request"
			>
				<Field>
					<FieldLabel htmlFor="source-url">URL</FieldLabel>
					<Input
						id="source-url"
						inputMode="url"
						maxLength={MAX_OPTION_SOURCE_URL_LENGTH}
						onChange={(e) => update("url", e.target.value)}
						placeholder="https://api.example.com/v1/countries"
						type="url"
						value={draft.url}
					/>
					<FieldDescription>
						A public https address. Keys belong in the sign-in settings below,
						not in the URL.
					</FieldDescription>
				</Field>
				<Field>
					<FieldLabel htmlFor="source-auth">Sign-in</FieldLabel>
					<NativeSelect
						className="w-full"
						id="source-auth"
						onChange={(e) => update("type", e.target.value)}
						value={draft.type}
					>
						{AUTH_CHOICES.map((choice) => (
							<NativeSelectOption key={choice.value} value={choice.value}>
								{choice.label}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</Field>
				<AuthFields draft={draft} savedAuth={auth} update={update} />
				<div>
					<Button
						disabled={!canSend}
						onClick={() => send(false)}
						size="sm"
						type="button"
						variant="outline"
					>
						<SendIcon /> {pending ? "Sending…" : "Send request"}
					</Button>
				</div>
			</Step>

			{response ? (
				<Step description="What the URL sent back." number={2} title="Response">
					<ResponsePreview response={response} />
				</Step>
			) : null}

			{response && parsed ? (
				<Step
					description="Choose the list in the response and which value is each option's text."
					number={3}
					title="Pick the options"
				>
					<PickOptions draft={draft} lists={lists} update={update} />
					<OptionsPreview error={parsed.error} result={parsed.result} />
					<div className="flex flex-wrap items-center gap-2">
						<Button
							disabled={!parsed.result}
							onClick={() => apply(response, auth)}
							size="sm"
							type="button"
						>
							{parsed.result
								? `Use these ${parsed.result.options.length} options`
								: "Use these options"}
						</Button>
					</div>
					<p className="text-muted-foreground text-xs">
						This replaces the current options. Options with the same text keep
						their image and their place in logic rules.
					</p>
				</Step>
			) : null}
		</div>
	);
}
