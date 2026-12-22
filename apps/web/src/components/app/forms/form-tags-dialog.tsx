import { t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@StryveForms/ui/components/dialog";
import { Input } from "@StryveForms/ui/components/input";
import { cn } from "@StryveForms/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, MinusIcon, PlusIcon, TagIcon } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

/** A tag's state across the forms being edited. "some": only some of them have it (bulk only). */
type TagState = "on" | "off" | "some";

export interface TaggableForm {
	id: string;
	tags?: string[] | null;
}

function initialStates(forms: TaggableForm[]): Map<string, TagState> {
	const counts = new Map<string, number>();
	for (const form of forms) {
		for (const tag of form.tags ?? []) {
			counts.set(tag, (counts.get(tag) ?? 0) + 1);
		}
	}
	const states = new Map<string, TagState>();
	for (const [tag, n] of counts) {
		states.set(tag, n === forms.length ? "on" : "some");
	}
	return states;
}

/**
 * Add or remove tags on one form (its ⋯ menu) or several (the bulk bar).
 * Lists every tag already used in the workspace so they stay consistent,
 * and creates new ones from the input.
 */
export default function FormTagsDialog({
	forms,
	onOpenChange,
	open,
	workspaceId,
}: {
	forms: TaggableForm[];
	onOpenChange: (open: boolean) => void;
	open: boolean;
	workspaceId: string;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [states, setStates] = useState<Map<string, TagState>>(new Map());
	const [draft, setDraft] = useState("");
	const workspaceTags = useQuery({
		...trpc.form.tags.queryOptions({ workspaceId }),
		enabled: open,
	});

	const initial = useMemo(() => initialStates(forms), [forms]);
	useEffect(() => {
		if (open) {
			setStates(new Map(initial));
			setDraft("");
		}
	}, [open, initial]);

	const allTags = useMemo(() => {
		const names = new Set([...(workspaceTags.data ?? []), ...states.keys()]);
		return [...names].sort((a, b) => a.localeCompare(b));
	}, [workspaceTags.data, states]);

	const save = useMutation(
		trpc.form.updateTags.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await Promise.all([
					queryClient.invalidateQueries({
						queryKey: trpc.form.list.queryKey(),
					}),
					queryClient.invalidateQueries({
						queryKey: trpc.form.tags.queryKey({ workspaceId }),
					}),
				]);
				toast.success(t("Tags updated"));
				onOpenChange(false);
			},
		})
	);

	function toggle(tag: string) {
		setStates((prev) => {
			const next = new Map(prev);
			next.set(tag, prev.get(tag) === "on" ? "off" : "on");
			return next;
		});
	}

	function addDraft(event: FormEvent) {
		event.preventDefault();
		const tag = draft.trim();
		if (!tag) {
			return;
		}
		const existing = allTags.find(
			(known) => known.toLowerCase() === tag.toLowerCase()
		);
		setStates((prev) => new Map(prev).set(existing ?? tag, "on"));
		setDraft("");
	}

	function submit() {
		const add: string[] = [];
		const remove: string[] = [];
		for (const [tag, state] of states) {
			const before = initial.get(tag) ?? "off";
			if (state === before) {
				continue;
			}
			if (state === "on") {
				add.push(tag);
			} else if (state === "off") {
				remove.push(tag);
			}
		}
		if (add.length === 0 && remove.length === 0) {
			onOpenChange(false);
			return;
		}
		save.mutate({ add, ids: forms.map((f) => f.id), remove });
	}

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{t("Tags")}</DialogTitle>
					<DialogDescription>
						{t(
							"Pick the tags for {count, plural, one {this form} other {# forms}}. Filter the forms list by them with the Tags button.",
							{ count: forms.length }
						)}
					</DialogDescription>
				</DialogHeader>
				<form className="flex gap-2" onSubmit={addDraft}>
					<Input
						aria-label={t("New tag")}
						maxLength={100}
						onChange={(e) => setDraft(e.target.value)}
						placeholder={t("New tag, e.g. Research or 2026")}
						value={draft}
					/>
					<Button disabled={!draft.trim()} type="submit" variant="outline">
						<PlusIcon /> {t("Add")}
					</Button>
				</form>
				{allTags.length === 0 ? (
					<p className="flex items-center gap-2 text-muted-foreground text-sm">
						<TagIcon className="size-4" /> {t("No tags in this workspace yet.")}
					</p>
				) : (
					<div className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto">
						{allTags.map((tag) => {
							const state = states.get(tag) ?? "off";
							return (
								<button
									aria-pressed={state === "on"}
									className="rounded-full"
									key={tag}
									onClick={() => toggle(tag)}
									title={
										state === "some"
											? t(
													"Only some of the selected forms have this tag — click to add it to all"
												)
											: undefined
									}
									type="button"
								>
									<Badge
										className={cn(
											"cursor-pointer gap-1",
											state === "off" && "opacity-70"
										)}
										variant={state === "off" ? "outline" : "soft"}
									>
										{state === "on" ? <CheckIcon /> : null}
										{state === "some" ? <MinusIcon /> : null}
										{tag}
									</Badge>
								</button>
							);
						})}
					</div>
				)}
				<DialogFooter>
					<Button onClick={() => onOpenChange(false)} variant="outline">
						{t("Cancel")}
					</Button>
					<Button disabled={save.isPending} onClick={submit}>
						{save.isPending ? t("Saving…") : t("Save tags")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
