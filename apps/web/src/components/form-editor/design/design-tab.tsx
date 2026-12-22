import {
	type BrandKey,
	CLASSIC_LAYOUT_DESCRIPTIONS,
	CLASSIC_LAYOUT_LABELS,
	FIELD_LAYOUT_DESCRIPTIONS,
	FIELD_LAYOUT_LABELS,
	FIELD_SPACING_LABELS,
	type FormBrandLink,
	isBrandInherited,
	isClassicLayoutFramed,
	NESTED_BRAND_KEYS,
	resolveClassicLayout,
	resolveTopImage,
	type WorkspaceBrand,
} from "@StryveForms/forms/brand";
import { languageName } from "@StryveForms/forms/localization";
import type {
	ClassicLayout,
	FieldLayout,
	FieldSpacing,
	FormSettings,
	ImageCredit,
} from "@StryveForms/forms/settings";
import {
	BACKGROUND_IMAGE_FITS,
	BORDER_RADII,
	CLASSIC_LAYOUTS,
	DARK_MODES,
	FIELD_LAYOUTS,
	FIELD_SPACINGS,
	FRAME_SHADOWS,
	LANGUAGES,
	SIZES,
	THEMES,
	WIDTHS,
} from "@StryveForms/forms/settings";
import type { FormField } from "@StryveForms/forms/types";
import { appLocale, t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	Field,
	FieldDescription,
	FieldLabel,
	FieldSet,
} from "@StryveForms/ui/components/field";
import { Input } from "@StryveForms/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import { Slider } from "@StryveForms/ui/components/slider";
import { Switch } from "@StryveForms/ui/components/switch";
import { cn } from "@StryveForms/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ExternalLinkIcon, RotateCcwIcon } from "lucide-react";
import FontPicker from "@/components/app/branding/font-picker";
import LogoAlignmentControl, {
	type LogoAlignment,
} from "@/components/app/branding/logo-alignment-control";
import ImagePicker from "@/components/app/media/image-picker";
import { useTRPC } from "@/utils/trpc";
import { FOCUSED_IMAGE_LAYOUTS } from "../../form-renderer/image-layout";
import { UploadButton } from "../shared/upload-button";
import { useEditor } from "../state/editor-context";
import {
	ClassicLayoutPreview,
	FieldLayoutPreview,
	ThemePreview,
} from "./illustrations";
import { OptionCard, OptionCardGrid } from "./option-card";
import { PresentationStyleSwitch } from "./presentation-style-switch";
import { SegmentedControl } from "./segmented-control";

const FOCUSED_IMAGE_LAYOUT_LABELS: Record<string, string> = {
	none: t("No image"),
	"split-left": t("Split left"),
	"split-right": t("Split right"),
	stack: t("Stack"),
	wallpaper: t("Wallpaper"),
};

type BooleanSettingKey = {
	[K in keyof FormSettings]: FormSettings[K] extends boolean ? K : never;
}[keyof FormSettings];

/** The active workspace's brand guideline, or null while loading / unset. */
/** The brand options as people read them. */
const OPTION_LABELS: Record<
	| (typeof DARK_MODES)[number]
	| (typeof SIZES)[number]
	| (typeof THEMES)[number]
	| (typeof WIDTHS)[number],
	string
> = {
	auto: t("Automatic"),
	centered: t("Centered"),
	dark: t("Dark"),
	default: t("Default"),
	full: t("Full width"),
	lg: t("Large"),
	light: t("Light"),
	md: t("Medium"),
	minimal: t("Minimal"),
	notion: "Notion",
	simple: t("Simple"),
	sm: t("Small"),
	transparent: t("Transparent"),
};

const RADIUS_LABELS: Record<(typeof BORDER_RADII)[number], string> = {
	full: t("Pill"),
	none: t("Square"),
	small: t("Rounded"),
};

function useWorkspaceBrandValue(): WorkspaceBrand | null {
	const { meta } = useEditor();
	const trpc = useTRPC();
	const query = useQuery(
		trpc.workspace.get.queryOptions({ id: meta.workspaceId })
	);
	return (query.data?.brand as WorkspaceBrand | undefined) ?? null;
}

/**
 * The value a brand-controlled control should display: the workspace brand's
 * value when the form follows it and hasn't overridden this key, otherwise
 * the form's own stored value.
 */
function useBrandValue<K extends BrandKey & keyof FormSettings>(
	key: K
): FormSettings[K] {
	const { state } = useEditor();
	const brand = useWorkspaceBrandValue();
	const { settings } = state;
	const link: FormBrandLink = {
		brandOverrides: settings.brandOverrides,
		useWorkspaceBrand: settings.useWorkspaceBrand,
	};
	if (brand && isBrandInherited(key, link, brand)) {
		return brand[key] as FormSettings[K];
	}
	return settings[key];
}

/** Patches a brand-controlled setting, marking it as overridden when the form follows the brand. */
function useBrandPatch() {
	const { patch, state } = useEditor();
	return (key: BrandKey, value: unknown) => {
		const { settings } = state;
		const brandOverrides =
			settings.useWorkspaceBrand && !settings.brandOverrides.includes(key)
				? [...settings.brandOverrides, key]
				: settings.brandOverrides;
		patch({ [key]: value, brandOverrides } as Partial<FormSettings>);
	};
}

