import { autoDarkColor } from "@StryveForms/emails/color";
import {
	DEFAULT_EMAIL_SETTINGS,
	EMAIL_BUTTON_STYLES,
	EMAIL_CORNER_RADII,
	EMAIL_DARK_MODES,
	EMAIL_FONT_FAMILIES,
	EMAIL_HEADER_STYLES,
	EMAIL_LOGO_ALIGNS,
	EMAIL_LOGO_MODES,
	EMAIL_MAX_CONTENT_PADDING,
	EMAIL_SOCIAL_ALIGNS,
	EMAIL_SOCIAL_DISPLAYS,
	EMAIL_SOCIAL_ICON_STYLES,
	type EmailSettings,
	type EmailSocialLink,
} from "@StryveForms/emails/settings";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Input } from "@StryveForms/ui/components/input";
import { Label } from "@StryveForms/ui/components/label";
import { RichTextEditor } from "@StryveForms/ui/components/rich-text-editor";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@StryveForms/ui/components/select";
import { Separator } from "@StryveForms/ui/components/separator";
import { Switch } from "@StryveForms/ui/components/switch";
import { PlusIcon } from "lucide-react";
import { SocialLinkRow } from "@/components/app/admin/emails/social-link-row";
import ColorPicker, {
	NEUTRAL_PRESETS,
} from "@/components/app/branding/color-picker";
import LogoUpload from "@/components/app/branding/logo-upload";

const FONT_LABELS: Record<(typeof EMAIL_FONT_FAMILIES)[number], string> = {
	georgia: t("Georgia (serif)"),
	helvetica: t("Helvetica / Arial"),
	inter: "Inter",
	system: t("System default"),
};

const RADIUS_LABELS: Record<(typeof EMAIL_CORNER_RADII)[number], string> = {
	large: t("Large"),
	none: t("None"),
	small: t("Small"),
};

const HEADER_STYLE_LABELS: Record<
	(typeof EMAIL_HEADER_STYLES)[number],
	string
> = {
	banner: t("Coloured banner"),
	logo: t("Logo only"),
	"logo-name": t("Logo + product name"),
};

const LOGO_ALIGN_LABELS: Record<(typeof EMAIL_LOGO_ALIGNS)[number], string> = {
	center: t("Centered"),
	left: t("Left"),
};

const LOGO_MODE_LABELS: Record<(typeof EMAIL_LOGO_MODES)[number], string> = {
	auto: t("Main logo, dark mode logo for dark mode readers"),
	dark: t("Always the dark mode logo"),
	main: t("Always the main logo"),
};

const BUTTON_STYLE_LABELS: Record<
	(typeof EMAIL_BUTTON_STYLES)[number],
	string
> = {
	filled: t("Filled"),
	outline: t("Outline"),
};

const DARK_MODE_LABELS: Record<(typeof EMAIL_DARK_MODES)[number], string> = {
	auto: t("Auto (match the reader's email client)"),
	"light-only": t("Always light"),
};

const SOCIAL_DISPLAY_LABELS: Record<
	(typeof EMAIL_SOCIAL_DISPLAYS)[number],
	string
> = {
	icons: t("Icons only"),
	"icon-label": t("Icon + label"),
	label: t("Label only"),
};

const SOCIAL_ICON_STYLE_LABELS: Record<
	(typeof EMAIL_SOCIAL_ICON_STYLES)[number],
	string
> = {
	brand: t("Brand colours"),
	mono: t("Single colour"),
	muted: t("Muted grey"),
};

const SOCIAL_ALIGN_LABELS: Record<
	(typeof EMAIL_SOCIAL_ALIGNS)[number],
	string
> = {
	center: t("Centered"),
	left: t("Left"),
	right: t("Right"),
};

function Section({
	children,
	title,
}: {
	children: React.ReactNode;
	title: string;
}) {
	return (
		<div className="space-y-4">
			<h3 className="font-semibold text-base">{title}</h3>
			{children}
		</div>
	);
}

const PADDING_SIDES = [
	{ key: "contentPaddingTop", label: t("Top") },
	{ key: "contentPaddingRight", label: t("Right") },
	{ key: "contentPaddingBottom", label: t("Bottom") },
	{ key: "contentPaddingLeft", label: t("Left") },
] as const;

type PaddingKey = (typeof PADDING_SIDES)[number]["key"];

function clampPadding(raw: string): number {
	const parsed = Math.round(Number(raw));
	if (!Number.isFinite(parsed)) {
		return 0;
	}
	return Math.min(EMAIL_MAX_CONTENT_PADDING, Math.max(0, parsed));
}

