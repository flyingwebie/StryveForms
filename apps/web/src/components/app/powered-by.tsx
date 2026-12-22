import { t } from "@StryveForms/i18n/t";
import { cn } from "@StryveForms/ui/lib/utils";

import { STRYVEFORMS_URL } from "@/lib/instance";

import { APP_VERSION } from "./app-version";
import { SimpleIcon } from "./brand/simple-icon";

const REPO_URL = "https://github.com/flyingwebie/stryveforms";
/** simple-icons' GitHub mark path (CC0). */
const GITHUB_PATH =
	"M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12";

/**
 * Sidebar footer: credits the StryveForms project (kept even on a
 * white-labelled instance), the running version, and a link to the repo.
 * Works collapsed too — only the GitHub mark stays visible then.
 */
export default function PoweredBy({ className }: { className?: string }) {
	return (
		<div
			className={cn(
				"flex flex-col gap-1 rounded-xl border border-sidebar-border bg-background p-3 text-xs shadow-xs group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0 group-data-[collapsible=icon]:shadow-none",
				className
			)}
		>
			<a
				className="flex items-center gap-1.5 font-semibold text-foreground hover:text-primary group-data-[collapsible=icon]:hidden"
				href={STRYVEFORMS_URL}
				rel="noopener noreferrer"
				target="_blank"
			>
				<img
					alt=""
					className="size-3.5"
					height={14}
					src="/brand/stryveforms-mark.svg"
					width={14}
				/>
				{t("Powered by StryveForms")}
			</a>
			<div className="flex items-center gap-2 text-muted-foreground">
				<span className="group-data-[collapsible=icon]:hidden">
					{t("v{value} · Open source · AGPL-3.0", { value: APP_VERSION })}
				</span>
				<a
					aria-label={t("StryveForms v{value} on GitHub", {
						value: APP_VERSION,
					})}
					className="ml-auto hover:text-foreground group-data-[collapsible=icon]:ml-0"
					href={REPO_URL}
					rel="noopener noreferrer"
					target="_blank"
					title={t("View source on GitHub")}
				>
					<SimpleIcon className="size-3.5" path={GITHUB_PATH} />
				</a>
			</div>
		</div>
	);
}
