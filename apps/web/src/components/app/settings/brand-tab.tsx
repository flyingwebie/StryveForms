import type { PublicFormDto } from "@StryveForms/api/lib/serialize";
import {
	applyWorkspaceBrand,
	CLASSIC_LAYOUT_DESCRIPTIONS,
	CLASSIC_LAYOUT_LABELS,
	FIELD_LAYOUT_DESCRIPTIONS,
	FIELD_LAYOUT_LABELS,
	FIELD_SPACING_LABELS,
	resolveClassicLayout,
	type WorkspaceBrand,
} from "@StryveForms/forms/brand";
import {
	BACKGROUND_IMAGE_FITS,
	BORDER_RADII,
	CLASSIC_LAYOUTS,
	DARK_MODES,
	DEFAULT_COLOR,
	DEFAULT_MAX_SUBMISSIONS_TEXT,
	DEFAULT_SUBMITTED_TEXT,
	FIELD_LAYOUTS,
	FIELD_SPACINGS,
	FRAME_SHADOWS,
	SIZES,
	THEMES,
	WIDTHS,
} from "@StryveForms/forms/settings";
import type { FormField } from "@StryveForms/forms/types";
import { t } from "@StryveForms/i18n/t";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@StryveForms/ui/components/alert-dialog";
import { Button } from "@StryveForms/ui/components/button";
import { Label } from "@StryveForms/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import { Slider } from "@StryveForms/ui/components/slider";
import { Switch } from "@StryveForms/ui/components/switch";
import { cn } from "@StryveForms/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoonIcon, SparklesIcon, SunIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import ColorPicker, {
	NEUTRAL_PRESETS,
} from "@/components/app/branding/color-picker";
import FontPicker from "@/components/app/branding/font-picker";
import LogoAlignmentControl from "@/components/app/branding/logo-alignment-control";
import LogoUpload from "@/components/app/branding/logo-upload";
import ImagePicker from "@/components/app/media/image-picker";
import {
	ClassicLayoutPreview,
	FieldLayoutPreview,
} from "@/components/form-editor/design/illustrations";
import {
	OptionCard,
	OptionCardGrid,
} from "@/components/form-editor/design/option-card";
import { FormRenderer } from "@/components/form-renderer/form-renderer";
import { formatTrpcError } from "@/lib/format-trpc-error";
import type { WorkspaceSummary } from "@/lib/workspace";
import { useTRPC } from "@/utils/trpc";

/** Friendly names for the design options. */
const OPTION_LABELS: Record<string, string> = {
	auto: t("Match visitor's system"),
	centered: t("Centered"),
	dark: t("Dark"),
	default: t("Default"),
	full: t("Full width"),
	lg: t("Large"),
	light: t("Light"),
	md: t("Medium"),
	minimal: t("Minimal"),
	none: t("Square"),
	notion: "Notion",
	simple: t("Simple"),
	sm: t("Small"),
	small: t("Slightly rounded"),
	transparent: t("Transparent"),
};

/** Corner radius "full" means pill-shaped, not full width. */
const RADIUS_LABELS: Record<string, string> = {
	full: t("Pill"),
	none: t("Square"),
	small: t("Slightly rounded"),
};

const SAMPLE_PROPERTIES: FormField[] = [
	{
		id: "full_name",
		name: t("Full name"),
		placeholder: t("Jane Cooper"),
		required: true,
		type: "text",
	},
	{
		id: "email",
		name: t("Work email"),
		placeholder: "jane@company.com",
		required: true,
		type: "email",
	},
	{
		id: "message",
		multi_lines: true,
		name: t("What are you hoping to build?"),
		placeholder: t("Tell us a little about your project…"),
		required: false,
		type: "text",
	},
];

