import type { IntegrationPreview } from "@StryveForms/api/services/integrations/test-send";
import type { ChatElement } from "@StryveForms/forms/chat-markup";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@StryveForms/ui/components/tabs";
import { useMutation } from "@tanstack/react-query";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/utils/trpc";
import { CodeBlock } from "../code-block";

export type PreviewSource = "latest" | "sample";

const DEBOUNCE_MS = 400;
const MAX_PATHS = 100;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** Every value's path inside the JSON body, e.g. `data.email.value`. */
function valuePaths(value: unknown, path = ""): string[] {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return path ? [path] : [];
	}
	return Object.entries(value).flatMap(([key, child]) => {
		const part = IDENTIFIER.test(key) ? key : `[${JSON.stringify(key)}]`;
		const dot = path && !part.startsWith("[") ? "." : "";
		return valuePaths(child, `${path}${dot}${part}`);
	});
}

const ELEMENTS = {
	blockquote: "blockquote",
	bold: "strong",
	code: "code",
	italic: "em",
	li: "li",
	ol: "ol",
	p: "p",
	pre: "pre",
	root: "div",
	strike: "s",
	ul: "ul",
	underline: "u",
} as const;

/** The message's formatting as React elements (no HTML is ever injected). */
function renderNodes(element: ChatElement, path: string): ReactNode[] {
	return element.children.map((child, index) => {
		const key = `${path}.${index}`;
		if (typeof child === "string") {
			return <Fragment key={key}>{child}</Fragment>;
		}
		if (child.tag === "br") {
			return <br key={key} />;
		}
		if (child.tag === "link") {
			return (
				<span className="text-primary underline" key={key} title={child.href}>
					{renderNodes(child, key)}
				</span>
			);
		}
		const Element = ELEMENTS[child.tag];
		return <Element key={key}>{renderNodes(child, key)}</Element>;
	});
}

function MessageBubble({
	message,
}: {
	message: NonNullable<IntegrationPreview["message"]>;
}) {
	return (
		<div className="max-w-xl space-y-2 break-words rounded-xl border border-border bg-muted/40 p-4 text-sm">
			<div className="space-y-1 whitespace-pre-wrap [&_blockquote]:border-l-2 [&_blockquote]:pl-2 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:rounded [&_pre]:bg-muted [&_pre]:p-2 [&_ul]:list-disc [&_ul]:pl-5">
				{renderNodes(message.content, "m")}
			</div>
			{message.fields.length > 0 ? (
				<dl className="space-y-0.5">
					{message.fields.map((field) => (
						<div key={field.name}>
							<dt className="inline font-medium">{field.name}: </dt>
							<dd className="inline whitespace-pre-wrap">{field.value}</dd>
						</div>
					))}
				</dl>
			) : null}
			{message.links.length > 0 ? (
				<p className="flex flex-wrap gap-x-4 text-primary">
					{message.links.map((link) => (
						<span className="underline" key={link.label} title={link.url}>
							{link.label}
						</span>
					))}
				</p>
			) : null}
		</div>
	);
}

function VariablePaths({
	body,
	integrationId,
}: {
	body: unknown;
	integrationId: string;
}) {
	const isN8n = integrationId === "n8n";
	const paths = valuePaths(body).slice(0, MAX_PATHS);
	const copy = (path: string) => {
		const join = path.startsWith("[") ? "" : ".";
		const text = isN8n ? `{{ $json.body${join}${path} }}` : path;
		navigator.clipboard.writeText(text);
		toast.success(t("Copied {text}", { text }));
	};
	return (
		<div className="space-y-2">
			<p className="text-muted-foreground text-xs">
				{isN8n
					? t("Click a variable to copy it as an n8n expression.")
					: t("Click a variable to copy its path in the JSON.")}
			</p>
			<div className="flex flex-wrap gap-1.5">
				{paths.map((path) => (
					<button
						className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-primary text-xs hover:bg-primary/20"
						key={path}
						onClick={() => copy(path)}
						type="button"
					>
						{path}
					</button>
				))}
			</div>
		</div>
	);
}

function PreviewBody({
	integrationId,
	preview,
}: {
	integrationId: string;
	preview: IntegrationPreview;
}) {
	const json = JSON.stringify(preview.body, null, 2);
	const headers = Object.entries(preview.headers)
		.map(([name, value]) => `${name}: ${value}`)
		.join("\n");
	return (
		<Tabs
			className="min-w-0"
			defaultValue={preview.message ? "message" : "json"}
		>
			<TabsList>
				{preview.message ? (
					<TabsTrigger value="message">{t("Message")}</TabsTrigger>
				) : null}
				<TabsTrigger value="json">{t("JSON")}</TabsTrigger>
				{preview.message ? null : (
					<TabsTrigger value="variables">{t("Variables")}</TabsTrigger>
				)}
				<TabsTrigger value="headers">{t("Headers")}</TabsTrigger>
			</TabsList>
			{preview.message ? (
				<TabsContent className="pt-2" value="message">
					<MessageBubble message={preview.message} />
				</TabsContent>
			) : null}
			<TabsContent className="min-w-0 pt-2" value="json">
				<CodeBlock code={json} filename="body.json" />
			</TabsContent>
			<TabsContent className="pt-2" value="variables">
				<VariablePaths body={preview.body} integrationId={integrationId} />
			</TabsContent>
			<TabsContent className="min-w-0 pt-2" value="headers">
				<CodeBlock code={headers} filename="headers" />
			</TabsContent>
		</Tabs>
	);
}

/**
 * Live preview of what this integration will send, with the unsaved settings
 * in the dialog. Built on the server by the code that really sends it.
 */
export function DeliveryPreview({
	data,
	formId,
	integrationId,
	onSourceChange,
	settings,
	source,
}: {
	data: Record<string, unknown>;
	formId: string;
	integrationId: string;
	onSourceChange: (source: PreviewSource) => void;
	settings: Record<string, unknown>;
	source: PreviewSource;
}) {
	const trpc = useTRPC();
	const { mutateAsync } = useMutation(
		trpc.integration.preview.mutationOptions()
	);
	const [preview, setPreview] = useState<IntegrationPreview | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let stale = false;
		const timer = setTimeout(async () => {
			try {
				const result = await mutateAsync({
					data,
					formId,
					integrationId,
					settings,
					source,
				});
				if (!stale) {
					setPreview(result as IntegrationPreview | null);
					setError(null);
				}
			} catch (cause) {
				if (!stale) {
					setError(
						cause instanceof Error
							? cause.message
							: t("Preview isn't available")
					);
				}
			}
		}, DEBOUNCE_MS);
		return () => {
			stale = true;
			clearTimeout(timer);
		};
	}, [data, formId, integrationId, mutateAsync, settings, source]);

	return (
		<section className="min-w-0 space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h3 className="font-medium text-sm">{t("Preview")}</h3>
				<div className="flex gap-2">
					{(["sample", "latest"] as const).map((option) => (
						<Button
							aria-pressed={source === option}
							key={option}
							onClick={() => onSourceChange(option)}
							size="sm"
							type="button"
							variant={source === option ? "default" : "outline"}
						>
							{option === "sample"
								? t("Sample answers")
								: t("Latest submission")}
						</Button>
					))}
				</div>
			</div>
			{preview && source === "latest" && preview.source === "sample" ? (
				<p className="text-muted-foreground text-xs">
					{t("No completed submission yet, so this uses sample answers.")}
				</p>
			) : null}
			{error ? <p className="text-destructive text-xs">{error}</p> : null}
			{preview ? (
				<PreviewBody integrationId={integrationId} preview={preview} />
			) : null}
		</section>
	);
}
