import { isJobActive } from "@StryveForms/api/lib/job-lifecycle";
import { t } from "@StryveForms/i18n/t";
import { Button } from "@StryveForms/ui/components/button";
import { Link } from "@tanstack/react-router";
import { ArrowRightLeftIcon, RefreshCwIcon } from "lucide-react";

import {
	useImportSources,
	useSourceActions,
} from "@/components/app/import/connected-sources";
import { formatAgo } from "@/components/app/import/format";

/**
 * Shown at the top of the app while a migration source is still connected:
 * when it last synced, a Sync now button, and a reminder to disconnect once
 * the move is done (which deletes the stored token).
 */
export default function MigrationBar() {
	const sources = useImportSources();
	const { sync } = useSourceActions();
	const rows = sources.data ?? [];
	if (rows.length === 0) {
		return null;
	}

	const names = [...new Set(rows.map((s) => s.sourceName))].join(", ");
	const syncing = rows.some((s) => isJobActive(s.lastJob?.status));
	const failed = rows.some(
		(s) => s.lastError || s.lastJob?.status === "failed"
	);
	const lastSync = rows
		.map((s) => s.lastSyncAt ?? s.createdAt)
		.sort()
		.at(-1);
	let status = lastSync
		? t("last synced {lastSync}", { lastSync: formatAgo(lastSync) })
		: "";
	if (syncing) {
		status = t("syncing now…");
	} else if (failed) {
		status = t("the last sync failed");
	}

	return (
		<div
			className={`flex items-center gap-3 border-b px-4 py-2 text-sm ${
				failed && !syncing
					? "bg-destructive/10 text-destructive"
					: "bg-warning-soft text-warning"
			}`}
			role="status"
		>
			<ArrowRightLeftIcon aria-hidden="true" className="size-4 shrink-0" />
			<p className="min-w-0 flex-1 truncate">
				<span className="font-medium">
					{t("Migration from {names} in progress", { names })}
				</span>
				<span className="hidden opacity-80 sm:inline">
					{status ? ` · ${status}` : ""}
					{" · "}
					{t("Disconnect once everything has moved over.")}
				</span>
			</p>
			<Button
				disabled={syncing || sync.isPending}
				onClick={() => {
					for (const source of rows) {
						sync.mutate({ id: source.id });
					}
				}}
				size="sm"
				variant="outline"
			>
				<RefreshCwIcon className={syncing ? "animate-spin" : ""} />
				<span className="hidden sm:inline">{t("Sync now")}</span>
			</Button>
			<Button
				render={<Link search={{ tab: "import" }} to="/dashboard/settings" />}
				size="sm"
			>
				{t("Manage")}
			</Button>
		</div>
	);
}