/** A small stand-in form used to preview the brand guideline live. */
function sampleForm(brand: WorkspaceBrand): PublicFormDto {
	const base: PublicFormDto = {
		analytics: {},
		autoFocus: true,
		autoSave: false,
		borderRadius: "small",
		canBeIndexed: false,
		captchaProvider: "hcaptcha",
		captchaSiteKey: null,
		classicLayout: "card",
		closedText: null,
		color: DEFAULT_COLOR,
		computedVariables: [],
		confettiOnSubmission: false,
		coverPicture: null,
		coverSettings: null,
		customCode: null,
		customCss: null,
		embedCss: null,
		darkMode: "light",
		editableSubmissions: false,
		editableSubmissionsButtonText: t("Edit submission"),
		enablePartialSubmissions: false,
		fontFamily: null,
		hasPassword: false,
		id: "brand-preview",
		language: "en",
		layoutRtl: false,
		logoPicture: null,
		// Round-5 brand extras — the preview starts with every one unset so
		// `applyWorkspaceBrand` below can show exactly what the draft sets.
		logoPictureDark: null,
		layout: "framed",
		pageBackgroundColor: null,
		frameBackgroundColor: null,
		frameBorderColor: null,
		pageBackgroundColorDark: null,
		frameBackgroundColorDark: null,
		frameBorderColorDark: null,
		frameBorderWidth: 0,
		frameShadow: "sm",
		backgroundImage: null,
		backgroundImageCredit: null,
		backgroundImageFit: "cover",
		backgroundImagePositionX: 50,
		backgroundImagePositionY: 50,
		backgroundOverlayOpacity: 0,
		backgroundOverlayBlur: 0,
		headerImage: null,
		headerImageCredit: null,
		headerImageHeight: 160,
		focusedImageLayoutDefault: "none",
		maxSubmissionsReachedText: DEFAULT_MAX_SUBMISSIONS_TEXT,
		noBranding: true,
		pdfDownloadButtonText: null,
		pdfDownloadEnabled: false,
		presentationStyle: "classic",
		properties: SAMPLE_PROPERTIES,
		reFillable: false,
		reFillButtonText: null,
		seoMeta: {},
		settings: {},
		shareUrl: "",
		logoAlignment: null,
		fieldLayout: "stacked",
		fieldSpacing: "normal",
		showBrandLogo: true,
		showProgressBar: false,
		size: "md",
		slug: "brand-preview",
		submitButtonText: t("Submit"),
		submittedText: DEFAULT_SUBMITTED_TEXT,
		theme: "default",
		title: t("Request a demo"),
		transparentBackground: false,
		translations: {},
		uppercaseLabels: false,
		useCaptcha: false,
		visibility: "public",
		width: "centered",
	};
	const branded = applyWorkspaceBrand(
		base,
		{ brandOverrides: [], useWorkspaceBrand: true },
		brand
	);
	// Same migration-on-read as the public form: a brand saved with only the
	// old framed/frameless switch still previews the matching preset.
	return {
		...branded,
		classicLayout: resolveClassicLayout({
			backgroundImage: brand.backgroundImage,
			classicLayout: brand.classicLayout,
			headerImage: brand.headerImage,
			layout: brand.layout,
		}),
	};
}

/** Default colours for both themes, set together when a colour row is turned on. */
const THEME_DEFAULTS = {
	border: { dark: "#27272A", light: "#E4E4E7" },
	frame: { dark: "#18181B", light: "#FFFFFF" },
	page: { dark: "#09090B", light: "#F4F4F5" },
} as const;

/**
 * Light + dark colour for one setting. Brands saved before dark colours
 * existed have no dark value: the form then uses the theme's own dark
 * colour, and this offers to pick one.
 */
function ThemeColorPair({
	dark,
	darkDefault,
	light,
	onDarkChange,
	onLightChange,
}: {
	dark: string | null | undefined;
	darkDefault: string;
	light: string;
	onDarkChange: (color: string) => void;
	onLightChange: (color: string) => void;
}) {
	return (
		<div className="grid gap-3 rounded-lg border border-border p-3">
			<div className="space-y-1.5">
				<span className="flex items-center gap-1.5 font-medium text-muted-foreground text-xs">
					<SunIcon className="size-3.5" /> {t("Light theme")}
				</span>
				<ColorPicker
					onChange={onLightChange}
					presets={NEUTRAL_PRESETS}
					value={light}
				/>
			</div>
			<div className="space-y-1.5">
				<span className="flex items-center gap-1.5 font-medium text-muted-foreground text-xs">
					<MoonIcon className="size-3.5" /> {t("Dark theme")}
				</span>
				{dark ? (
					<ColorPicker
						onChange={onDarkChange}
						presets={NEUTRAL_PRESETS}
						value={dark}
					/>
				) : (
					<div className="flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
						{t("Not set: forms use the theme's own dark colour.")}
						<Button
							onClick={() => onDarkChange(darkDefault)}
							size="sm"
							type="button"
							variant="outline"
						>
							{t("Choose a dark colour")}
						</Button>
					</div>
				)}
			</div>
		</div>
	);
}

