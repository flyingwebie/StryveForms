import type { VISIBILITIES } from "@StryveForms/forms/settings";
import { t } from "@StryveForms/i18n/t";

export type Visibility = (typeof VISIBILITIES)[number];

/**
 * Single source of truth for how a form's `visibility` is labelled and
 * explained, used by both the top bar's status control and the settings
 * dialog's General section so the wording never drifts between the two.
 */
export const VISIBILITY_META: Record<
	Visibility,
	{
		badgeVariant: "neutral" | "success" | "warning";
		description: string;
		dotClassName: string;
		label: string;
	}
> = {
	closed: {
		badgeVariant: "warning",
		description: t(
			"The form is visible but no longer accepting responses — submissions stay closed until you publish it again."
		),
		dotClassName: "bg-warning",
		label: t("Closed"),
	},
	draft: {
		badgeVariant: "neutral",
		description: t("Only you and workspace members can see this form."),
		dotClassName: "bg-muted-foreground",
		label: t("Draft"),
	},
	public: {
		badgeVariant: "success",
		description: t("Published — anyone with the link can view and respond."),
		dotClassName: "bg-success",
		label: t("Live"),
	},
};
