import type { FormDto } from "@StryveForms/api/lib/serialize";
import { type EmbedStyle, STYLE_HOOKS } from "@StryveForms/forms/embed-style";
import { t, tr } from "@StryveForms/i18n/t";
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
		label: t("Colour scheme"),
		options: [
			["light", t("Light")],
			["dark", t("Dark")],
			["auto", t("Follow the visitor's device")],
		],
	},
	{
		id: "radius",
		label: t("Corners"),
		options: [
			["none", t("Square")],
			["small", t("Rounded")],
			["full", t("Pill")],
		],
	},
	{
		id: "size",
		label: t("Input size"),
		options: [
			["sm", t("Small")],
			["md", t("Medium")],
			["lg", t("Large")],
		],
	},
	{
		id: "width",
		label: t("Width"),
		options: [
			["centered", t("Centred column")],
			["full", t("Full width")],
		],
	},
] as const;

const SWITCHES = [
	{
		description: t(
			"No card or page colour, so the website's background shows."
		),
		id: "transparent",
		label: t("Transparent background"),
	},
	{
		description: t("Useful when the page already has its own heading."),
		id: "hideTitle",
		label: t("Hide title"),
	},
	{
		description: t("Hide the form's logo."),
		id: "hideLogo",
		label: t("Hide logo"),
	},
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
						{t("Style for this website")}
					</span>
					<span className="block text-muted-foreground text-xs">
						{t("Override colours, font and layout in this embed code only.")}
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
										{t("Form default")}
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
								<Label htmlFor="embed-style-accent">{t("Accent colour")}</Label>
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
									{t("Using the form's colour ({color}).", {
										color: form.color,
									})}
								</p>
							)}
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="embed-style-font">{t("Font")}</Label>
							<Input
								id="embed-style-font"
								maxLength={60}
								onChange={(event) =>
									patch({ font: event.target.value.trim() || undefined })
								}
								placeholder={form.fontFamily ?? t("Form default")}
								value={style.font ?? ""}
							/>
							<p className="text-muted-foreground text-xs">
								{t('Any Google Font, e.g. "Inter" or "Lora".')}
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
							{t("Reset to form defaults")}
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
				toast.success(t("Embed CSS saved"));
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
					<span className="block font-medium text-sm">{t("Embed CSS")}</span>
					<span className="block text-muted-foreground text-xs">
						{t("Your own CSS, applied only when the form is embedded.")}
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
						aria-label={t("Embed CSS")}
						className="min-h-40 font-mono text-xs"
						onChange={(event) => setCss(event.target.value)}
						placeholder={
							".sf-input {\n  border-radius: 0;\n  border-color: #d4d4d4;\n}\n.sf-button-primary {\n  text-transform: uppercase;\n}"
						}
						spellCheck={false}
						value={css}
					/>
					<p className="text-muted-foreground text-xs">
						{t("Classes you can target:")}{" "}
						{STYLE_HOOKS.map((hook, index) => (
							<span key={hook}>
								<code className="rounded bg-muted px-1 py-0.5 font-mono">
									{hook}
								</code>
								{index < STYLE_HOOKS.length - 1 ? " " : ""}
							</span>
						))}
						{". "}
						{tr(
							'For one question, use <0>[data-field-name="Email"]</0>. CSS for every visitor, embedded or not, is in the form\'s Settings → Custom code.',
							{
								0: (text) => (
									<code className="rounded bg-muted px-1 py-0.5 font-mono">
										{text}
									</code>
								),
							}
						)}
					</p>
					<Button
						className="w-full"
						disabled={!dirty || save.isPending}
						onClick={() =>
							save.mutate({ data: { embedCss: css || null }, id: form.id })
						}
						type="button"
					>
						{save.isPending ? t("Saving…") : t("Save embed CSS")}
					</Button>
				</div>
			) : null}
		</div>
	);
}
