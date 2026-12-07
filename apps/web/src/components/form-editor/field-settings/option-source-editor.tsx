import {
	MAX_OPTION_SOURCE_URL_LENGTH,
	mergeFetchedOptions,
	type OptionSource,
} from "@StryveForms/forms/option-source";
import type { FormField, SelectOption } from "@StryveForms/forms/types";
import { fieldOptions } from "@StryveForms/forms/types";
import { Button } from "@StryveForms/ui/components/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@StryveForms/ui/components/collapsible";
import {
	Field,
	FieldDescription,
	FieldLabel,
} from "@StryveForms/ui/components/field";
import { Input } from "@StryveForms/ui/components/input";
import { useMutation } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ChevronDownIcon, CloudDownloadIcon } from "lucide-react";
import { nanoid } from "nanoid";
import { useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";
import { useEditor } from "../state/editor-context";

type Draft = Required<Omit<OptionSource, "fetched_at">>;

function draftFrom(source: OptionSource | undefined): Draft {
	return {
		image_key: source?.image_key ?? "",
		label_key: source?.label_key ?? "",
		path: source?.path ?? "",
		url: source?.url ?? "",
	};
}

/** Only the keys the owner filled in are saved. */
function sourceFrom(draft: Draft): OptionSource {
	const source: OptionSource = { url: draft.url.trim() };
	for (const key of ["path", "label_key", "image_key"] as const) {
		const value = draft[key].trim();
		if (value) {
			source[key] = value;
		}
	}
	return source;
}

function fetchSummary(result: {
	options: unknown[];
	skipped: number;
	truncated: boolean;
}): string | undefined {
	const notes: string[] = [];
	if (result.truncated) {
		notes.push("Only the first 1,000 were kept.");
	}
	if (result.skipped > 0) {
		notes.push(
			`${result.skipped} empty or repeated ${result.skipped === 1 ? "entry was" : "entries were"} left out.`
		);
	}
	return notes.length > 0 ? notes.join(" ") : undefined;
}

/**
 * "Fetch options from a URL" for select, multi-select, radio and checkbox
 * fields. The server downloads the URL (see services/option-source.ts) and
 * the result replaces the option list, which is then saved with the form like
 * typed options. Respondents never contact the URL.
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
	const [open, setOpen] = useState(Boolean(saved));
	const [draft, setDraft] = useState<Draft>(() => draftFrom(saved));

	const fetchMutation = useMutation(
		trpc.form.fetchFieldOptions.mutationOptions({
			onError: (error) =>
				toast.error("Couldn't fetch options", { description: error.message }),
			onSuccess: (result, variables) => {
				const options = mergeFetchedOptions(
					fieldOptions(field),
					result.options,
					() => nanoid(8)
				);
				onOptionsChange(options, {
					...variables.source,
					fetched_at: new Date().toISOString(),
				});
				toast.success(
					`Fetched ${options.length} ${options.length === 1 ? "option" : "options"}`,
					{ description: fetchSummary(result) }
				);
			},
		})
	);

	function update(key: keyof Draft, value: string) {
		setDraft((current) => ({ ...current, [key]: value }));
	}

	function runFetch() {
		fetchMutation.mutate({ formId: meta.id, source: sourceFrom(draft) });
	}

	function stopUsingUrl() {
		onOptionsChange(fieldOptions(field), undefined);
		setDraft(draftFrom(undefined));
		toast.success("Options kept. They're no longer linked to the URL.");
	}

	const fetchedAt = saved?.fetched_at ? new Date(saved.fetched_at) : null;
	const canFetch = draft.url.trim().length > 0 && !fetchMutation.isPending;
	let fetchLabel = saved ? "Refresh options" : "Fetch options";
	if (fetchMutation.isPending) {
		fetchLabel = "Fetching…";
	}

	return (
		<Collapsible
			className="flex flex-col gap-2 rounded-lg border p-2"
			onOpenChange={setOpen}
			open={open}
		>
			<CollapsibleTrigger
				render={
					<button
						className="flex items-center justify-between gap-2 text-left font-medium text-sm"
						type="button"
					/>
				}
			>
				<span className="flex items-center gap-2">
					<CloudDownloadIcon className="size-4 text-muted-foreground" />
					Fetch options from a URL
				</span>
				<ChevronDownIcon
					className={`size-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
				/>
			</CollapsibleTrigger>
			<CollapsibleContent className="flex flex-col gap-3">
				<Field>
					<FieldLabel htmlFor={`${field.id}-source-url`}>URL</FieldLabel>
					<Input
						id={`${field.id}-source-url`}
						inputMode="url"
						maxLength={MAX_OPTION_SOURCE_URL_LENGTH}
						onChange={(e) => update("url", e.target.value)}
						placeholder="https://example.com/options.json"
						type="url"
						value={draft.url}
					/>
					<FieldDescription>
						A public https link returning JSON (a list of text, or of objects)
						or plain text with one option per line. Our server fetches it;
						respondents never contact it. Don't put secret keys in the link:
						it's saved with the form.
					</FieldDescription>
				</Field>
				<div className="grid grid-cols-3 gap-2">
					<Field>
						<FieldLabel htmlFor={`${field.id}-source-path`}>
							Path to list
						</FieldLabel>
						<Input
							id={`${field.id}-source-path`}
							maxLength={200}
							onChange={(e) => update("path", e.target.value)}
							placeholder="data.items"
							value={draft.path}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${field.id}-source-label`}>
							Text key
						</FieldLabel>
						<Input
							id={`${field.id}-source-label`}
							maxLength={100}
							onChange={(e) => update("label_key", e.target.value)}
							placeholder="name"
							value={draft.label_key}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${field.id}-source-image`}>
							Image key
						</FieldLabel>
						<Input
							id={`${field.id}-source-image`}
							maxLength={100}
							onChange={(e) => update("image_key", e.target.value)}
							placeholder="image"
							value={draft.image_key}
						/>
					</Field>
				</div>
				<p className="text-muted-foreground text-xs">
					All three are optional. Without a text key, each object's name, label,
					title, text or value is used.
				</p>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						disabled={!canFetch}
						onClick={runFetch}
						size="sm"
						type="button"
					>
						{fetchLabel}
					</Button>
					{saved ? (
						<Button
							onClick={stopUsingUrl}
							size="sm"
							type="button"
							variant="ghost"
						>
							Unlink URL
						</Button>
					) : null}
				</div>
				<p className="text-muted-foreground text-xs">
					{fetchedAt
						? `Last fetched ${formatDistanceToNow(fetchedAt, { addSuffix: true })}. `
						: ""}
					Fetching replaces the option list below. Options with the same text
					keep their image and their place in logic rules. The list is saved
					with the form and only changes when you refresh it.
				</p>
			</CollapsibleContent>
		</Collapsible>
	);
}
