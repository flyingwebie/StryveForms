import { t } from "@StryveForms/i18n/t";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import { DownloadIcon } from "lucide-react";
import { apiBase } from "@/lib/api-url";
import { dateLocale } from "@/lib/i18n";
import { countLabel, jobStatusLabel } from "@/lib/labels";

import { formatBytes } from "../import/format";
import { useBackupJobs } from "./backup-rpc";

const STATUS_VARIANT: Record<
	string,
	React.ComponentProps<typeof Badge>["variant"]
> = {
	cancelled: "neutral",
	completed: "success",
	failed: "danger",
	pending: "neutral",
	running: "info",
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Deleted in 6 days" / "Deleted today" / "Deleted" once it's past expiry. */
function expiryLabel(expiresAt: string | null | undefined): string | null {
	if (!expiresAt) {
		return null;
	}
	const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / DAY_MS);
	if (days <= 0) {
		return t("Deleted");
	}
	if (days === 1) {
		return t("Deleted tomorrow");
	}
	return t("Deleted in {days} days", { days });
}

/**
 * Past exports of this workspace: status, size, and a download link while
 * the file still exists (finished exports are deleted automatically after 7
 * days).
 */
export default function ExportHistory({
	workspaceId,
}: {
	workspaceId: string;
}) {
	const jobs = useBackupJobs(workspaceId);
	const exportJobs = (jobs.data ?? []).filter(
		(job) => job.kind === "workspace_export"
	);

	if (exportJobs.length === 0) {
		return null;
	}

	return (
		<div className="space-y-2">
			<h3 className="font-semibold text-base">{t("Export history")}</h3>
			<div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
				{exportJobs.map((job) => {
					const expiry = expiryLabel(job.expiresAt);
					return (
						<div
							className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm"
							key={job.id}
						>
							<div className="min-w-0">
								<div className="flex items-center gap-2">
									<Badge variant={STATUS_VARIANT[job.status] ?? "neutral"}>
										{jobStatusLabel(job.status)}
									</Badge>
									{job.sizeBytes ? (
										<span className="font-mono text-subtle-foreground text-xs">
											{formatBytes(job.sizeBytes)}
										</span>
									) : null}
								</div>
								<p className="mt-0.5 text-subtle-foreground text-xs">
									{new Date(job.createdAt).toLocaleString(dateLocale())}
									{expiry ? ` · ${expiry}` : ""}
								</p>
							</div>
							{job.status === "completed" ? (
								<Button
									render={
										<a
											href={`${apiBase()}/api/backups/jobs/${job.id}/download`}
										/>
									}
									size="sm"
									variant="outline"
								>
									<DownloadIcon /> {t("Download")}
								</Button>
							) : null}
						</div>
					);
				})}
			</div>
			<p className="text-subtle-foreground text-xs">
				{t("{count} · finished files are deleted automatically after 7 days.", {
					count: countLabel(exportJobs.length, "export"),
				})}
			</p>
		</div>
	);
}
