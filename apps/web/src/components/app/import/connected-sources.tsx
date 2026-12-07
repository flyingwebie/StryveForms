import { isJobActive } from "@StryveForms/api/lib/job-lifecycle";
import { Badge } from "@StryveForms/ui/components/badge";
import { Button } from "@StryveForms/ui/components/button";
import {
	NativeSelect,
	NativeSelectOption,
} from "@StryveForms/ui/components/native-select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlugZapIcon, RefreshCwIcon, UnplugIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import ConfirmDialog from "@/components/app/confirm-dialog";
import { useTRPC } from "@/utils/trpc";

import { formatAgo, plural } from "./format";
import ImportNotices from "./import-notices";

const SCHEDULE_LABELS = {
	daily: "Every day",
	hourly: "Every hour",
	off: "Only when I click Sync now",
} as const;
const ACTIVE_POLL_MS = 3000;
const IDLE_POLL_MS = 60_000;

type Schedule = keyof typeof SCHEDULE_LABELS;

/** The connected sources and their sync state, shared by the import page and the migration bar. */
export function useImportSources() {
	const trpc = useTRPC();
	return useQuery({
		...trpc.importer.sources.list.queryOptions(),
		refetchInterval: (query) =>
			query.state.data?.some((s) => isJobActive(s.lastJob?.status))
				? ACTIVE_POLL_MS
				: IDLE_POLL_MS,
	});
}

export function useSourceActions() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const refresh = () =>
		Promise.all([
			queryClient.invalidateQueries({
				queryKey: trpc.importer.sources.list.queryKey(),
			}),
			queryClient.invalidateQueries({
				queryKey: trpc.importer.jobs.queryKey(),
			}),
		]);
	const sync = useMutation(
		trpc.importer.sources.sync.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await refresh();
				toast.success("Sync started. New submissions will appear shortly.");
			},
		})
	);
	const schedule = useMutation(
		trpc.importer.sources.schedule.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: refresh,
		})
	);
	const disconnect = useMutation(
		trpc.importer.sources.disconnect.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await refresh();
				toast.success("Disconnected. Your token was deleted.");
			},
		})
	);
	return { disconnect, schedule, sync };
}

function syncStatus(source: {
	lastError: string | null;
	lastJob: { status: string } | null;
	lastSyncAt: string | null;
}): { text: string; tone: "error" | "muted" | "running" } {
	if (isJobActive(source.lastJob?.status)) {
		return { text: "Syncing…", tone: "running" };
	}
	if (source.lastError) {
		return { text: `Last sync failed: ${source.lastError}`, tone: "error" };
	}
	if (source.lastJob?.status === "failed") {
		return { text: "Last sync failed. See Recent imports.", tone: "error" };
	}
	return {
		text: source.lastSyncAt
			? `Last synced ${formatAgo(source.lastSyncAt)}`
			: "Imported, not synced yet",
		tone: "muted",
	};
}

const TONE_CLASS = {
	error: "text-destructive",
	muted: "text-muted-foreground",
	running: "text-primary",
} as const;

/** Settings → Import: the sources kept connected for syncing. */
export default function ConnectedSources() {
	const sources = useImportSources();
	const { disconnect, schedule, sync } = useSourceActions();
	const [disconnecting, setDisconnecting] = useState<{
		id: string;
		name: string;
	} | null>(null);
	const rows = sources.data ?? [];
	if (rows.length === 0) {
		return null;
	}

	return (
		<div className="space-y-3">
			<div>
				<h3 className="flex items-center gap-2 font-semibold text-base">
					<PlugZapIcon className="size-4" /> Connected sources
				</h3>
				<p className="text-muted-foreground text-sm">
					Kept in sync until you've finished moving. A sync adds new forms and
					submissions and never overwrites changes made here.
				</p>
			</div>
			<div className="divide-y rounded-xl border bg-card">
				{rows.map((source) => {
					const status = syncStatus(source);
					const running = status.tone === "running";
					return (
						<div className="space-y-3 p-4" key={source.id}>
							<div className="flex flex-wrap items-center justify-between gap-3">
								<div className="min-w-0 space-y-0.5">
									<p className="flex items-center gap-2 font-medium text-sm">
										{source.sourceName}
										<Badge variant="outline">{source.label}</Badge>
									</p>
									<p className="text-muted-foreground text-xs">
										{plural(source.formCount, "form")} · token ending{" "}
										<code>{source.credentialHint}</code>
									</p>
									<p className={`text-xs ${TONE_CLASS[status.tone]}`}>
										{status.text}
									</p>
								</div>
								<div className="flex flex-wrap items-center gap-2">
									<NativeSelect
										aria-label={`Sync schedule for ${source.sourceName}`}
										onChange={(event) =>
											schedule.mutate({
												id: source.id,
												schedule: event.target.value as Schedule,
											})
										}
										size="sm"
										value={source.schedule}
									>
										{(Object.keys(SCHEDULE_LABELS) as Schedule[]).map((key) => (
											<NativeSelectOption key={key} value={key}>
												{SCHEDULE_LABELS[key]}
											</NativeSelectOption>
										))}
									</NativeSelect>
									<Button
										disabled={running || sync.isPending}
										onClick={() => sync.mutate({ id: source.id })}
										size="sm"
										variant="outline"
									>
										<RefreshCwIcon className={running ? "animate-spin" : ""} />
										Sync now
									</Button>
									<Button
										onClick={() =>
											setDisconnecting({
												id: source.id,
												name: `${source.sourceName} (${source.label})`,
											})
										}
										size="sm"
										variant="ghost"
									>
										<UnplugIcon /> Disconnect
									</Button>
								</div>
							</div>
							<ImportNotices notices={source.lastJob?.notices} />
						</div>
					);
				})}
			</div>
			<ConfirmDialog
				confirmLabel="Disconnect"
				description="Your token is deleted and syncing stops. Everything already imported stays. You can connect again later from this page."
				loading={disconnect.isPending}
				onConfirm={() =>
					disconnecting &&
					disconnect.mutate(
						{ id: disconnecting.id },
						{ onSettled: () => setDisconnecting(null) }
					)
				}
				onOpenChange={(open) => {
					if (!open) {
						setDisconnecting(null);
					}
				}}
				open={Boolean(disconnecting)}
				title={`Disconnect ${disconnecting?.name ?? "this source"}?`}
			/>
		</div>
	);
}
