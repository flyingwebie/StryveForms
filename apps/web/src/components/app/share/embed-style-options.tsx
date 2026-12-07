import type { FormDto } from "@StryveForms/api/lib/serialize";
import { type EmbedStyle, STYLE_HOOKS } from "@StryveForms/forms/embed-style";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import { Switch } from "@StryveForms/ui/components/switch";
import { Textarea } from "@StryveForms/ui/components/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import ColorPicker from "@/components/app/branding/color-picker";
import { useTRPC } from "@/utils/trpc";

const DEFAULT = "";

const SELECTS = [
	{
		id: "theme",
		label: "Colour scheme",
		options: [
			["light", "Light"],
			["dark", "Dark"],
			["auto", "Follow the visitor's device"],
		],
	},
	{
		id: "radius",
		label: "Corners",
		options: [
			["none", "Square"],
			["small", "Rounded"],
			["full", "Pill"],
		],
	},
	{
		id: "size",
		label: "Input size",
		options: [
			["sm", "Small"],
			["md", "Medium"],
			["lg", "Large"],
		],
	},
	{
		id: "width",
		label: "Width",
		options: [
			["centered", "Centred column"],
			["full", "Full width"],
		],
	},
] as const;

const SWITCHES = [
	{
		description: "No card or page colour, so the website's background shows.",
		id: "transparent",
		label: "Transparent background",
	},
	{
		description: "Useful when the page already has its own heading.",
		id: "hideTitle",
		label: "Hide title",
	},
	{ description: "Hide the form's logo.", id: "hideLogo", label: "Hide logo" },
] as const;

/**
 * How this one embed looks: overrides that go into the embed code, so the
 * same form can match different websites. The form's saved design is not
 * changed. Embed CSS is the exception: it's saved on the form.
 */
export function EmbedStyleOptions({
	form,
	onChange,
	style,
}: {
	form: FormDto;
	onChange: (next: EmbedStyle) => void;
	style: EmbedStyle;
}) {
	const [open, setOpen] = useState(Object.keys(style).length > 0);
	function patch(next: Partial<EmbedStyle>) {
		const merged: EmbedStyle = { ...style, ...next };
		for (const key of Object.keys(merged) as (keyof EmbedStyle)[]) {
			if (merged[key] === undefined || merged[key] === false) {
				delete merged[key];
			}
		}
		onChange(merged);
	}

	return (
		<div className="rounded-xl border border-border">
			<button
				aria-expanded={open}
				className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
				onClick={() => setOpen(!open)}
				type="button"
			>
				<span>
					<span className="block font-medium text-sm">
						Style for this website
					</span>
					<span className="block text-muted-foreground text-xs">
						Override colours, font and layout in this embed code only.
					</span>
				</span>
				<ChevronDownIcon
					aria-hidden="true"
					className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
				/>
			</button>
			{open ? (
				<div className="space-y-4 border-border border-t p-3">
					<div className="grid grid-cols-2 gap-3">
						{SELECTS.map((select) => (
							<div className="space-y-1.5" key={select.id}>
								<Label htmlFor={`embed-style-${select.id}`}>
									{select.label}
								</Label>
								<NativeSelect
									className="w-full"
									id={`embed-style-${select.id}`}
									onChange={(event) =>
										patch({
											[select.id]: event.target.value || undefined,
										} as Partial<EmbedStyle>)
									}
									size="sm"
									value={style[select.id] ?? DEFAULT}
								>
									<NativeSelectOption value={DEFAULT}>
										Form default
									</NativeSelectOption>
									{select.options.map(([value, label]) => (
										<NativeSelectOption key={value} value={value}>
											{label}
										</NativeSelectOption>
									))}
								</NativeSelect>
							</div>
						))}
					</div>

					<div className="grid grid-cols-2 gap-3">
						<div className="space-y-1.5">
							<div className="flex items-center justify-between gap-2">
								<Label htmlFor="embed-style-accent">Accent colour</Label>
								<Switch
									checked={style.accent !== undefined}
									id="embed-style-accent"
									onCheckedChange={(on) =>
										patch({ accent: on ? form.color : undefined })
									}
									size="sm"
								/>
							</div>
							{style.accent ? (
								<ColorPicker
									onChange={(accent) => patch({ accent })}
									value={style.accent}
								/>
							) : (
								<p className="text-muted-foreground text-xs">
									Using the form's colour ({form.color}).
								</p>
							)}
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="embed-style-font">Font</Label>
							<Input
								id="embed-style-font"
								maxLength={60}
								onChange={(event) =>
									patch({ font: event.target.value.trim() || undefined })
								}
								placeholder={form.fontFamily ?? "Form default"}
								value={style.font ?? ""}
							/>
							<p className="text-muted-foreground text-xs">
								Any Google Font, e.g. "Inter" or "Lora".
							</p>
						</div>
					</div>

					<div className="space-y-3">
						{SWITCHES.map((item) => (
							<div
								className="flex items-center justify-between gap-3"
								key={item.id}
							>
								<div>
									<Label htmlFor={`embed-style-${item.id}`}>{item.label}</Label>
									<p className="text-muted-foreground text-xs">
										{item.description}
									</p>
								</div>
								<Switch
									checked={Boolean(style[item.id])}
									id={`embed-style-${item.id}`}
									onCheckedChange={(on) => patch({ [item.id]: on })}
								/>
							</div>
						))}
					</div>

					{Object.keys(style).length > 0 ? (
						<Button
							onClick={() => onChange({})}
							size="sm"
							type="button"
							variant="outline"
						>
							Reset to form defaults
						</Button>
					) : null}
				</div>
			) : null}
		</div>
	);
}