/**
 * Same as `useBrandValue`/`useBrandPatch`, but for the brand extras (layout,
 * frame colours, background/header image…) that live nested inside
 * `settings.settings` instead of their own top-level field. See
 * `@StryveForms/forms/brand`'s `NESTED_BRAND_KEYS`.
 */
function useNestedBrandValue(key: BrandKey): unknown {
	const { state } = useEditor();
	const brand = useWorkspaceBrandValue();
	const { settings } = state;
	const link: FormBrandLink = {
		brandOverrides: settings.brandOverrides,
		useWorkspaceBrand: settings.useWorkspaceBrand,
	};
	if (brand && isBrandInherited(key, link, brand)) {
		return brand[key];
	}
	return (settings.settings as Record<string, unknown>)[key];
}

function useNestedBrandPatch() {
	const patchMany = useNestedBrandPatchMany();
	return (key: BrandKey, value: unknown) => patchMany({ [key]: value });
}

/**
 * Same as `useNestedBrandPatch`, but for setting several nested brand-extra
 * keys at once (e.g. an image URL alongside its Unsplash credit) in a single
 * dispatch. Calling the single-key `patch(key, value)` twice in a row from
 * the same event handler is NOT equivalent: both calls close over the same
 * pre-interaction `state`, so the second call's merge silently drops the
 * first call's change — this computes one merged `settings` object instead.
 */
function useNestedBrandPatchMany() {
	const { patch, state } = useEditor();
	return (values: Partial<Record<BrandKey, unknown>>) => {
		const { settings } = state;
		const keys = Object.keys(values) as BrandKey[];
		const brandOverrides = settings.useWorkspaceBrand
			? Array.from(new Set([...settings.brandOverrides, ...keys]))
			: settings.brandOverrides;
		patch({
			brandOverrides,
			settings: { ...settings.settings, ...values },
		} as Partial<FormSettings>);
	};
}

/** "Brand" badge, or "Overridden" badge + reset button, next to a brand-controlled control. */
function BrandTag({ brandKey }: { brandKey: BrandKey }) {
	const { patch, state } = useEditor();
	const brand = useWorkspaceBrandValue();
	const { settings } = state;
	if (!(settings.useWorkspaceBrand && brand && brand[brandKey] !== undefined)) {
		return null;
	}
	if (!settings.brandOverrides.includes(brandKey)) {
		return (
			<Badge className="h-4.5 px-1.5 text-[10px]" variant="secondary">
				{t("Brand")}
			</Badge>
		);
	}
	return (
		<span className="inline-flex items-center gap-1">
			<Badge className="h-4.5 px-1.5 text-[10px]" variant="outline">
				{t("Overridden")}
			</Badge>
			<button
				aria-label={t("Reset to the workspace brand value")}
				className="text-muted-foreground hover:text-foreground"
				onClick={() => {
					const brandOverrides = settings.brandOverrides.filter(
						(key) => key !== brandKey
					);
					// Brand extras live in `settings.settings`, the rest at the top level.
					const value = (NESTED_BRAND_KEYS as readonly string[]).includes(
						brandKey
					)
						? {
								settings: {
									...settings.settings,
									[brandKey]: brand[brandKey],
								},
							}
						: { [brandKey]: brand[brandKey] };
					patch({ ...value, brandOverrides } as Partial<FormSettings>);
				}}
				type="button"
			>
				<RotateCcwIcon className="size-3" />
			</button>
		</span>
	);
}

/** Field label with an inline brand badge, for brand-controlled settings. */
function BrandFieldLabel({
	brandKey,
	htmlFor,
	label,
}: {
	brandKey: BrandKey;
	htmlFor: string;
	label: string;
}) {
	return (
		<div className="flex items-center gap-1.5">
			<FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
			<BrandTag brandKey={brandKey} />
		</div>
	);
}

function ToggleField({
	brandKey,
	description,
	id,
	label,
}: {
	brandKey?: BrandKey;
	description?: string;
	id: BooleanSettingKey;
	label: string;
}) {
	const { patch, state } = useEditor();
	const brandPatch = useBrandPatch();
	const brand = useWorkspaceBrandValue();
	const { settings } = state;
	const link: FormBrandLink = {
		brandOverrides: settings.brandOverrides,
		useWorkspaceBrand: settings.useWorkspaceBrand,
	};
	const isChecked =
		brandKey && brand && isBrandInherited(brandKey, link, brand)
			? Boolean(brand[brandKey])
			: Boolean(settings[id]);
	return (
		<Field orientation="horizontal">
			<div className="flex flex-1 flex-col">
				{brandKey ? (
					<BrandFieldLabel brandKey={brandKey} htmlFor={id} label={label} />
				) : (
					<FieldLabel htmlFor={id}>{label}</FieldLabel>
				)}
				{description ? (
					<FieldDescription>{description}</FieldDescription>
				) : null}
			</div>
			<Switch
				checked={isChecked}
				id={id}
				onCheckedChange={(checked) => {
					if (brandKey) {
						brandPatch(brandKey, checked);
					} else {
						patch({ [id]: checked } as Partial<FormSettings>);
					}
				}}
			/>
		</Field>
	);
}