/** Light / dark switch for the brand live preview. */
function PreviewSchemeToggle({
	onChange,
	value,
}: {
	onChange: (scheme: "light" | "dark") => void;
	value: "light" | "dark";
}) {
	return (
		<div className="inline-flex rounded-lg bg-secondary p-0.5">
			{(
				[
					{ icon: SunIcon, label: t("Light"), value: "light" },
					{ icon: MoonIcon, label: t("Dark"), value: "dark" },
				] as const
			).map(({ icon: Icon, label, value: scheme }) => (
				<button
					aria-label={t("Preview in {label} theme", {
						label: label.toLowerCase(),
					})}
					aria-pressed={value === scheme}
					className={cn(
						"flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium text-xs transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25",
						value === scheme
							? "bg-background text-foreground shadow-xs"
							: "text-muted-foreground hover:text-foreground"
					)}
					key={scheme}
					onClick={() => onChange(scheme)}
					type="button"
				>
					<Icon className="size-3.5" />
					{label}
				</button>
			))}
		</div>
	);
}

/** A control row with a switch for whether the brand sets this key at all. */
function BrandRow({
	children,
	description,
	enabled,
	label,
	onToggle,
}: {
	children: React.ReactNode;
	description?: string;
	enabled: boolean;
	label: string;
	onToggle: (enabled: boolean) => void;
}) {
	return (
		<div className="space-y-2.5 border-border border-b py-4 first:pt-0 last:border-b-0 last:pb-0">
			<div className="flex items-center justify-between gap-3">
				<div className="space-y-0.5">
					<Label className="font-medium text-[13px]">{label}</Label>
					{description ? (
						<p className="text-subtle-foreground text-xs">{description}</p>
					) : null}
				</div>
				<Switch checked={enabled} onCheckedChange={onToggle} />
			</div>
			{enabled ? (
				children
			) : (
				<p className="text-subtle-foreground text-xs italic">
					{t("Not set — each form decides.")}
				</p>
			)}
		</div>
	);
}

type SetBrand = <K extends keyof WorkspaceBrand>(
	key: K,
	value: WorkspaceBrand[K]
) => void;
type UnsetBrand = (key: keyof WorkspaceBrand) => void;

/**
 * The Classic layout picker row (item 1), offering the same five picker
 * cards as the Design tab's "Classic layout" field, plus the plain-language
 * description for whichever preset is selected. Split out so `NewBrandRows`
 * stays under the cognitive-complexity budget.
 */
function ClassicLayoutRow({
	draft,
	set,
	unset,
}: {
	draft: WorkspaceBrand;
	set: SetBrand;
	unset: UnsetBrand;
}) {
	return (
		<BrandRow
			description={t(
				"The overall Classic look every following form uses: a framed card, a card over a background image, a frameless banner (Google Forms style), a framed card with a banner, or a simple form with no card at all."
			)}
			enabled={draft.classicLayout !== undefined}
			label={t("Classic layout")}
			onToggle={(enabled) =>
				enabled ? set("classicLayout", "card") : unset("classicLayout")
			}
		>
			<div className="space-y-3">
				<OptionCardGrid>
					{CLASSIC_LAYOUTS.map((option) => (
						<OptionCard
							illustration={<ClassicLayoutPreview variant={option} />}
							key={option}
							label={CLASSIC_LAYOUT_LABELS[option]}
							onSelect={() => {
								set("classicLayout", option);
								// The old framed/frameless switch is folded into these presets.
								unset("layout");
							}}
							selected={draft.classicLayout === option}
						/>
					))}
				</OptionCardGrid>
				<p className="text-muted-foreground text-xs">
					{draft.classicLayout
						? CLASSIC_LAYOUT_DESCRIPTIONS[draft.classicLayout]
						: CLASSIC_LAYOUT_DESCRIPTIONS.card}
				</p>
			</div>
		</BrandRow>
	);
}

