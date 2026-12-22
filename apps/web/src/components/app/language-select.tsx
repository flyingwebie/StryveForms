import { APP_LOCALE_NAMES, APP_LOCALES } from "@StryveForms/i18n/locales";
import { t } from "@StryveForms/i18n/t";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import { useSyncExternalStore } from "react";
import { pickedLocale, pickLocale } from "@/lib/i18n";

const AUTOMATIC = "automatic";

/** Picking a language reloads the page, so there is nothing to listen for. */
const neverChanges = () => () => undefined;

/**
 * Picks the app's language for this browser. The page reloads in it. A native
 * select, because the sign-in pages also render on the server.
 */
export default function LanguageSelect({ className }: { className?: string }) {
	// The server doesn't know the choice; it shows "Automatic" until the browser takes over.
	const picked = useSyncExternalStore(neverChanges, pickedLocale, () => null);
	return (
		<NativeSelect
			aria-label={t("Language")}
			className={className}
			onChange={(event) =>
				pickLocale(
					APP_LOCALES.find((locale) => locale === event.target.value) ?? null
				)
			}
			value={picked ?? AUTOMATIC}
		>
			<NativeSelectOption value={AUTOMATIC}>
				{t("Automatic (browser language)")}
			</NativeSelectOption>
			{APP_LOCALES.map((locale) => (
				<NativeSelectOption key={locale} value={locale}>
					{APP_LOCALE_NAMES[locale]}
				</NativeSelectOption>
			))}
		</NativeSelect>
	);
}
