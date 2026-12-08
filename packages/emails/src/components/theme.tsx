/** @jsxImportSource react */
import { createContext, type ReactNode, useContext } from "react";

import { autoDarkColor, isTransparent } from "../color";
import {
	DEFAULT_EMAIL_SETTINGS,
	EMAIL_BUTTON_RADIUS_PX,
	EMAIL_CARD_RADIUS_PX,
	EMAIL_FONT_STACKS,
	type EmailSettings,
	resolveEmailSettings,
} from "../settings";

/** Dark-mode counterparts of the light colours, explicit or auto-derived. */
export interface ResolvedDarkPalette {
	accentColor: string;
	backgroundColor: string;
	contentBackgroundColor: string;
	headingColor: string;
	mutedColor: string;
	/** Background of code/answer panels; never transparent. */
	panelColor: string;
	textColor: string;
}

export interface ResolvedEmailTheme extends EmailSettings {
	buttonRadius: string;
	cardRadius: string;
	/** Resolved dark palette; only meaningful when `darkModeEnabled` is true. */
	dark: ResolvedDarkPalette;
	/** False when `emailDarkMode` is "light-only" — no dark CSS is emitted at all. */
	darkModeEnabled: boolean;
	fontStack: string;
	/** Background of code/answer panels; never transparent. */
	panelColor: string;
}

/** Panels need a visible tint even when the page background is transparent. */
const FALLBACK_PANEL = "#f4f4f5";

/**
 * Applies `logoMode`: "main" drops the dark-mode logo, "dark" shows the
 * dark-mode logo everywhere. Either way only one logo is left, so the
 * dark-mode swap never happens.
 */
function chooseLogos(settings: EmailSettings): EmailSettings {
	if (settings.logoMode === "main") {
		return { ...settings, logoDarkUrl: null };
	}
	if (settings.logoMode === "dark") {
		return {
			...settings,
			logoDarkUrl: null,
			logoUrl: settings.logoDarkUrl ?? settings.logoUrl,
		};
	}
	return settings;
}

export function resolveTheme(
	settings?: Partial<EmailSettings> | null
): ResolvedEmailTheme {
	const resolved = chooseLogos(resolveEmailSettings(settings));
	const panelColor = isTransparent(resolved.backgroundColor)
		? FALLBACK_PANEL
		: resolved.backgroundColor;
	const darkBackground =
		resolved.darkBackgroundColor ?? autoDarkColor(resolved.backgroundColor, 10);
	const dark: ResolvedDarkPalette = {
		accentColor: resolved.darkAccentColor ?? resolved.accentColor,
		backgroundColor: darkBackground,
		contentBackgroundColor:
			resolved.darkContentBackgroundColor ??
			autoDarkColor(resolved.contentBackgroundColor, 16),
		headingColor:
			resolved.darkHeadingColor ?? autoDarkColor(resolved.headingColor, 96, 6),
		mutedColor:
			resolved.darkMutedColor ?? autoDarkColor(resolved.mutedColor, 64, 10),
		panelColor: isTransparent(darkBackground)
			? autoDarkColor(FALLBACK_PANEL, 10)
			: darkBackground,
		textColor:
			resolved.darkTextColor ?? autoDarkColor(resolved.textColor, 88, 8),
	};
	return {
		...resolved,
		buttonRadius: EMAIL_BUTTON_RADIUS_PX[resolved.cornerRadius],
		cardRadius: EMAIL_CARD_RADIUS_PX[resolved.cornerRadius],
		dark,
		darkModeEnabled: resolved.emailDarkMode !== "light-only",
		fontStack: EMAIL_FONT_STACKS[resolved.fontFamily],
		panelColor,
	};
}

const defaultTheme = resolveTheme(DEFAULT_EMAIL_SETTINGS);

const EmailThemeContext = createContext<ResolvedEmailTheme>(defaultTheme);

/** Makes the resolved email theme available to `EmailHeading`, `Paragraph`, etc. below it. */
export function EmailThemeProvider({
	children,
	theme,
}: {
	children: ReactNode;
	theme: ResolvedEmailTheme;
}) {
	return (
		<EmailThemeContext.Provider value={theme}>
			{children}
		</EmailThemeContext.Provider>
	);
}

export function useEmailTheme(): ResolvedEmailTheme {
	return useContext(EmailThemeContext);
}