/** Inner padding of the email card: one input per side, plus "all sides" shortcuts. */
function PaddingFields({
	onChange,
	value,
}: {
	onChange: (patch: Pick<EmailSettings, PaddingKey>) => void;
	value: EmailSettings;
}) {
	const current = Object.fromEntries(
		PADDING_SIDES.map(({ key }) => [
			key,
			value[key] ?? DEFAULT_EMAIL_SETTINGS[key],
		])
	) as Pick<EmailSettings, PaddingKey>;
	const setAll = (px: number) =>
		onChange({
			contentPaddingBottom: px,
			contentPaddingLeft: px,
			contentPaddingRight: px,
			contentPaddingTop: px,
		});
	return (
		<div className="space-y-3">
			<div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
				{PADDING_SIDES.map(({ key, label }) => (
					<div className="space-y-2" key={key}>
						<Label htmlFor={`email-${key}`}>
							{t("{label} (px)", { label })}
						</Label>
						<Input
							id={`email-${key}`}
							max={EMAIL_MAX_CONTENT_PADDING}
							min={0}
							onChange={(e) =>
								onChange({ ...current, [key]: clampPadding(e.target.value) })
							}
							type="number"
							value={current[key]}
						/>
					</div>
				))}
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<span className="text-muted-foreground text-xs">{t("All sides:")}</span>
				{[16, 24, 32, 48].map((px) => (
					<Button
						key={px}
						onClick={() => setAll(px)}
						size="xs"
						type="button"
						variant="outline"
					>
						{t("{px}px", { px })}
					</Button>
				))}
			</div>
			<p className="text-muted-foreground text-xs">
				{t(
					"Space between the edge of the email card and its content. The header uses the same top, left and right padding."
				)}
			</p>
		</div>
	);
}

function ColorField({
	allowTransparent = false,
	hint,
	label,
	neutral = false,
	onChange,
	value,
}: {
	allowTransparent?: boolean;
	hint?: string;
	label: string;
	/** Offer neutral presets (backgrounds, text) instead of accent colours. */
	neutral?: boolean;
	onChange: (color: string) => void;
	value: string;
}) {
	return (
		<div className="space-y-2">
			<Label>{label}</Label>
			<ColorPicker
				allowTransparent={allowTransparent}
				onChange={onChange}
				presets={neutral ? NEUTRAL_PRESETS : undefined}
				value={value}
			/>
			{hint ? <p className="text-subtle-foreground text-xs">{hint}</p> : null}
		</div>
	);
}

/** A light colour with an optional dark-mode override: "auto" shows the derived swatch. */
function DarkColorField({
	allowTransparent = false,
	autoTarget,
	label,
	onChange,
	value,
}: {
	allowTransparent?: boolean;
	/** Target lightness (0-100) used to preview the auto-derived colour. */
	autoTarget: number;
	label: string;
	onChange: (color: string | null) => void;
	value: string | null;
}) {
	const lightValue = value; // null means "derive automatically"
	return (
		<div className="space-y-2 border-border border-b pb-4 last:border-b-0 last:pb-0">
			<div className="flex items-center justify-between gap-3">
				<Label>{label}</Label>
				<div className="flex items-center gap-2">
					<span className="text-subtle-foreground text-xs">{t("Custom")}</span>
					<Switch
						checked={lightValue !== null}
						onCheckedChange={(checked) => onChange(checked ? "#18181b" : null)}
					/>
				</div>
			</div>
			{lightValue === null ? (
				<p className="text-subtle-foreground text-xs italic">
					{t(
						"Auto-derived from the light colour (target lightness {autoTarget}%).",
						{ autoTarget }
					)}
				</p>
			) : (
				<ColorPicker
					allowTransparent={allowTransparent}
					onChange={onChange}
					presets={NEUTRAL_PRESETS}
					value={lightValue}
				/>
			)}
		</div>
	);
}

