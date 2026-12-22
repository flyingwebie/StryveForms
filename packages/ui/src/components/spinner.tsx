import { t } from "@StryveForms/i18n/t";
import { cn } from "@StryveForms/ui/lib/utils";
import { Loader2Icon } from "lucide-react";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
	return (
		<Loader2Icon
			aria-label={t("Loading")}
			className={cn("size-4 animate-spin", className)}
			data-slot="spinner"
			role="status"
			{...props}
		/>
	);
}

export { Spinner };