/**
 * CSS applied only when this form is embedded (iframe or popup), saved on
 * the form. CSS on the website itself can't reach into the iframe, so this
 * is where a website's look is matched.
 */
export function EmbedCssEditor({ form }: { form: FormDto }) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [open, setOpen] = useState(Boolean(form.embedCss));
	const [css, setCss] = useState(form.embedCss ?? "");
	const dirty = css !== (form.embedCss ?? "");

	const save = useMutation(
		trpc.form.update.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.form.get.queryKey({ id: form.id }),
				});
				toast.success("Embed CSS saved");
			},
		})
	);

	return (
		<div className="rounded-xl border border-border">
			<button
				aria-expanded={open}
				className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
				onClick={() => setOpen(!open)}
				type="button"
			>
				<span>
					<span className="block font-medium text-sm">Embed CSS</span>
					<span className="block text-muted-foreground text-xs">
						Your own CSS, applied only when the form is embedded.
					</span>
				</span>
				<ChevronDownIcon
					aria-hidden="true"
					className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
				/>
			</button>
			{open ? (
				<div className="space-y-3 border-border border-t p-3">
					<Textarea
						aria-label="Embed CSS"
						className="min-h-40 font-mono text-xs"
						onChange={(event) => setCss(event.target.value)}
						placeholder={
							".sf-input {\n  border-radius: 0;\n  border-color: #d4d4d4;\n}\n.sf-button-primary {\n  text-transform: uppercase;\n}"
						}
						spellCheck={false}
						value={css}
					/>
					<p className="text-muted-foreground text-xs">
						Classes you can target:{" "}
						{STYLE_HOOKS.map((hook, index) => (
							<span key={hook}>
								<code className="rounded bg-muted px-1 py-0.5 font-mono">
									{hook}
								</code>
								{index < STYLE_HOOKS.length - 1 ? " " : ""}
							</span>
						))}
						. For one question, use{" "}
						<code className="rounded bg-muted px-1 py-0.5 font-mono">
							[data-field-name="Email"]
						</code>
						. CSS for every visitor, embedded or not, is in the form's Settings
						→ Custom code.
					</p>
					<Button
						className="w-full"
						disabled={!dirty || save.isPending}
						onClick={() =>
							save.mutate({ data: { embedCss: css || null }, id: form.id })
						}
						type="button"
					>
						{save.isPending ? "Saving…" : "Save embed CSS"}
					</Button>
				</div>
			) : null}
		</div>
	);
}