export default function EmailSettingsForm({
	onChange,
	value,
}: {
	onChange: (next: EmailSettings) => void;
	value: EmailSettings;
}) {
	const set = <K extends keyof EmailSettings>(
		key: K,
		fieldValue: EmailSettings[K]
	) => onChange({ ...value, [key]: fieldValue });

	const addSocialLink = () =>
		set("socialLinks", [
			...value.socialLinks,
			{ label: "", network: "website", url: "" },
		]);
	const updateSocialLink = (index: number, patch: Partial<EmailSocialLink>) =>
		set(
			"socialLinks",
			value.socialLinks.map((link, i) =>
				i === index ? { ...link, ...patch } : link
			)
		);
	const moveSocialLink = (index: number, offset: -1 | 1) => {
		const target = index + offset;
		if (target < 0 || target >= value.socialLinks.length) {
			return;
		}
		const next = [...value.socialLinks];
		const [moved] = next.splice(index, 1);
		if (moved) {
			next.splice(target, 0, moved);
		}
		set("socialLinks", next);
	};
	const removeSocialLink = (index: number) =>
		set(
			"socialLinks",
			value.socialLinks.filter((_, i) => i !== index)
		);

	return (
		<div className="space-y-8">
			<Section title={t("Colours")}>
				<div className="grid grid-cols-2 gap-4">
					<ColorField
						label={t("Accent")}
						onChange={(c) => set("accentColor", c)}
						value={value.accentColor}
					/>
					<ColorField
						allowTransparent
						hint={
							value.backgroundColor === "transparent"
								? t(
										"Transparent: the reader's email app background shows through, in light and dark mode."
									)
								: undefined
						}
						label={t("Page background")}
						neutral
						onChange={(c) => set("backgroundColor", c)}
						value={value.backgroundColor}
					/>
					<ColorField
						allowTransparent
						hint={
							value.contentBackgroundColor === "transparent"
								? t(
										"Transparent: the reader's email app background shows through, in light and dark mode."
									)
								: undefined
						}
						label={t("Card background")}
						neutral
						onChange={(c) => set("contentBackgroundColor", c)}
						value={value.contentBackgroundColor}
					/>
					<ColorField
						label={t("Heading text")}
						neutral
						onChange={(c) => set("headingColor", c)}
						value={value.headingColor}
					/>
					<ColorField
						label={t("Body text")}
						neutral
						onChange={(c) => set("textColor", c)}
						value={value.textColor}
					/>
					<ColorField
						label={t("Muted text")}
						neutral
						onChange={(c) => set("mutedColor", c)}
						value={value.mutedColor}
					/>
				</div>
			</Section>

			<Separator />

			<Section title={t("Dark mode")}>
				<div className="space-y-2">
					<Label>{t("Support")}</Label>
					<Select
						items={EMAIL_DARK_MODES.map((m) => ({
							label: DARK_MODE_LABELS[m],
							value: m,
						}))}
						onValueChange={(v) => v && set("emailDarkMode", v)}
						value={value.emailDarkMode}
					>
						<SelectTrigger className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{EMAIL_DARK_MODES.map((m) => (
								<SelectItem key={m} value={m}>
									{DARK_MODE_LABELS[m]}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<p className="text-subtle-foreground text-xs">
						{t(
							'"Auto" adds proper `color-scheme` CSS so Apple Mail, Gmail and Outlook.com switch to a dark palette automatically. Each colour below defaults to an automatic dark counterpart, or pick your own.'
						)}
					</p>
				</div>

				{value.emailDarkMode === "auto" ? (
					<div className="space-y-4 rounded-lg border border-border p-3">
						<DarkColorField
							allowTransparent
							autoTarget={10}
							label={t("Page background")}
							onChange={(c) => set("darkBackgroundColor", c)}
							value={value.darkBackgroundColor}
						/>
						<DarkColorField
							allowTransparent
							autoTarget={16}
							label={t("Card background")}
							onChange={(c) => set("darkContentBackgroundColor", c)}
							value={value.darkContentBackgroundColor}
						/>
						<DarkColorField
							autoTarget={96}
							label={t("Heading text")}
							onChange={(c) => set("darkHeadingColor", c)}
							value={value.darkHeadingColor}
						/>
						<DarkColorField
							autoTarget={88}
							label={t("Body text")}
							onChange={(c) => set("darkTextColor", c)}
							value={value.darkTextColor}
						/>
						<DarkColorField
							autoTarget={64}
							label={t("Muted text")}
							onChange={(c) => set("darkMutedColor", c)}
							value={value.darkMutedColor}
						/>
						<DarkColorField
							autoTarget={50}
							label={t("Accent (buttons, banner)")}
							onChange={(c) => set("darkAccentColor", c)}
							value={value.darkAccentColor}
						/>
						<p className="text-subtle-foreground text-xs">
							{t(
								"Right now, auto colours resolve to: background {backgroundColor}, card {contentBackgroundColor}.",
								{
									backgroundColor: autoDarkColor(value.backgroundColor, 10),
									contentBackgroundColor: autoDarkColor(
										value.contentBackgroundColor,
										16
									),
								}
							)}
						</p>
					</div>
				) : null}
			</Section>

			<Separator />

			<Section title={t("Typography")}>
				<div className="space-y-2">
					<Label>{t("Font")}</Label>
					<Select
						items={EMAIL_FONT_FAMILIES.map((f) => ({
							label: FONT_LABELS[f],
							value: f,
						}))}
						onValueChange={(v) => v && set("fontFamily", v)}
						value={value.fontFamily}
					>
						<SelectTrigger className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{EMAIL_FONT_FAMILIES.map((f) => (
								<SelectItem key={f} value={f}>
									{FONT_LABELS[f]}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</Section>

			<Separator />

			<Section title={t("Header & logo")}>
				<LogoUpload
					label={t("Main logo")}
					onChange={(url) => set("logoUrl", url)}
					value={value.logoUrl}
				/>
				<LogoUpload
					label={t("Dark mode logo (optional)")}
					onChange={(url) => set("logoDarkUrl", url)}
					value={value.logoDarkUrl}
				/>
				{value.logoDarkUrl ? (
					<div className="space-y-2">
						<Label>{t("Logo to use")}</Label>
						<Select
							items={EMAIL_LOGO_MODES.map((m) => ({
								label: LOGO_MODE_LABELS[m],
								value: m,
							}))}
							onValueChange={(v) => v && set("logoMode", v)}
							value={value.logoMode}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{EMAIL_LOGO_MODES.map((m) => (
									<SelectItem key={m} value={m}>
										{LOGO_MODE_LABELS[m]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<p className="text-subtle-foreground text-xs">
							{value.logoMode === "auto"
								? t(
										"Mail apps in dark mode (Apple Mail, Gmail and Outlook apps) show the dark mode logo. Use the moon button on the preview to check it."
									)
								: t("Every reader sees the same logo, in light and dark mode.")}
						</p>
					</div>
				) : null}
				<div className="grid grid-cols-2 gap-4">
					<div className="space-y-2">
						<Label htmlFor="email-logo-width">{t("Logo width (px)")}</Label>
						<Input
							id="email-logo-width"
							max={400}
							min={24}
							onChange={(e) =>
								set("logoWidth", Number(e.target.value) || value.logoWidth)
							}
							type="number"
							value={value.logoWidth}
						/>
					</div>
					<div className="space-y-2">
						<Label>{t("Logo alignment")}</Label>
						<Select
							items={EMAIL_LOGO_ALIGNS.map((a) => ({
								label: LOGO_ALIGN_LABELS[a],
								value: a,
							}))}
							onValueChange={(v) => v && set("logoAlign", v)}
							value={value.logoAlign}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{EMAIL_LOGO_ALIGNS.map((a) => (
									<SelectItem key={a} value={a}>
										{LOGO_ALIGN_LABELS[a]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				</div>
				<div className="space-y-2">
					<Label>{t("Header style")}</Label>
					<Select
						items={EMAIL_HEADER_STYLES.map((s) => ({
							label: HEADER_STYLE_LABELS[s],
							value: s,
						}))}
						onValueChange={(v) => v && set("headerStyle", v)}
						value={value.headerStyle}
					>
						<SelectTrigger className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{EMAIL_HEADER_STYLES.map((s) => (
								<SelectItem key={s} value={s}>
									{HEADER_STYLE_LABELS[s]}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</Section>

			<Separator />

			<Section title={t("Buttons & corners")}>
				<div className="grid grid-cols-2 gap-4">
					<div className="space-y-2">
						<Label>{t("Button style")}</Label>
						<Select
							items={EMAIL_BUTTON_STYLES.map((s) => ({
								label: BUTTON_STYLE_LABELS[s],
								value: s,
							}))}
							onValueChange={(v) => v && set("buttonStyle", v)}
							value={value.buttonStyle}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{EMAIL_BUTTON_STYLES.map((s) => (
									<SelectItem key={s} value={s}>
										{BUTTON_STYLE_LABELS[s]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="space-y-2">
						<Label>{t("Corner radius")}</Label>
						<Select
							items={EMAIL_CORNER_RADII.map((r) => ({
								label: RADIUS_LABELS[r],
								value: r,
							}))}
							onValueChange={(v) => v && set("cornerRadius", v)}
							value={value.cornerRadius}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{EMAIL_CORNER_RADII.map((r) => (
									<SelectItem key={r} value={r}>
										{RADIUS_LABELS[r]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				</div>
			</Section>

			<Separator />

			<Section title={t("Spacing")}>
				<PaddingFields
					onChange={(patch) => onChange({ ...value, ...patch })}
					value={value}
				/>
			</Section>

			<Separator />

			<Section title={t("Footer")}>
				<div className="space-y-2">
					<Label>{t("Footer text")}</Label>
					<RichTextEditor
						aria-label={t("Footer text")}
						minHeight={80}
						onChange={(html) => set("footerText", html || null)}
						placeholder={t("Questions? Reply to this email or contact us at…")}
						toolbar="basic"
						value={value.footerText ?? ""}
					/>
				</div>
				<div className="space-y-2">
					<Label htmlFor="email-company-address">{t("Company address")}</Label>
					<Input
						id="email-company-address"
						onChange={(e) => set("companyAddress", e.target.value || null)}
						placeholder="123 Main St, Springfield"
						value={value.companyAddress ?? ""}
					/>
				</div>

				<div className="space-y-2">
					<Label>{t("Social links")}</Label>
					<p className="text-subtle-foreground text-xs">
						{t(
							"Paste a profile URL (or just a handle/domain) — we detect the network automatically; override it with the picker if needed."
						)}
					</p>
					<div className="space-y-2">
						{value.socialLinks.map((link, index) => (
							<SocialLinkRow
								count={value.socialLinks.length}
								index={index}
								// biome-ignore lint/suspicious/noArrayIndexKey: rows have no stable id before saving
								key={index}
								link={link}
								onChange={(patch) => updateSocialLink(index, patch)}
								onMove={(offset) => moveSocialLink(index, offset)}
								onRemove={() => removeSocialLink(index)}
								settings={value}
							/>
						))}
					</div>
					{value.socialLinks.length < 10 ? (
						<Button
							onClick={addSocialLink}
							size="sm"
							type="button"
							variant="outline"
						>
							<PlusIcon />
							{t("Add link")}
						</Button>
					) : null}
				</div>

				<div className="grid grid-cols-2 gap-4 rounded-lg border border-border p-3">
					<div className="space-y-2">
						<Label>{t("Show as")}</Label>
						<Select
							items={EMAIL_SOCIAL_DISPLAYS.map((d) => ({
								label: SOCIAL_DISPLAY_LABELS[d],
								value: d,
							}))}
							onValueChange={(v) => v && set("socialDisplay", v)}
							value={value.socialDisplay}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{EMAIL_SOCIAL_DISPLAYS.map((d) => (
									<SelectItem key={d} value={d}>
										{SOCIAL_DISPLAY_LABELS[d]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="space-y-2">
						<Label>{t("Alignment")}</Label>
						<Select
							items={EMAIL_SOCIAL_ALIGNS.map((a) => ({
								label: SOCIAL_ALIGN_LABELS[a],
								value: a,
							}))}
							onValueChange={(v) => v && set("socialAlign", v)}
							value={value.socialAlign}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{EMAIL_SOCIAL_ALIGNS.map((a) => (
									<SelectItem key={a} value={a}>
										{SOCIAL_ALIGN_LABELS[a]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="space-y-2">
						<Label>{t("Icon colour")}</Label>
						<Select
							items={EMAIL_SOCIAL_ICON_STYLES.map((s) => ({
								label: SOCIAL_ICON_STYLE_LABELS[s],
								value: s,
							}))}
							onValueChange={(v) => v && set("socialIconStyle", v)}
							value={value.socialIconStyle}
						>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{EMAIL_SOCIAL_ICON_STYLES.map((s) => (
									<SelectItem key={s} value={s}>
										{SOCIAL_ICON_STYLE_LABELS[s]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					{value.socialIconStyle === "mono" ? (
						<ColorField
							label={t("Icon colour")}
							onChange={(c) => set("socialIconColor", c)}
							value={value.socialIconColor}
						/>
					) : null}
					<div className="space-y-2">
						<Label htmlFor="email-social-size">{t("Icon size (px)")}</Label>
						<Input
							id="email-social-size"
							max={64}
							min={16}
							onChange={(e) =>
								set(
									"socialIconSize",
									Number(e.target.value) || value.socialIconSize
								)
							}
							type="number"
							value={value.socialIconSize}
						/>
					</div>
				</div>

				<div className="flex items-center justify-between rounded-lg border border-border p-3">
					<div>
						<p className="font-medium text-sm">
							{t('Show "Sent with StryveForms"')}
						</p>
						<p className="text-subtle-foreground text-xs">
							{t("A small credit line in the footer of every email.")}
						</p>
					</div>
					<Switch
						checked={value.showPoweredBy}
						onCheckedChange={(checked) => set("showPoweredBy", checked)}
					/>
				</div>
			</Section>
		</div>
	);
}