/** A boolean flag nested in `FormSettings.settings` (focused-mode extras). */
function NestedSettingToggle({
	id,
	label,
}: {
	id: "auto_next" | "navigation_arrows";
	label: string;
}) {
	const { patch, state } = useEditor();
	const nested = state.settings.settings;
	return (
		<Field orientation="horizontal">
			<FieldLabel className="flex-1" htmlFor={id}>
				{label}
			</FieldLabel>
			<Switch
				checked={Boolean(nested[id])}
				id={id}
				onCheckedChange={(checked) =>
					patch({ settings: { ...nested, [id]: checked } })
				}
			/>
		</Field>
	);
}

/** A nullable colour picker for a nested brand-extra key (page/frame colours). */
function NestedColorField({
	brandKey,
	description,
	fallback,
	label,
}: {
	brandKey: BrandKey;
	description?: string;
	fallback: string;
	label: string;
}) {
	const value = useNestedBrandValue(brandKey) as string | null | undefined;
	const patch = useNestedBrandPatch();
	return (
		<Field>
			<BrandFieldLabel brandKey={brandKey} htmlFor={brandKey} label={label} />
			<div className="flex items-center gap-2">
				<input
					className="size-8 cursor-pointer rounded-lg border border-input"
					id={brandKey}
					onChange={(e) => patch(brandKey, e.target.value)}
					type="color"
					value={value || fallback}
				/>
				<Input
					onChange={(e) => patch(brandKey, e.target.value || null)}
					placeholder={t("Not set, uses the theme default")}
					value={value ?? ""}
				/>
				{value ? (
					<Button
						onClick={() => patch(brandKey, null)}
						size="sm"
						type="button"
						variant="ghost"
					>
						{t("Clear")}
					</Button>
				) : null}
			</div>
			{description ? <FieldDescription>{description}</FieldDescription> : null}
		</Field>
	);
}

/** A 0-N numeric slider for a nested brand-extra key. */
function NestedSliderField({
	brandKey,
	defaultValue,
	description,
	label,
	max,
	min,
	unit,
}: {
	brandKey: BrandKey;
	defaultValue: number;
	description?: string;
	label: string;
	max: number;
	min: number;
	unit?: string;
}) {
	const raw = useNestedBrandValue(brandKey);
	const value = typeof raw === "number" ? raw : defaultValue;
	const patch = useNestedBrandPatch();
	return (
		<Field>
			<div className="flex items-center justify-between gap-2">
				<BrandFieldLabel brandKey={brandKey} htmlFor={brandKey} label={label} />
				<span className="text-muted-foreground text-xs">
					{value}
					{unit ?? ""}
				</span>
			</div>
			<Slider
				id={brandKey}
				max={max}
				min={min}
				onValueChange={(next) => {
					const v = Array.isArray(next) ? next[0] : next;
					patch(brandKey, v);
				}}
				value={[value]}
			/>
			{description ? <FieldDescription>{description}</FieldDescription> : null}
		</Field>
	);
}

/** Upload/remove control for a nested brand-extra image key (background/header image). */
function NestedImageField({
	brandKey,
	children,
	label,
}: {
	brandKey: BrandKey;
	children?: React.ReactNode;
	label: string;
}) {
	const value = useNestedBrandValue(brandKey) as string | null | undefined;
	const patch = useNestedBrandPatch();
	return (
		<FieldSet className="gap-2">
			<BrandFieldLabel brandKey={brandKey} htmlFor={brandKey} label={label} />
			<div className="flex items-center gap-2">
				<UploadButton
					accept="image/*"
					label={value ? t("Replace image") : t("Upload image")}
					onUploaded={(url) => patch(brandKey, url)}
				/>
				{value ? (
					<Button
						onClick={() => patch(brandKey, null)}
						size="sm"
						type="button"
						variant="ghost"
					>
						{t("Remove")}
					</Button>
				) : null}
			</div>
			{value ? children : null}
		</FieldSet>
	);
}

/**
 * Resolves the effective Classic layout preset for the current form, same
 * migration-on-read rules as `toPublicFormDto`: a form saved before
 * `classicLayout` existed gets the preset matching its old
 * layout/background/header-image combination.
 */
function useResolvedClassicLayout(): ClassicLayout {
	const { state } = useEditor();
	return resolveClassicLayout({
		backgroundImage: useNestedBrandValue("backgroundImage") as
			| string
			| null
			| undefined,
		classicLayout: useNestedBrandValue("classicLayout") as
			| ClassicLayout
			| undefined,
		coverPicture: state.settings.coverPicture,
		headerImage: useNestedBrandValue("headerImage") as
			| string
			| null
			| undefined,
		layout: useNestedBrandValue("layout") as "framed" | "frameless" | undefined,
	});
}

/**
 * The "top image" (banner) upload control, unifying the legacy
 * `coverPicture` field with `headerImage` (migrate on read): the field shows
 * whichever is set, but every new upload/remove writes to `headerImage`
 * only, so the two eventually converge on the one concept.
 */
function TopImageField({ children }: { children?: React.ReactNode }) {
	const { meta, state } = useEditor();
	const headerImage = useNestedBrandValue("headerImage") as
		| string
		| null
		| undefined;
	const headerImageCredit = useNestedBrandValue("headerImageCredit") as
		| ImageCredit
		| null
		| undefined;
	const value = resolveTopImage({
		coverPicture: state.settings.coverPicture,
		headerImage: headerImage ?? null,
	});
	const patchMany = useNestedBrandPatchMany();
	return (
		<FieldSet className="gap-2">
			<BrandFieldLabel
				brandKey="headerImage"
				htmlFor="headerImage"
				label={t("Header image")}
			/>
			<ImagePicker
				onChange={(picked) => {
					patchMany({
						headerImage: picked?.url ?? null,
						headerImageCredit: picked?.credit ?? null,
					});
				}}
				value={
					value ? { credit: headerImageCredit ?? undefined, url: value } : null
				}
				workspaceId={meta.workspaceId}
			/>
			{value ? children : null}
		</FieldSet>
	);
}

