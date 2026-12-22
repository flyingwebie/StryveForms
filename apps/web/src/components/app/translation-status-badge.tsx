import type { TranslationStatus } from "@StryveForms/forms/localization";
import { t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";

const STATUS_BADGES: Record<
	TranslationStatus,
	{ label: string; variant: "info" | "neutral" | "warning" }
> = {
	edited: { label: t("Edited"), variant: "info" },
	missing: { label: t("Not translated"), variant: "warning" },
	outdated: { label: t("Original changed"), variant: "warning" },
	translated: { label: "AI", variant: "neutral" },
};

/** Whether a text is translated, by whom, and whether it still matches the original. */
export function TranslationStatusBadge({
	status,
}: {
	status: TranslationStatus;
}) {
	const { label, variant } = STATUS_BADGES[status];
	return <Badge variant={variant}>{label}</Badge>;
}
