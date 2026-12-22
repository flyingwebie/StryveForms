import { t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";

/** "Completed" / "Partial" with a status dot, used in the table and the detail modal. */
export default function SubmissionStatusBadge({ status }: { status: string }) {
	const completed = status === "completed";
	return (
		<Badge variant={completed ? "success" : "info"}>
			<span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
			{completed ? t("Completed") : t("Partial")}
		</Badge>
	);
}