/**
 * The frame/background/header image controls relevant to the currently
 * selected Classic layout preset only — e.g. "Card on background image"
 * shows the background-image controls, "Header image" shows the banner
 * controls, and neither shows the other's.
 */
function ClassicLayoutImageFields({
	classicLayout,
	includeFrame = true,
}: {
	classicLayout: ClassicLayout;
	/** False while the form follows the brand: the frame look comes from the brand. */
	includeFrame?: boolean;
}) {
	const frameShadow =
		(useNestedBrandValue("frameShadow") as string | undefined) ?? "sm";
	const backgroundImageFit =
		(useNestedBrandValue("backgroundImageFit") as string | undefined) ??
		"cover";
	const isFramed = isClassicLayoutFramed(classicLayout);
	return (
		<>
			{isFramed && includeFrame ? (
				<FrameAppearanceFields frameShadow={frameShadow} />
			) : null}
			{classicLayout === "card-on-background" ? (
				<BackgroundImageFields backgroundImageFit={backgroundImageFit} />
			) : null}
			{classicLayout === "header-image" ||
			classicLayout === "card-with-header" ? (
				<TopImageField>
					<NestedSliderField
						brandKey="headerImageHeight"
						defaultValue={160}
						description={t("A banner shown above the form.")}
						label={t("Height")}
						max={480}
						min={60}
						unit="px"
					/>
				</TopImageField>
			) : null}
		</>
	);
}

/** The five Classic layout presets, shown as visual picker cards, like Google Forms' own style picker. */
function ClassicLayoutField({ layout }: { layout: ClassicLayout }) {
	const patch = useNestedBrandPatch();
	const showBrandLogo = Boolean(useNestedBrandValue("showBrandLogo") ?? true);
	const logoAlignment = useNestedBrandValue("logoAlignment") as
		| LogoAlignment
		| undefined;
	return (
		<Field>
			<BrandFieldLabel
				brandKey="classicLayout"
				htmlFor="classic-layout"
				label={t("Classic layout")}
			/>
			<OptionCardGrid columns={2}>
				{CLASSIC_LAYOUTS.map((option) => (
					<OptionCard
						illustration={<ClassicLayoutPreview variant={option} />}
						key={option}
						label={CLASSIC_LAYOUT_LABELS[option]}
						onSelect={() => patch("classicLayout", option)}
						selected={layout === option}
					/>
				))}
			</OptionCardGrid>
			<FieldDescription>{CLASSIC_LAYOUT_DESCRIPTIONS[layout]}</FieldDescription>
			<Field className="mt-1" orientation="horizontal">
				<div className="flex flex-1 flex-col">
					<FieldLabel htmlFor="show-brand-logo">
						{t("Show brand logo")}
					</FieldLabel>
					<FieldDescription>
						{t("Shows your uploaded logo above the title for this layout.")}
					</FieldDescription>
				</div>
				<Switch
					checked={showBrandLogo}
					id="show-brand-logo"
					onCheckedChange={(checked) => patch("showBrandLogo", checked)}
				/>
			</Field>
			{showBrandLogo ? (
				<>
					<LogoAlignmentControl
						onChange={(alignment) => patch("logoAlignment", alignment)}
						value={logoAlignment ?? "center"}
					/>
					<MissingLogoHint />
				</>
			) : null}
		</Field>
	);
}