/** Field layout (label placement / columns) + field spacing, set together. */
function FieldLayoutRow({
	draft,
	set,
	unset,
}: {
	draft: WorkspaceBrand;
	set: SetBrand;
	unset: UnsetBrand;
}) {
	const fieldLayout = draft.fieldLayout ?? "stacked";
	return (
		<BrandRow
			description={t(
				"How fields are arranged in Classic forms: labels above, labels on the left, or two fields per row — and how much space sits between them."
			)}
			enabled={draft.fieldLayout !== undefined}
			label={t("Field layout")}
			onToggle={(enabled) => {
				if (enabled) {
					set("fieldLayout", "stacked");
					set("fieldSpacing", "normal");
				} else {
					unset("fieldLayout");
					unset("fieldSpacing");
				}
			}}
		>
			<div className="space-y-3">
				<OptionCardGrid>
					{FIELD_LAYOUTS.map((option) => (
						<OptionCard
							illustration={<FieldLayoutPreview variant={option} />}
							key={option}
							label={FIELD_LAYOUT_LABELS[option]}
							onSelect={() => set("fieldLayout", option)}
							selected={fieldLayout === option}
						/>
					))}
				</OptionCardGrid>
				<p className="text-muted-foreground text-xs">
					{FIELD_LAYOUT_DESCRIPTIONS[fieldLayout]}
				</p>
				<label
					className="flex items-center gap-3 text-sm"
					htmlFor="brand-field-spacing"
				>
					<span className="shrink-0">{t("Spacing")}</span>
					<NativeSelect
						id="brand-field-spacing"
						onChange={(e) =>
							set(
								"fieldSpacing",
								e.target.value as (typeof FIELD_SPACINGS)[number]
							)
						}
						value={draft.fieldSpacing ?? "normal"}
					>
						{FIELD_SPACINGS.map((spacing) => (
							<NativeSelectOption key={spacing} value={spacing}>
								{FIELD_SPACING_LABELS[spacing]}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</label>
			</div>
		</BrandRow>
	);
}

/**
 * The round-5 brand rows (logo dark, layout, page/frame colours, background
 * & header image, hide branding) — split out from `BrandSettingsTab` so that
 * component stays under the cognitive-complexity budget.
 */
function NewBrandRows({
	draft,
	set,
	unset,
	workspaceId,
}: {
	draft: WorkspaceBrand;
	set: SetBrand;
	unset: UnsetBrand;
	workspaceId: string;
}) {
	return (
		<>
			<BrandRow
				description={t(
					"Shown when the resolved colour scheme is dark. Falls back to the light logo if empty, and vice versa."
				)}
				enabled={draft.logoPictureDark !== undefined}
				label={t("Logo (dark theme)")}
				onToggle={(enabled) =>
					enabled ? set("logoPictureDark", null) : unset("logoPictureDark")
				}
			>
				<LogoUpload
					label={t("Dark-theme logo")}
					onChange={(url) => set("logoPictureDark", url)}
					value={draft.logoPictureDark ?? null}
				/>
			</BrandRow>

			<ClassicLayoutRow draft={draft} set={set} unset={unset} />
			<FieldLayoutRow draft={draft} set={set} unset={unset} />

			<BrandRow
				description={t(
					"Shows the brand logo above the title for the Classic layout."
				)}
				enabled={draft.showBrandLogo !== undefined}
				label={t("Show brand logo")}
				onToggle={(enabled) =>
					enabled ? set("showBrandLogo", true) : unset("showBrandLogo")
				}
			>
				<NativeSelect
					onChange={(e) => set("showBrandLogo", e.target.value === "show")}
					value={draft.showBrandLogo ? "show" : "hide"}
				>
					<NativeSelectOption value="show">
						{t("Show the logo")}
					</NativeSelectOption>
					<NativeSelectOption value="hide">
						{t("Hide the logo")}
					</NativeSelectOption>
				</NativeSelect>
				{draft.showBrandLogo ? (
					<LogoAlignmentControl
						onChange={(alignment) => set("logoAlignment", alignment)}
						value={draft.logoAlignment ?? "center"}
					/>
				) : null}
			</BrandRow>

			<BrandRow
				description={t(
					"The colour behind the form, outside the card. Set one for each theme."
				)}
				enabled={draft.pageBackgroundColor !== undefined}
				label={t("Page background colour")}
				onToggle={(enabled) => {
					if (enabled) {
						set("pageBackgroundColor", THEME_DEFAULTS.page.light);
						set("pageBackgroundColorDark", THEME_DEFAULTS.page.dark);
					} else {
						unset("pageBackgroundColor");
						unset("pageBackgroundColorDark");
					}
				}}
			>
				<ThemeColorPair
					dark={draft.pageBackgroundColorDark}
					darkDefault={THEME_DEFAULTS.page.dark}
					light={draft.pageBackgroundColor ?? THEME_DEFAULTS.page.light}
					onDarkChange={(color) => set("pageBackgroundColorDark", color)}
					onLightChange={(color) => set("pageBackgroundColor", color)}
				/>
			</BrandRow>

			<BrandRow
				description={t(
					"Card background, border colour/width, and shadow (only visible with a Classic layout that has a card)."
				)}
				enabled={draft.frameBackgroundColor !== undefined}
				label={t("Frame appearance")}
				onToggle={(enabled) => {
					if (enabled) {
						set("frameBackgroundColor", THEME_DEFAULTS.frame.light);
						set("frameBackgroundColorDark", THEME_DEFAULTS.frame.dark);
						set("frameBorderColor", THEME_DEFAULTS.border.light);
						set("frameBorderColorDark", THEME_DEFAULTS.border.dark);
						set("frameBorderWidth", 1);
						set("frameShadow", "sm");
					} else {
						unset("frameBackgroundColor");
						unset("frameBackgroundColorDark");
						unset("frameBorderColor");
						unset("frameBorderColorDark");
						unset("frameBorderWidth");
						unset("frameShadow");
					}
				}}
			>
				<div className="space-y-3">
					<div className="space-y-1.5">
						<Label className="text-xs">{t("Card background")}</Label>
						<ThemeColorPair
							dark={draft.frameBackgroundColorDark}
							darkDefault={THEME_DEFAULTS.frame.dark}
							light={draft.frameBackgroundColor ?? THEME_DEFAULTS.frame.light}
							onDarkChange={(color) => set("frameBackgroundColorDark", color)}
							onLightChange={(color) => set("frameBackgroundColor", color)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label className="text-xs">{t("Border colour")}</Label>
						<ThemeColorPair
							dark={draft.frameBorderColorDark}
							darkDefault={THEME_DEFAULTS.border.dark}
							light={draft.frameBorderColor ?? THEME_DEFAULTS.border.light}
							onDarkChange={(color) => set("frameBorderColorDark", color)}
							onLightChange={(color) => set("frameBorderColor", color)}
						/>
					</div>
					<div className="space-y-1">
						<Label className="text-xs">
							{t("Border width — {frameBorderWidth}px", {
								frameBorderWidth: draft.frameBorderWidth ?? 0,
							})}
						</Label>
						<Slider
							max={12}
							min={0}
							onValueChange={(next) =>
								set("frameBorderWidth", Array.isArray(next) ? next[0] : next)
							}
							value={[draft.frameBorderWidth ?? 0]}
						/>
					</div>
					<div className="space-y-1">
						<Label className="text-xs">{t("Shadow")}</Label>
						<NativeSelect
							onChange={(e) =>
								set(
									"frameShadow",
									e.target.value as (typeof FRAME_SHADOWS)[number]
								)
							}
							value={draft.frameShadow ?? "sm"}
						>
							{FRAME_SHADOWS.map((shadow) => (
								<NativeSelectOption key={shadow} value={shadow}>
									{shadow}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</div>
				</div>
			</BrandRow>

			<BackgroundImageRow
				draft={draft}
				set={set}
				unset={unset}
				workspaceId={workspaceId}
			/>
			<HeaderImageRow
				draft={draft}
				set={set}
				unset={unset}
				workspaceId={workspaceId}
			/>
			<NoBrandingRow draft={draft} set={set} unset={unset} />
		</>
	);
}

/** The "Background image" brand row — split out of `NewBrandRows` to keep its complexity down. */
function BackgroundImageRow({
	draft,
	set,
	unset,
	workspaceId,
}: {
	draft: WorkspaceBrand;
	set: SetBrand;
	unset: UnsetBrand;
	workspaceId: string;
}) {
	return (
		<BrandRow
			description={t(
				"A full-bleed image behind the form, with an optional dim/blur overlay for legibility."
			)}
			enabled={draft.backgroundImage !== undefined}
			label={t("Background image")}
			onToggle={(enabled) => {
				if (enabled) {
					set("backgroundImage", null);
					set("backgroundImageFit", "cover");
					set("backgroundImagePositionX", 50);
					set("backgroundImagePositionY", 50);
					set("backgroundOverlayOpacity", 0);
					set("backgroundOverlayBlur", 0);
				} else {
					unset("backgroundImage");
					unset("backgroundImageFit");
					unset("backgroundImagePositionX");
					unset("backgroundImagePositionY");
					unset("backgroundOverlayOpacity");
					unset("backgroundOverlayBlur");
				}
			}}
		>
			<div className="space-y-3">
				<ImagePicker
					onChange={(picked) => {
						set("backgroundImage", picked?.url ?? null);
						set("backgroundImageCredit", picked?.credit ?? null);
					}}
					value={
						draft.backgroundImage
							? {
									credit: draft.backgroundImageCredit ?? undefined,
									url: draft.backgroundImage,
								}
							: null
					}
					workspaceId={workspaceId}
				/>
				{draft.backgroundImage ? (
					<>
						<div className="space-y-1">
							<Label className="text-xs">{t("Fit")}</Label>
							<NativeSelect
								onChange={(e) =>
									set(
										"backgroundImageFit",
										e.target.value as (typeof BACKGROUND_IMAGE_FITS)[number]
									)
								}
								value={draft.backgroundImageFit ?? "cover"}
							>
								{BACKGROUND_IMAGE_FITS.map((fit) => (
									<NativeSelectOption key={fit} value={fit}>
										{fit}
									</NativeSelectOption>
								))}
							</NativeSelect>
						</div>
						<div className="space-y-1">
							<Label className="text-xs">
								{t("Overlay dim — {backgroundOverlayOpacity}%", {
									backgroundOverlayOpacity: draft.backgroundOverlayOpacity ?? 0,
								})}
							</Label>
							<Slider
								max={100}
								min={0}
								onValueChange={(next) =>
									set(
										"backgroundOverlayOpacity",
										Array.isArray(next) ? next[0] : next
									)
								}
								value={[draft.backgroundOverlayOpacity ?? 0]}
							/>
						</div>
						<div className="space-y-1">
							<Label className="text-xs">
								{t("Overlay blur — {backgroundOverlayBlur}px", {
									backgroundOverlayBlur: draft.backgroundOverlayBlur ?? 0,
								})}
							</Label>
							<Slider
								max={40}
								min={0}
								onValueChange={(next) =>
									set(
										"backgroundOverlayBlur",
										Array.isArray(next) ? next[0] : next
									)
								}
								value={[draft.backgroundOverlayBlur ?? 0]}
							/>
						</div>
					</>
				) : null}
			</div>
		</BrandRow>
	);
}

/** The "Header image" brand row — split out of `NewBrandRows` to keep its complexity down. */
function HeaderImageRow({
	draft,
	set,
	unset,
	workspaceId,
}: {
	draft: WorkspaceBrand;
	set: SetBrand;
	unset: UnsetBrand;
	workspaceId: string;
}) {
	return (
		<BrandRow
			description={t("A banner shown above the form.")}
			enabled={draft.headerImage !== undefined}
			label={t("Header image")}
			onToggle={(enabled) => {
				if (enabled) {
					set("headerImage", null);
					set("headerImageHeight", 160);
				} else {
					unset("headerImage");
					unset("headerImageHeight");
				}
			}}
		>
			<div className="space-y-3">
				<ImagePicker
					onChange={(picked) => {
						set("headerImage", picked?.url ?? null);
						set("headerImageCredit", picked?.credit ?? null);
					}}
					value={
						draft.headerImage
							? {
									credit: draft.headerImageCredit ?? undefined,
									url: draft.headerImage,
								}
							: null
					}
					workspaceId={workspaceId}
				/>
				{draft.headerImage ? (
					<div className="space-y-1">
						<Label className="text-xs">
							{t("Height — {headerImageHeight}px", {
								headerImageHeight: draft.headerImageHeight ?? 160,
							})}
						</Label>
						<Slider
							max={480}
							min={60}
							onValueChange={(next) =>
								set("headerImageHeight", Array.isArray(next) ? next[0] : next)
							}
							value={[draft.headerImageHeight ?? 160]}
						/>
					</div>
				) : null}
			</div>
		</BrandRow>
	);
}

/** The "Hide StryveForms branding" row — split out of `NewBrandRows` to keep its complexity down. */
function NoBrandingRow({
	draft,
	set,
	unset,
}: {
	draft: WorkspaceBrand;
	set: SetBrand;
	unset: UnsetBrand;
}) {
	return (
		<BrandRow
			description={t(
				"The small “Powered by StryveForms” credit under every form. A form can still override this in its Design tab."
			)}
			enabled={draft.noBranding !== undefined}
			label={t("StryveForms branding")}
			onToggle={(enabled) =>
				enabled ? set("noBranding", false) : unset("noBranding")
			}
		>
			<NativeSelect
				onChange={(e) => set("noBranding", e.target.value === "hide")}
				value={draft.noBranding ? "hide" : "show"}
			>
				<NativeSelectOption value="show">
					{t("Show “Powered by StryveForms”")}
				</NativeSelectOption>
				<NativeSelectOption value="hide">
					{t("Hide “Powered by StryveForms”")}
				</NativeSelectOption>
			</NativeSelect>
		</BrandRow>
	);
}

export default function BrandSettingsTab({
	workspace,
}: {
	workspace: WorkspaceSummary;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const detail = useQuery(
		trpc.workspace.get.queryOptions({ id: workspace.id })
	);
	const coverage = useQuery(
		trpc.workspace.brandCoverage.queryOptions({ id: workspace.id })
	);
	const [draft, setDraft] = useState<WorkspaceBrand>({});
	const [savedDraft, setSavedDraft] = useState<WorkspaceBrand>({});

	useEffect(() => {
		const brand = (detail.data?.brand as WorkspaceBrand | undefined) ?? {};
		setDraft(brand);
		setSavedDraft(brand);
	}, [detail.data]);

	const isAdmin = workspace.role === "admin";
	const dirty = JSON.stringify(draft) !== JSON.stringify(savedDraft);
	const preview = useMemo(() => sampleForm(draft), [draft]);
	const [previewScheme, setPreviewScheme] = useState<"light" | "dark">("light");

	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: trpc.workspace.get.queryKey() });

	const update = useMutation(
		trpc.workspace.updateBrand.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async () => {
				await invalidate();
				setSavedDraft(draft);
				toast.success(t("Brand guideline saved"));
			},
		})
	);

	const applyToAll = useMutation(
		trpc.workspace.applyBrandToAllForms.mutationOptions({
			onError: (error) => toast.error(formatTrpcError(error)),
			onSuccess: async (result) => {
				await queryClient.invalidateQueries({
					queryKey: trpc.workspace.brandCoverage.queryKey(),
				});
				toast.success(
					t(
						"{formsUpdated, plural, one {# form now follows} other {# forms now follow}} the brand",
						{ formsUpdated: result.formsUpdated }
					)
				);
			},
		})
	);

	function set<K extends keyof WorkspaceBrand>(
		key: K,
		value: WorkspaceBrand[K]
	) {
		setDraft((current) => ({ ...current, [key]: value }));
	}

	function unset(key: keyof WorkspaceBrand) {
		setDraft((current) => {
			const next = { ...current };
			delete next[key];
			return next;
		});
	}

	return (
		<div className="space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<p className="text-muted-foreground text-sm">
					{t(
						"Set the look every new form uses by default. Any form can still override individual settings."
					)}
				</p>
				{coverage.data ? (
					<p className="text-muted-foreground text-xs">
						{t(
							"{following} of {total} forms follow this brand · {overriding} override some settings",
							{
								following: coverage.data.following,
								total: coverage.data.total,
								overriding: coverage.data.overriding,
							}
						)}
					</p>
				) : null}
			</div>

			<div className="grid gap-8 lg:grid-cols-2">
				<div className="divide-y-0">
					<BrandRow
						enabled={draft.color !== undefined}
						label={t("Brand color")}
						onToggle={(enabled) =>
							enabled ? set("color", DEFAULT_COLOR) : unset("color")
						}
					>
						<ColorPicker
							onChange={(color) => set("color", color)}
							value={draft.color ?? DEFAULT_COLOR}
						/>
					</BrandRow>

					<BrandRow
						enabled={draft.fontFamily !== undefined}
						label={t("Font")}
						onToggle={(enabled) =>
							enabled ? set("fontFamily", null) : unset("fontFamily")
						}
					>
						<FontPicker
							onChange={(family) => set("fontFamily", family)}
							value={draft.fontFamily ?? null}
						/>
					</BrandRow>

					<BrandRow
						enabled={draft.theme !== undefined}
						label={t("Theme")}
						onToggle={(enabled) =>
							enabled ? set("theme", "default") : unset("theme")
						}
					>
						<NativeSelect
							onChange={(e) =>
								set("theme", e.target.value as (typeof THEMES)[number])
							}
							value={draft.theme ?? "default"}
						>
							{THEMES.map((theme) => (
								<NativeSelectOption key={theme} value={theme}>
									{OPTION_LABELS[theme] ?? theme}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</BrandRow>

					<BrandRow
						enabled={draft.borderRadius !== undefined}
						label={t("Corner radius")}
						onToggle={(enabled) =>
							enabled ? set("borderRadius", "small") : unset("borderRadius")
						}
					>
						<NativeSelect
							onChange={(e) =>
								set(
									"borderRadius",
									e.target.value as (typeof BORDER_RADII)[number]
								)
							}
							value={draft.borderRadius ?? "small"}
						>
							{BORDER_RADII.map((radius) => (
								<NativeSelectOption key={radius} value={radius}>
									{RADIUS_LABELS[radius] ?? radius}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</BrandRow>

					<BrandRow
						enabled={draft.size !== undefined}
						label={t("Field size")}
						onToggle={(enabled) =>
							enabled ? set("size", "md") : unset("size")
						}
					>
						<NativeSelect
							onChange={(e) =>
								set("size", e.target.value as (typeof SIZES)[number])
							}
							value={draft.size ?? "md"}
						>
							{SIZES.map((size) => (
								<NativeSelectOption key={size} value={size}>
									{OPTION_LABELS[size] ?? size}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</BrandRow>

					<BrandRow
						enabled={draft.width !== undefined}
						label={t("Width")}
						onToggle={(enabled) =>
							enabled ? set("width", "centered") : unset("width")
						}
					>
						<NativeSelect
							onChange={(e) =>
								set("width", e.target.value as (typeof WIDTHS)[number])
							}
							value={draft.width ?? "centered"}
						>
							{WIDTHS.map((width) => (
								<NativeSelectOption key={width} value={width}>
									{OPTION_LABELS[width] ?? width}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</BrandRow>

					<BrandRow
						enabled={draft.darkMode !== undefined}
						label={t("Dark mode")}
						onToggle={(enabled) =>
							enabled ? set("darkMode", "auto") : unset("darkMode")
						}
					>
						<NativeSelect
							onChange={(e) =>
								set("darkMode", e.target.value as (typeof DARK_MODES)[number])
							}
							value={draft.darkMode ?? "auto"}
						>
							{DARK_MODES.map((mode) => (
								<NativeSelectOption key={mode} value={mode}>
									{OPTION_LABELS[mode] ?? mode}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</BrandRow>

					<BrandRow
						enabled={draft.uppercaseLabels !== undefined}
						label={t("Uppercase labels")}
						onToggle={(enabled) =>
							enabled ? set("uppercaseLabels", false) : unset("uppercaseLabels")
						}
					>
						<NativeSelect
							onChange={(e) =>
								set("uppercaseLabels", e.target.value === "uppercase")
							}
							value={draft.uppercaseLabels ? "uppercase" : "normal"}
						>
							<NativeSelectOption value="normal">
								{t("Normal case (Full name)")}
							</NativeSelectOption>
							<NativeSelectOption value="uppercase">
								{t("Uppercase (FULL NAME)")}
							</NativeSelectOption>
						</NativeSelect>
					</BrandRow>

					<BrandRow
						enabled={draft.logoPicture !== undefined}
						label={t("Logo (light theme)")}
						onToggle={(enabled) =>
							enabled ? set("logoPicture", null) : unset("logoPicture")
						}
					>
						<LogoUpload
							label={t("Brand logo")}
							onChange={(url) => set("logoPicture", url)}
							value={draft.logoPicture ?? null}
						/>
					</BrandRow>

					<NewBrandRows
						draft={draft}
						set={set}
						unset={unset}
						workspaceId={workspace.id}
					/>
				</div>

				<div className="space-y-3 lg:sticky lg:top-6 lg:self-start">
					<div className="flex items-center justify-between gap-2">
						<p className="font-medium text-subtle-foreground text-xs uppercase tracking-wide">
							{t("Live preview")}
						</p>
						<PreviewSchemeToggle
							onChange={setPreviewScheme}
							value={previewScheme}
						/>
					</div>
					<div className="overflow-hidden rounded-lg border border-border">
						<FormRenderer
							className="p-4"
							form={{ ...preview, darkMode: previewScheme }}
							mode="preview"
						/>
					</div>
				</div>
			</div>

			<div className="sticky bottom-0 flex items-center justify-between gap-3 border-border border-t bg-background py-4">
				<div className="flex items-center gap-2">
					<Button
						disabled={!dirty}
						onClick={() => setDraft(savedDraft)}
						type="button"
						variant="outline"
					>
						{t("Discard")}
					</Button>
					<Button
						disabled={!(isAdmin && dirty) || update.isPending}
						onClick={() => update.mutate({ brand: draft, id: workspace.id })}
					>
						{update.isPending ? t("Saving…") : t("Save brand")}
					</Button>
				</div>

				{isAdmin ? (
					<AlertDialog>
						<AlertDialogTrigger
							render={
								<Button
									disabled={applyToAll.isPending}
									type="button"
									variant="soft"
								/>
							}
						>
							<SparklesIcon /> {t("Apply to all forms")}
						</AlertDialogTrigger>
						<AlertDialogContent>
							<AlertDialogHeader>
								<AlertDialogTitle>
									{t("Apply brand to every form?")}
								</AlertDialogTitle>
								<AlertDialogDescription>
									{t(
										"Every form in this workspace will start following the brand guideline, and any per-form overrides will be cleared. This can't be undone automatically."
									)}
								</AlertDialogDescription>
							</AlertDialogHeader>
							<AlertDialogFooter>
								<AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
								<AlertDialogAction
									onClick={() => applyToAll.mutate({ id: workspace.id })}
								>
									{t("Apply to all forms")}
								</AlertDialogAction>
							</AlertDialogFooter>
						</AlertDialogContent>
					</AlertDialog>
				) : null}
			</div>
		</div>
	);
}