/** How a Classic form lays out its fields (label placement, columns) and how much space sits between them. */
function FieldLayoutField() {
	const patch = useNestedBrandPatch();
	const fieldLayout =
		(useNestedBrandValue("fieldLayout") as FieldLayout | undefined) ??
		"stacked";
	const fieldSpacing =
		(useNestedBrandValue("fieldSpacing") as FieldSpacing | undefined) ??
		"normal";
	return (
		<Field>
			<BrandFieldLabel
				brandKey="fieldLayout"
				htmlFor="field-layout"
				label={t("Field layout")}
			/>
			<OptionCardGrid columns={3}>
				{FIELD_LAYOUTS.map((option) => (
					<OptionCard
						illustration={<FieldLayoutPreview variant={option} />}
						key={option}
						label={FIELD_LAYOUT_LABELS[option]}
						onSelect={() => patch("fieldLayout", option)}
						selected={fieldLayout === option}
					/>
				))}
			</OptionCardGrid>
			<FieldDescription>
				{FIELD_LAYOUT_DESCRIPTIONS[fieldLayout]}
			</FieldDescription>
			<Field className="mt-1">
				<BrandFieldLabel
					brandKey="fieldSpacing"
					htmlFor="field-spacing"
					label={t("Field spacing")}
				/>
				<NativeSelect
					id="field-spacing"
					onChange={(e) => patch("fieldSpacing", e.target.value)}
					value={fieldSpacing}
				>
					{FIELD_SPACINGS.map((spacing) => (
						<NativeSelectOption key={spacing} value={spacing}>
							{FIELD_SPACING_LABELS[spacing]}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</Field>
		</Field>
	);
}

/**
 * "Show brand logo" is on but there's no logo to show (none on the form and
 * none in the workspace brand it follows), so the preview shows nothing.
 * Says so, and offers both fixes right here.
 */
function MissingLogoHint() {
	const { state } = useEditor();
	const brandPatch = useBrandPatch();
	const logoPicture = useBrandValue("logoPicture");
	const logoPictureDark = useNestedBrandValue("logoPictureDark") as
		| string
		| null
		| undefined;
	if (logoPicture || logoPictureDark) {
		return null;
	}
	const followsBrand = state.settings.useWorkspaceBrand;
	return (
		<div className="mt-1 space-y-2 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm">
			<p className="font-medium text-warning">{t("No logo to show yet")}</p>
			<p className="text-muted-foreground text-xs">
				{followsBrand
					? t(
							"Your workspace brand doesn't have a logo. Add one to the workspace brand (used by every form that follows it), or upload one just for this form."
						)
					: t(
							"This form doesn't have a logo. Upload one to show it above the title."
						)}
			</p>
			<div className="flex flex-wrap items-center gap-2">
				<UploadButton
					accept="image/*"
					label={followsBrand ? t("Upload for this form") : t("Upload logo")}
					onUploaded={(url) => brandPatch("logoPicture", url)}
				/>
				{followsBrand ? (
					<Button
						render={
							<Link
								search={{ tab: "brand" }}
								target="_blank"
								to="/dashboard/settings"
							/>
						}
						size="sm"
						variant="ghost"
					>
						<ExternalLinkIcon /> {t("Workspace brand")}
					</Button>
				) : null}
			</div>
		</div>
	);
}

/** Card background/border/shadow, only meaningful when `layout` is "framed". */
function FrameAppearanceFields({ frameShadow }: { frameShadow: string }) {
	const patch = useNestedBrandPatch();
	return (
		<FieldSet className="gap-3 rounded-md border border-border p-3">
			<FieldLabel>{t("Frame appearance")}</FieldLabel>
			<NestedColorField
				brandKey="frameBackgroundColor"
				fallback="#ffffff"
				label={t("Frame background · light theme")}
			/>
			<NestedColorField
				brandKey="frameBackgroundColorDark"
				fallback="#18181b"
				label={t("Frame background · dark theme")}
			/>
			<NestedColorField
				brandKey="frameBorderColor"
				fallback="#e5e5e5"
				label={t("Frame border · light theme")}
			/>
			<NestedColorField
				brandKey="frameBorderColorDark"
				fallback="#27272a"
				label={t("Frame border · dark theme")}
			/>
			<NestedSliderField
				brandKey="frameBorderWidth"
				defaultValue={0}
				label={t("Frame border width")}
				max={12}
				min={0}
				unit="px"
			/>
			<Field>
				<BrandFieldLabel
					brandKey="frameShadow"
					htmlFor="frame-shadow"
					label={t("Frame shadow")}
				/>
				<NativeSelect
					id="frame-shadow"
					onChange={(e) => patch("frameShadow", e.target.value)}
					value={frameShadow}
				>
					{FRAME_SHADOWS.map((shadow) => (
						<NativeSelectOption key={shadow} value={shadow}>
							{shadow}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</Field>
		</FieldSet>
	);
}

/** Full-bleed page background image, with fit/position/overlay controls. */
function BackgroundImageFields({
	backgroundImageFit,
}: {
	backgroundImageFit: string;
}) {
	const { meta } = useEditor();
	const patch = useNestedBrandPatch();
	const patchMany = useNestedBrandPatchMany();
	const backgroundImage = useNestedBrandValue("backgroundImage") as
		| string
		| null
		| undefined;
	const backgroundImageCredit = useNestedBrandValue("backgroundImageCredit") as
		| ImageCredit
		| null
		| undefined;
	return (
		<FieldSet className="gap-2">
			<BrandFieldLabel
				brandKey="backgroundImage"
				htmlFor="backgroundImage"
				label={t("Background image")}
			/>
			<ImagePicker
				onChange={(picked) => {
					patchMany({
						backgroundImage: picked?.url ?? null,
						backgroundImageCredit: picked?.credit ?? null,
					});
				}}
				value={
					backgroundImage
						? {
								credit: backgroundImageCredit ?? undefined,
								url: backgroundImage,
							}
						: null
				}
				workspaceId={meta.workspaceId}
			/>
			{backgroundImage ? (
				<>
					<Field>
						<FieldLabel htmlFor="bg-fit">{t("Fit")}</FieldLabel>
						<NativeSelect
							id="bg-fit"
							onChange={(e) => patch("backgroundImageFit", e.target.value)}
							value={backgroundImageFit}
						>
							{BACKGROUND_IMAGE_FITS.map((fit) => (
								<NativeSelectOption key={fit} value={fit}>
									{fit}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</Field>
					<NestedSliderField
						brandKey="backgroundImagePositionX"
						defaultValue={50}
						label={t("Horizontal position")}
						max={100}
						min={0}
						unit="%"
					/>
					<NestedSliderField
						brandKey="backgroundImagePositionY"
						defaultValue={50}
						label={t("Vertical position")}
						max={100}
						min={0}
						unit="%"
					/>
					<NestedSliderField
						brandKey="backgroundOverlayOpacity"
						defaultValue={0}
						description={t(
							"A dark overlay over the image, for text legibility."
						)}
						label={t("Overlay dim")}
						max={100}
						min={0}
						unit="%"
					/>
					<NestedSliderField
						brandKey="backgroundOverlayBlur"
						defaultValue={0}
						label={t("Overlay blur")}
						max={40}
						min={0}
						unit="px"
					/>
				</>
			) : null}
		</FieldSet>
	);
}

/**
 * Page/frame layout controls. The Classic layout (and its header or
 * background image) only applies to Classic forms; Focused forms get just
 * the card's frame look. While the form follows the brand, the layout stays
 * editable here when the brand leaves it to each form, and the brand's
 * colours and frame look stay hidden.
 */
function LayoutFields({
	classicLayout,
	customizing,
}: {
	classicLayout: ClassicLayout;
	customizing: boolean;
}) {
	const { state } = useEditor();
	const brand = useWorkspaceBrandValue();
	const { settings } = state;
	const isFocused = settings.presentationStyle === "focused";
	const brandControlsLayout =
		settings.useWorkspaceBrand &&
		brand?.classicLayout !== undefined &&
		!settings.brandOverrides.includes("classicLayout");
	const showLayoutPicker = !(isFocused || brandControlsLayout);
	const frameShadow =
		(useNestedBrandValue("frameShadow") as string | undefined) ?? "sm";

	if (!customizing) {
		return (
			<>
				{showLayoutPicker ? (
					<>
						<ClassicLayoutField layout={classicLayout} />
						<ClassicLayoutImageFields
							classicLayout={classicLayout}
							includeFrame={false}
						/>
					</>
				) : null}
				{isFocused ? null : <FieldLayoutField />}
			</>
		);
	}
	return (
		<>
			{showLayoutPicker ? <ClassicLayoutField layout={classicLayout} /> : null}
			{isFocused ? null : <FieldLayoutField />}
			<NestedColorField
				brandKey="pageBackgroundColor"
				description={t("The colour behind the form, outside the card.")}
				fallback="#f4f4f5"
				label={t("Page background · light theme")}
			/>
			<NestedColorField
				brandKey="pageBackgroundColorDark"
				description={t(
					"Used when the form shows in dark mode. Use the top bar's light/dark switch in Preview to check both."
				)}
				fallback="#09090b"
				label={t("Page background · dark theme")}
			/>
			{isFocused ? (
				<FrameAppearanceFields frameShadow={frameShadow} />
			) : (
				<ClassicLayoutImageFields classicLayout={classicLayout} />
			)}
		</>
	);
}

/**
 * "Follow workspace brand" switch, with a green/red status dot (green =
 * following, red = customized for this form — item 3) and the "Edit
 * workspace brand" link. The brand colour, if any, is a separate small
 * swatch so it's never mistaken for the status dot itself.
 */
function brandDescription(hasBrand: boolean, following: boolean): string {
	if (!hasBrand) {
		return t("Your workspace hasn't set a brand guideline yet.");
	}
	return following
		? t("This form uses your workspace's brand for the settings below.")
		: t(
				"This form uses its own design. Turn this on to use your workspace's brand."
			);
}

/** Labels for the brand keys called out as badges on `WorkspaceBrandCard`, when the brand defines them. */
const BRAND_BADGE_LABELS: Partial<Record<BrandKey, string>> = {
	borderRadius: t("Border radius"),
	classicLayout: t("Layout"),
	color: t("Accent color"),
	fieldLayout: t("Field layout"),
	fontFamily: "Font",
	logoPicture: t("Logo"),
	size: "Size",
	theme: t("Theme"),
	width: t("Width"),
};

function WorkspaceBrandCard() {
	const { patch, state } = useEditor();
	const brand = useWorkspaceBrandValue();
	const hasBrand = brand
		? Object.values(brand).some((value) => value !== undefined)
		: false;
	const following = state.settings.useWorkspaceBrand;
	const { brandOverrides } = state.settings;
	const definedBrandKeys = brand
		? (Object.keys(BRAND_BADGE_LABELS) as BrandKey[]).filter(
				(key) => brand[key] !== undefined
			)
		: [];
	const canReset = hasBrand && (!following || brandOverrides.length > 0);

	return (
		<div className="flex flex-col gap-3 rounded-xl border border-border bg-subtle p-3">
			<div className="flex items-start justify-between gap-3">
				<div className="flex items-center gap-2">
					<span
						aria-hidden="true"
						className={cn(
							"size-5 shrink-0 rounded-full",
							!brand?.color && "bg-primary"
						)}
						style={brand?.color ? { backgroundColor: brand.color } : undefined}
					/>
					<span className="font-semibold text-sm" id="workspace-brand-title">
						{t("Workspace brand")}
					</span>
				</div>
				<Switch
					aria-labelledby="workspace-brand-title"
					checked={following}
					onCheckedChange={(checked) => patch({ useWorkspaceBrand: checked })}
				/>
			</div>
			<p className="text-muted-foreground text-xs">
				{brandDescription(hasBrand, following)}
			</p>
			{definedBrandKeys.length > 0 ? (
				<div className="flex flex-wrap items-center gap-1.5">
					{definedBrandKeys.map((key) => (
						<Badge className="gap-1" key={key} variant="warning">
							<span
								aria-hidden="true"
								className="size-1.5 rounded-full bg-warning"
							/>
							{BRAND_BADGE_LABELS[key]}
						</Badge>
					))}
				</div>
			) : null}
			{canReset ? (
				<Button
					className="justify-center gap-1.5 text-muted-foreground"
					onClick={() => patch({ brandOverrides: [], useWorkspaceBrand: true })}
					size="sm"
					type="button"
					variant="ghost"
				>
					<RotateCcwIcon className="size-3.5" /> {t("Reset to brand")}
				</Button>
			) : null}
			<Button
				className="justify-center gap-1.5 text-muted-foreground"
				render={<Link search={{ tab: "brand" }} to="/dashboard/settings" />}
				size="sm"
				type="button"
				variant="ghost"
			>
				<ExternalLinkIcon className="size-3.5" /> {t("Edit workspace brand")}
			</Button>
		</div>
	);
}

/** Form-level default image layout applied to newly-added focused questions. */
function FocusedImageDefaultField() {
	const { patch, state, updateField } = useEditor();
	const nested = state.settings.settings;
	const value =
		(nested.focusedImageLayoutDefault as string | undefined) ?? "none";
	const fieldsWithImages = (state.settings.properties as FormField[]).filter(
		(f) => f.image?.url
	);

	return (
		<Field>
			<FieldLabel htmlFor="focused-image-default">
				{t("Default question image layout")}
			</FieldLabel>
			<div className="flex items-center gap-2">
				<NativeSelect
					id="focused-image-default"
					onChange={(e) =>
						patch({
							settings: {
								...nested,
								focusedImageLayoutDefault: e.target
									.value as FormSettings["settings"]["focusedImageLayoutDefault"],
							},
						})
					}
					value={value}
				>
					{["none", ...FOCUSED_IMAGE_LAYOUTS].map((option) => (
						<NativeSelectOption key={option} value={option}>
							{FOCUSED_IMAGE_LAYOUT_LABELS[option] ?? option}
						</NativeSelectOption>
					))}
				</NativeSelect>
				{fieldsWithImages.length > 0 && value !== "none" ? (
					<Button
						onClick={() => {
							for (const field of fieldsWithImages) {
								updateField(field.id, {
									image: {
										...(field.image ?? {}),
										layout: value as NonNullable<FormField["image"]>["layout"],
									},
								});
							}
						}}
						size="sm"
						type="button"
						variant="outline"
					>
						{t("Apply to all questions")}
					</Button>
				) : null}
			</div>
			<FieldDescription>
				{t(
					'Used for new questions that get an image. "Apply to all questions" sets it on every question that already has one.'
				)}
			</FieldDescription>
		</Field>
	);
}

export function DesignTab() {
	const { patch, state } = useEditor();
	const { settings } = state;
	const brandPatch = useBrandPatch();
	const theme = useBrandValue("theme");
	const darkMode = useBrandValue("darkMode");
	const color = useBrandValue("color");
	const fontFamily = useBrandValue("fontFamily");
	const size = useBrandValue("size");
	const borderRadius = useBrandValue("borderRadius");
	const width = useBrandValue("width");
	const logoPicture = useBrandValue("logoPicture");
	const classicLayout = useResolvedClassicLayout();
	const isTransparentTheme = theme === "transparent";
	const isFocused = settings.presentationStyle === "focused";
	// Following the workspace brand hides every brand-controlled "look"
	// setting and shows only form style, cover image and the behaviour
	// checkboxes below. Turning off the switch in WorkspaceBrandCard shows the
	// full set again.
	const customizing = !settings.useWorkspaceBrand;

	return (
		<div className="flex flex-col gap-5 p-3 pb-24">
			<PresentationStyleSwitch />
			<WorkspaceBrandCard />
			{isFocused ? <FocusedImageDefaultField /> : null}

			{customizing ? (
				<>
					<Field>
						<BrandFieldLabel
							brandKey="theme"
							htmlFor="theme"
							label={t("Theme")}
						/>
						<OptionCardGrid columns={3}>
							{THEMES.map((themeOption) => (
								<OptionCard
									illustration={<ThemePreview variant={themeOption} />}
									key={themeOption}
									label={OPTION_LABELS[themeOption]}
									onSelect={() => brandPatch("theme", themeOption)}
									selected={theme === themeOption}
								/>
							))}
						</OptionCardGrid>
						<FieldDescription>
							{t(
								'The overall look of inputs and cards. "Transparent" blends into the page it\'s embedded in.'
							)}
						</FieldDescription>
					</Field>
					<Field>
						<BrandFieldLabel
							brandKey="darkMode"
							htmlFor="dark-mode"
							label={t("Dark mode")}
						/>
						<SegmentedControl
							ariaLabel={t("Dark mode")}
							fullWidth
							onChange={(mode) => brandPatch("darkMode", mode)}
							options={DARK_MODES.map((mode) => ({
								label: OPTION_LABELS[mode],
								value: mode,
							}))}
							value={darkMode}
						/>
						<FieldDescription>
							{t(
								'"Automatic" follows each respondent\'s device setting; "Light" and "Dark" force one appearance for everyone.'
							)}
						</FieldDescription>
					</Field>
					<Field>
						<BrandFieldLabel
							brandKey="color"
							htmlFor="accent-color"
							label={t("Accent color")}
						/>
						<div className="flex items-center gap-2">
							<input
								className="size-8 cursor-pointer rounded-lg border border-input"
								id="accent-color"
								onChange={(e) => brandPatch("color", e.target.value)}
								type="color"
								value={color}
							/>
							<Input
								onChange={(e) => brandPatch("color", e.target.value)}
								value={color}
							/>
						</div>
						<FieldDescription>
							{t(
								"Used for buttons, selected states, and progress bars across the form."
							)}
						</FieldDescription>
					</Field>
					<Field>
						<BrandFieldLabel
							brandKey="fontFamily"
							htmlFor="font"
							label={t("Font")}
						/>
						<FontPicker
							id="font"
							onChange={(family) => brandPatch("fontFamily", family)}
							value={fontFamily ?? null}
						/>
					</Field>
					<FieldSet className="grid grid-cols-2 gap-2">
						<Field>
							<FieldLabel htmlFor="language">{t("Language")}</FieldLabel>
							<NativeSelect
								id="language"
								onChange={(e) =>
									patch({
										language: e.target.value as (typeof LANGUAGES)[number],
									})
								}
								value={settings.language}
							>
								{LANGUAGES.map((lang) => (
									<NativeSelectOption key={lang} value={lang}>
										{languageName(lang, appLocale())}
									</NativeSelectOption>
								))}
							</NativeSelect>
						</Field>
					</FieldSet>
					<ToggleField id="layoutRtl" label={t("Right-to-left layout")} />
					<ToggleField
						brandKey="uppercaseLabels"
						id="uppercaseLabels"
						label={t("Uppercase labels")}
					/>
					<Field>
						<BrandFieldLabel brandKey="size" htmlFor="size" label={t("Size")} />
						<SegmentedControl
							ariaLabel={t("Size")}
							fullWidth
							onChange={(sizeOption) => brandPatch("size", sizeOption)}
							options={SIZES.map((sizeOption) => ({
								label: OPTION_LABELS[sizeOption],
								value: sizeOption,
							}))}
							value={size}
						/>
						<FieldDescription>
							{t(
								'Overall text and control size: "Small" fits more on screen, "Large" is easier to tap on mobile.'
							)}
						</FieldDescription>
					</Field>
					{isTransparentTheme ? null : (
						<Field>
							<BrandFieldLabel
								brandKey="borderRadius"
								htmlFor="border-radius"
								label={t("Border radius")}
							/>
							<SegmentedControl
								ariaLabel={t("Border radius")}
								fullWidth
								onChange={(radius) => brandPatch("borderRadius", radius)}
								options={BORDER_RADII.map((radius) => ({
									label: RADIUS_LABELS[radius],
									value: radius,
								}))}
								value={borderRadius}
							/>
							<FieldDescription>
								{t(
									"How rounded inputs, cards, and buttons are, from sharp corners to fully pill-shaped."
								)}
							</FieldDescription>
						</Field>
					)}
					{isFocused ? null : (
						<Field>
							<BrandFieldLabel
								brandKey="width"
								htmlFor="width"
								label={t("Width")}
							/>
							<SegmentedControl
								ariaLabel={t("Width")}
								fullWidth
								onChange={(widthOption) => brandPatch("width", widthOption)}
								options={WIDTHS.map((widthOption) => ({
									label: OPTION_LABELS[widthOption],
									value: widthOption,
								}))}
								value={width}
							/>
							<FieldDescription>
								{t(
									'"Centered" keeps the form narrow and readable; "Full width" stretches it to the page\'s width.'
								)}
							</FieldDescription>
						</Field>
					)}
					<FieldSet className="gap-2">
						<BrandFieldLabel
							brandKey="logoPicture"
							htmlFor="logo"
							label={t("Logo (light theme)")}
						/>
						<div className="flex items-center gap-2">
							<UploadButton
								accept="image/*"
								label={logoPicture ? t("Replace logo") : t("Upload logo")}
								onUploaded={(url) => brandPatch("logoPicture", url)}
							/>
							{logoPicture ? (
								<Button
									onClick={() => brandPatch("logoPicture", null)}
									size="sm"
									type="button"
									variant="ghost"
								>
									{t("Remove")}
								</Button>
							) : null}
						</div>
						<FieldDescription>
							{t("Shown when the resolved colour scheme is light.")}
						</FieldDescription>
					</FieldSet>
					<NestedImageField
						brandKey="logoPictureDark"
						label={t("Logo (dark theme)")}
					>
						<FieldDescription>
							{t(
								"Shown when the resolved colour scheme is dark. Falls back to the light logo if empty, and vice versa."
							)}
						</FieldDescription>
					</NestedImageField>
					<LayoutFields classicLayout={classicLayout} customizing />
				</>
			) : (
				<LayoutFields classicLayout={classicLayout} customizing={false} />
			)}
			<ToggleField
				brandKey="noBranding"
				id="noBranding"
				label={t("Hide StryveForms branding")}
			/>
			<ToggleField id="showProgressBar" label={t("Show progress bar")} />
			<ToggleField
				id="transparentBackground"
				label={t("Transparent background")}
			/>
			<ToggleField id="confettiOnSubmission" label={t("Confetti on submit")} />
			<ToggleField id="autoFocus" label={t("Auto-focus the first field")} />
			{isFocused && (
				<>
					<NestedSettingToggle
						id="navigation_arrows"
						label={t("Show navigation arrows")}
					/>
					<NestedSettingToggle
						id="auto_next"
						label={t("Auto-advance after answering")}
					/>
				</>
			)}
		</div>
	);
}
